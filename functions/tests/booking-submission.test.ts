import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  documents: new Map<string, Record<string, unknown>>(),
  sequence: 0,
  tail: Promise.resolve() as Promise<unknown>,
  email: vi.fn(),
  fetch: vi.fn(),
}));

// Exercise the real callable, pricing, and transaction code with isolated
// Firestore and service adapters. Transactions commit atomically and serialize.
vi.mock("firebase-admin/firestore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("firebase-admin/firestore")>();
  function snapshot(path: string) {
    const data = harness.documents.get(path);
    return { exists: Boolean(data), id: path.split("/").at(-1), data: () => data, get: (key: string) => data?.[key] };
  }
  function ref(path: string) { return { path, id: path.split("/").at(-1), get: async () => snapshot(path), update: async (data: Record<string, unknown>) => { harness.documents.set(path, { ...harness.documents.get(path), ...data }); }, set: async (data: Record<string, unknown>, options?: { merge: boolean }) => { harness.documents.set(path, options?.merge ? { ...harness.documents.get(path), ...data } : data); } }; }
  const db = {
    collection: (name: string) => ({
      doc: (id?: string) => ref(`${name}/${id ?? `auto-${++harness.sequence}`}`),
      get: async () => ({ docs: [...harness.documents.keys()].filter((path) => path.startsWith(`${name}/`)).map(snapshot) }),
    }),
    runTransaction: <T>(callback: (transaction: unknown) => Promise<T>) => {
      const run = harness.tail.then(async () => {
        const writes: Array<() => void> = [];
        const transaction = {
          get: async (reference: { path: string }) => snapshot(reference.path),
          update: (reference: { path: string }, data: Record<string, unknown>) => {
            writes.push(() => harness.documents.set(reference.path, { ...harness.documents.get(reference.path), ...data }));
            return transaction;
          },
          create: (reference: { path: string }, data: Record<string, unknown>) => {
            if (harness.documents.has(reference.path)) throw new Error("Document already exists");
            writes.push(() => harness.documents.set(reference.path, data));
            return transaction;
          },
          set: (reference: { path: string }, data: Record<string, unknown>, options?: { merge: boolean }) => {
            writes.push(() => harness.documents.set(reference.path, options?.merge ? { ...harness.documents.get(reference.path), ...data } : data));
            return transaction;
          },
        };
        const result = await callback(transaction);
        writes.forEach((write) => write());
        return result;
      });
      harness.tail = run.catch(() => {});
      return run;
    },
  };
  return { ...actual, getFirestore: () => db };
});
vi.mock("resend", () => ({ Resend: class { emails = { send: harness.email }; } }));
vi.mock("firebase-functions", async (importOriginal) => ({
  ...await importOriginal<typeof import("firebase-functions")>(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { createBookingCheckout, previewBookingPayment, submitContactMessage, attachBookingContact, updateBookingEta } from "../src/index";
import { bookingRequestFingerprint, checkoutAttemptKey } from "../src/booking-attempt";

const base = {
  websiteId: "northern_silver_taxi", checkoutAttemptId: "test-attempt",
  pickup: { id: "p", address: "Sydney CBD", label: "City", lat: -33.86, lng: 151.2 },
  destination: { id: "d", address: "Parramatta", label: "Parramatta", lat: -33.81, lng: 151 },
  stops: [], bookingType: "now", scheduledAt: null, isReturn: false, returnTrip: null,
  fixedPrice: true, paymentMethod: "pay_to_driver", vehicle: "Sedan", passengerCount: 1,
  luggage: 0, bookFullVehicle: false, babySeat: false, airportDirection: null, airportTerminalId: null,
  contact: { name: "Jane", countryCode: "+61", countryIso: "AU", phone: "412345678", email: "" },
  notes: "", legalAccepted: true,
};
function request(data: unknown) { return { data } as Parameters<typeof createBookingCheckout.run>[0]; }
async function acknowledged(overrides: Record<string, unknown> = {}) {
  const payload = { ...base, ...overrides };
  const preview = await previewBookingPayment.run(request(payload));
  return { ...payload, acknowledgedPricingFingerprint: preview.pricingFingerprint, acknowledgedPaymentTotalCents: preview.paymentTotalCents };
}

describe("booking attempt recovery and concurrency", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-08T00:00:00Z"));
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "test-maps-key");
    vi.stubEnv("RESEND_API_KEY", "test-email-key");
    vi.stubEnv("RESEND_API_KEY_AIRPORT_TAXI", "test-airport-email-key");
    vi.stubEnv("RESEND_API_KEY_VELORA", "test-velora-email-key");
    vi.stubEnv("RESEND_FROM_EMAIL", "Bookings <bookings@example.test>");
    harness.documents.clear();
    harness.tail = Promise.resolve();
    harness.sequence = 0;
    harness.email.mockResolvedValue({ data: { id: "email-1" }, error: null });
    harness.documents.set("bookingRecipients/recipient", {
      name: "Dispatch", email: "dispatch@example.test", active: true,
      channels: { email: true, sms: false }, websiteIds: ["northern_silver_taxi", "silver_cab"],
    });
    harness.fetch.mockResolvedValue({ ok: true, json: async () => ({ status: "OK", routes: [{ legs: [{ distance: { value: 20000 }, duration: { value: 1800 } }] }] }) });
    vi.stubGlobal("fetch", harness.fetch);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it.each(["pay_to_driver", "pay_card_to_driver", "cabcharge"])("accepts Airport Taxi %s bookings with isolated fares and branding", async (paymentMethod) => {
    harness.documents.set("settings/fare_airport_taxi", { standardMinimumFare: 150 });
    harness.documents.set("settings/fare", { standardMinimumFare: 38 });
    harness.documents.set("settings/fare_silver_cab", { standardMinimumFare: 40 });
    const before = JSON.stringify([...harness.documents.entries()].filter(([path]) => path.startsWith("settings/")));
    const payload = await acknowledged({ websiteId: "airport_taxi", paymentMethod, contact: { ...base.contact, email: "jane@example.test" } });
    const result = await createBookingCheckout.run(request(payload));
    expect(result.fare).toBe(150);
    expect(result.paymentStatus).toBe("pay_to_driver");
    const selections = [...harness.documents.entries()].filter(([path]) => path.startsWith("analyticsOperationalEvents/")).map(([, data]) => data.eventType);
    expect(selections).toContain(paymentMethod === "cabcharge" ? "cabcharge_selected" : "pay_to_driver_selected");
    expect(selections).not.toContain("online_payment_started");
    expect(harness.documents.get(`bookings/${result.bookingId}`)?.websiteId).toBe("airport_taxi");
    const sms = [...harness.documents.entries()].find(([path]) => path.startsWith("smsJobs/"))![1];
    expect(JSON.stringify(sms)).toContain("Airport Taxi received booking");
    expect(JSON.stringify(sms)).not.toContain("Silver Cab Sydney");
    const customerEmail = harness.email.mock.calls.find(([message]) => message.to === "jane@example.test")![0];
    expect(customerEmail.from).toBe("Airport Taxi <book@airporttaxisydney.com>");
    expect(customerEmail.text).toContain("Airport Taxi");
    expect(customerEmail.text).not.toContain("Silver Cab Sydney");
    expect(harness.email.mock.calls.some(([message]) => message.to === "book@airporttaxisydney.com")).toBe(true);
    expect(JSON.stringify([...harness.documents.entries()].filter(([path]) => path.startsWith("settings/")))).toBe(before);
    expect(await createBookingCheckout.run(request(payload))).toEqual(result);
  });

  it.each(["airport_taxi", "velora"])("puts %s enquiries in the shared inbox with server-owned state", async (websiteId) => {
    const data = { websiteId, name: "Jane", email: "jane@example.test", phone: "", subject: "Airport pickup", body: "Please confirm the pickup point.", sourcePage: "/contact-us", read: true, resolved: true };
    const result = await submitContactMessage.run({ data, rawRequest: { ip: "192.0.2.1" } } as Parameters<typeof submitContactMessage.run>[0]);
    expect(harness.documents.get(`messages/${result.messageId}`)).toMatchObject({ websiteId, read: false, resolved: false, subject: "Airport pickup" });
  });

  it("creates once under concurrent retries and sends creation notifications once", async () => {
    const payload = await acknowledged({ contact: { ...base.contact, email: "jane@example.test" } });
    const [first, second] = await Promise.all([
      createBookingCheckout.run(request(payload)), createBookingCheckout.run(request(payload)),
    ]);
    expect(first).toEqual(second);
    expect([...harness.documents.keys()].filter((path) => path.startsWith("bookings/"))).toHaveLength(1);
    expect([...harness.documents.keys()].filter((path) => path.startsWith("smsJobs/"))).toHaveLength(1);
    expect([...harness.documents.keys()].filter((path) => path.startsWith("analyticsOperationalEvents/"))).toHaveLength(2);
    expect(harness.email).toHaveBeenCalledTimes(2);
    expect(harness.email.mock.calls.map(([message]) => message.to).sort()).toEqual(["dispatch@example.test", "jane@example.test"]);
  });

  it("replays a lost response after pickup time expires without repricing or reverting acceptance", async () => {
    const payload = await acknowledged({ bookingType: "later", scheduledAt: "2026-10-08T12:00" });
    const result = await createBookingCheckout.run(request(payload));
    const bookingId = (result as { bookingId: string }).bookingId;
    harness.documents.get(`bookings/${bookingId}`)!.status = "accepted";
    harness.documents.get(`bookingStatuses/${bookingId}`)!.status = "accepted";
    vi.setSystemTime(new Date("2026-10-09T00:00:00Z"));
    harness.fetch.mockClear();
    expect(await createBookingCheckout.run(request(payload))).toEqual(result);
    expect(harness.fetch).not.toHaveBeenCalled();
    expect(harness.documents.get(`bookingStatuses/${bookingId}`)!.status).toBe("accepted");
    expect(harness.email).toHaveBeenCalledOnce();
  });

  it("creates exactly two linked dispatch jobs for a return trip despite concurrent retries", async () => {
    const payload = await acknowledged({ isReturn: true, returnTrip: {
      scheduledAt: "2026-10-08T13:00", pickup: base.destination, destination: base.pickup,
    } });
    const [first, second] = await Promise.all([
      createBookingCheckout.run(request(payload)), createBookingCheckout.run(request(payload)),
    ]);
    expect(first).toEqual(second);
    const jobs = [...harness.documents.entries()].filter(([path]) => path.startsWith("bookings/"));
    expect(jobs).toHaveLength(2);
    const outbound = jobs.find(([, record]) => record.tripLeg === "outbound")!;
    const returning = jobs.find(([, record]) => record.tripLeg === "return")!;
    expect(outbound[1].linkedBookingId).toBe(returning[0].split("/")[1]);
    expect(returning[1].linkedBookingId).toBe(outbound[0].split("/")[1]);
    expect(harness.email).toHaveBeenCalledOnce();
  });

  it("rejects changed contact details or website when reusing a completed attempt", async () => {
    const payload = await acknowledged();
    await createBookingCheckout.run(request(payload));
    await expect(createBookingCheckout.run(request({ ...payload, contact: { ...base.contact, name: "Other passenger" } })))
      .rejects.toMatchObject({ code: "failed-precondition", details: { bookingNotCreated: false } });
    await expect(createBookingCheckout.run(request({ ...payload, websiteId: "silver_cab" })))
      .rejects.toMatchObject({ code: "failed-precondition" });
  });

  it("marks an unreserved price rejection safe for review and prevents later creation using that attempt", async () => {
    const payload = await acknowledged();
    await expect(createBookingCheckout.run(request({ ...payload, acknowledgedPaymentTotalCents: 1 })))
      .rejects.toMatchObject({ code: "failed-precondition", details: { bookingNotCreated: true } });
    await expect(createBookingCheckout.run(request(payload)))
      .rejects.toMatchObject({ details: { bookingNotCreated: true } });
    expect([...harness.documents.keys()].filter((path) => path.startsWith("bookings/"))).toHaveLength(0);
  });

  it("preserves legacy attempts without request fingerprints", async () => {
    const payload = await acknowledged({ websiteId: "silver_cab" });
    const result = await createBookingCheckout.run(request(payload));
    const attempt = harness.documents.get(`checkoutAttempts/${checkoutAttemptKey(base.checkoutAttemptId)}`)!;
    delete attempt.requestFingerprint;
    delete attempt.websiteId;
    expect(await createBookingCheckout.run(request(payload))).toEqual(result);
    expect(harness.email).toHaveBeenCalledOnce();
  });

  it("hashes identical wire payloads consistently despite key order and undefined fields", () => {
    expect(bookingRequestFingerprint({ ...base, ignored: undefined, acknowledgedPaymentTotalCents: 100 }))
      .toBe(bookingRequestFingerprint(Object.fromEntries(Object.entries(base).reverse())));
    expect(bookingRequestFingerprint({ ...base, notes: "Flight: QF123" }))
      .not.toBe(bookingRequestFingerprint(base));
  });

  async function quickBooking() {
    return createBookingCheckout.run(request(await acknowledged({ websiteId: "airport_taxi", submissionFlow: "quick",
      contact: { name: "", phone: "", email: "", countryCode: "+61", countryIso: "AU" } })));
  }
  function adminEta(bookingId: string, etaMinutes: unknown, requestId = "arrival-test", uid: string | null = "dispatcher") {
    harness.documents.set("admins/dispatcher", {});
    return updateBookingEta.run({ data: { bookingId, etaMinutes, requestId, sendSms: true, sendEmail: true }, ...(uid ? { auth: { uid, token: {} } } : {}) } as Parameters<typeof updateBookingEta.run>[0]);
  }
  function attach(booking: { bookingId: string; cancelToken: string }, overrides: Record<string, unknown> = {}) {
    return attachBookingContact.run(request({ ...booking, requestId: "contact-test", contact: { ...base.contact, email: "jane@example.test" }, ...overrides }));
  }

  it.each([undefined, { name: "", phone: "", email: "", countryCode: "+61", countryIso: "AU" }])(
    "still accepts contact-free quick bookings from older clients without customer notifications: %j", async (contact) => {
    const payload = await acknowledged({ websiteId: "airport_taxi", submissionFlow: "quick",
      contact });
    const result = await createBookingCheckout.run(request(payload));
    expect(result).toMatchObject({ submissionFlow: "quick", contactDetailsSaved: false });
    expect(harness.documents.get(`bookings/${result.bookingId}`)?.contact).toEqual({ name: "", phone: "", email: "", countryCode: "+61", countryIso: "AU" });
    expect([...harness.documents.keys()].filter((key) => key.startsWith("smsJobs/"))).toHaveLength(0);
    expect(harness.email.mock.calls.some(([email]) => email.to === "jane@example.test")).toBe(false);
    expect(harness.email.mock.calls[0][0].text.match(/Contact details not provided/g)).toHaveLength(3);
    expect(await createBookingCheckout.run(request(payload))).toEqual(result);
  });

  it("saves quick-booking passenger contacts and sends notifications once across retries", async () => {
    const payload = await acknowledged({ websiteId: "airport_taxi", submissionFlow: "quick",
      contact: { ...base.contact, name: "  Jane  ", email: "jane@example.test" } });
    const result = await createBookingCheckout.run(request(payload));
    expect(result).toMatchObject({ submissionFlow: "quick", contactDetailsSaved: true });
    expect(harness.documents.get(`bookings/${result.bookingId}`)).toMatchObject({
      websiteId: "airport_taxi", contactDetailsSaved: true,
      contact: { name: "Jane", phone: "412345678", phoneE164: "+61412345678", email: "jane@example.test" },
    });
    const publicStatus = harness.documents.get(`bookingStatuses/${result.bookingId}`)!;
    expect(JSON.stringify(publicStatus)).not.toMatch(/Jane|412345678|jane@example/);
    expect([...harness.documents.keys()].filter((key) => key.startsWith("smsJobs/"))).toHaveLength(1);
    expect(harness.email.mock.calls.map(([email]) => email.to).sort()).toEqual(["book@airporttaxisydney.com", "jane@example.test"]);
    expect(await createBookingCheckout.run(request(payload))).toEqual(result);
    expect(harness.email).toHaveBeenCalledTimes(2);
    expect([...harness.documents.keys()].filter((key) => key.startsWith("smsJobs/"))).toHaveLength(1);
  });

  it.each([
    { ...base.contact, phone: "123", email: "jane@example.test" },
    { ...base.contact, email: "invalid-email" },
    { ...base.contact, phone: "", email: "jane@example.test" },
  ])("rejects incomplete or invalid supplied quick-booking contacts: %j", async (contact) => {
    await expect(acknowledged({ websiteId: "airport_taxi", submissionFlow: "quick", contact }))
      .rejects.toMatchObject({ code: "invalid-argument" });
    expect([...harness.documents.keys()].filter((key) => key.startsWith("bookings/"))).toHaveLength(0);
  });

  it.each([
    { name: "", email: "" },
    { name: undefined, email: undefined },
    { name: "Jane", email: "" },
    { name: "", email: "jane@example.test" },
  ])("saves quick bookings with optional name and email: %j", async (optionalFields) => {
    const payload = await acknowledged({ websiteId: "airport_taxi", submissionFlow: "quick",
      contact: { ...base.contact, ...optionalFields } });
    const result = await createBookingCheckout.run(request(payload));
    expect(result).toMatchObject({ submissionFlow: "quick", contactDetailsSaved: true });
    const stored = harness.documents.get(`bookings/${result.bookingId}`)!;
    expect(stored).toMatchObject({ contactDetailsSaved: true,
      contact: { name: optionalFields.name ?? "", phone: "412345678", phoneE164: "+61412345678" } });
    const sms = [...harness.documents.entries()].find(([key]) => key.startsWith("smsJobs/"))![1];
    expect(String(sms.message)).toContain(optionalFields.name ? "Hi Jane," : "Hi there,");
    const recipients = harness.email.mock.calls.map(([email]) => email.to);
    expect(recipients).toEqual(optionalFields.email
      ? ["book@airporttaxisydney.com", "jane@example.test"] : ["book@airporttaxisydney.com"]);
    expect(await createBookingCheckout.run(request(payload))).toEqual(result);
    expect([...harness.documents.keys()].filter((key) => key.startsWith("smsJobs/"))).toHaveLength(1);
  });

  it.each([
    { websiteId: "silver_cab" }, { paymentMethod: "cabcharge" }, { stops: [base.pickup] },
    { isReturn: true }, { babySeat: true }, { bookFullVehicle: true },
  ])("rejects quick flow outside its compact booking contract: %j", async (change) => {
    await expect(acknowledged({ websiteId: "airport_taxi", submissionFlow: "quick", ...change }))
      .rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("does not relax normal booking contact validation", async () => {
    await expect(acknowledged({ contact: { ...base.contact, name: "", phone: "" } })).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it.each(["northern_silver_taxi", "silver_cab", "airport_taxi"])("sends both arrival channels with a branded read-only link for %s", async (websiteId) => {
    const booking = await createBookingCheckout.run(request(await acknowledged({ websiteId, contact: { ...base.contact, email: "jane@example.test" } })));
    harness.email.mockClear();
    const result = await adminEta(booking.bookingId, 12);
    expect(result).toMatchObject({ emailStatus: "sent", smsStatus: "queued", estimatedArrivalAtMs: Date.now() + 12 * 60_000 });
    const publicData = harness.documents.get(`bookingStatuses/${booking.bookingId}`)!;
    expect(publicData.status).toBe("pending");
    expect(publicData.displayId).toBe(booking.displayId);
    expect(Object.keys(publicData).sort()).toEqual(["displayId", "estimatedArrivalAt", "etaMinutes", "etaUpdatedAt", "paymentMethod", "paymentStatus", "status", "updatedAt", "websiteId"].sort());
    expect(publicData.estimatedArrivalAt).toHaveProperty("toMillis");
    const email = harness.email.mock.calls[0][0];
    const expectedDomain = websiteId === "airport_taxi" ? "airporttaxisydney.com" : websiteId === "silver_cab" ? "silver-cab-sydney-2026.web.app" : "northernsilvertaxisydney.com.au";
    expect(email.text).toContain(`https://${expectedDomain}/booking-thanks#booking=${booking.bookingId}`);
    expect(email.text).toContain("approximately 12 minutes away");
    expect(email.text).not.toContain(booking.cancelToken);
    const sms = harness.documents.get(`smsJobs/tracking-arrival_update-${booking.bookingId}-arrival-test`)!;
    expect(sms.message).toBe(email.text);
    const replay = await adminEta(booking.bookingId, 12);
    expect(replay).toEqual(result);
    expect(harness.email).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(60_000);
    expect((await adminEta(booking.bookingId, 12, "new-estimate")).estimatedArrivalAtMs).toBe(Date.now() + 12 * 60_000);
    await expect(adminEta(booking.bookingId, 12)).rejects.toMatchObject({ code: "failed-precondition" });
  });

  it("retries failed email delivery without moving the arrival deadline or queuing another SMS", async () => {
    const booking = await createBookingCheckout.run(request(await acknowledged({ contact: { ...base.contact, email: "jane@example.test" } })));
    harness.email.mockClear();
    harness.email.mockResolvedValueOnce({ error: { message: "Provider unavailable" } });
    const result = await adminEta(booking.bookingId, 8);
    expect(result.emailStatus).toBe("pending");
    vi.advanceTimersByTime(60_000);
    const retried = await adminEta(booking.bookingId, 8);
    expect(retried.emailStatus).toBe("sent");
    expect(retried.estimatedArrivalAtMs).toBe(result.estimatedArrivalAtMs);
    expect([...harness.documents.keys()].filter((key) => key.includes("tracking-arrival_update"))).toHaveLength(1);
    expect(harness.email.mock.calls[0][1]).toEqual(harness.email.mock.calls[1][1]);
    await expect(adminEta(booking.bookingId, 9)).rejects.toMatchObject({ code: "failed-precondition" });
  });

  it("keeps the countdown live without contacts, then includes the remaining estimate when contacts arrive", async () => {
    const booking = await quickBooking();
    expect(await adminEta(booking.bookingId, 12)).toMatchObject({ emailStatus: "not_available", smsStatus: "not_available" });
    vi.advanceTimersByTime(2 * 60_000);
    const result = await attach(booking);
    expect(result).toMatchObject({ contactDetailsSaved: true, emailStatus: "sent", smsStatus: "queued" });
    expect(harness.email.mock.calls.at(-1)![0].text).toContain("approximately 10 minutes away");
    const before = harness.email.mock.calls.length;
    expect(await attach(booking)).toEqual(result);
    expect(harness.email.mock.calls).toHaveLength(before);
    await expect(attach(booking, { requestId: "different-request" })).rejects.toMatchObject({ code: "failed-precondition" });
    await expect(attach(booking, { contact: { ...base.contact, name: "Someone else", email: "jane@example.test" } })).rejects.toMatchObject({ code: "failed-precondition" });
  });

  it.each([
    { contact: { ...base.contact, name: "", email: "jane@example.test" } },
    { contact: { ...base.contact, email: "invalid" } },
    { contact: { ...base.contact, email: "" } },
    { contact: { ...base.contact, phone: "123", email: "jane@example.test" } },
  ])("rejects incomplete or invalid optional contacts: %j", async (change) => {
    const booking = await quickBooking();
    await expect(attach(booking, change)).rejects.toMatchObject({ code: "invalid-argument" });
    expect(harness.documents.get(`bookings/${booking.bookingId}`)?.contactDetailsSaved).not.toBe(true);
  });

  it("requires the private token, an eligible booking, an admin for ETA, and an open status", async () => {
    const booking = await quickBooking();
    await expect(attach(booking, { cancelToken: "wrong-token" })).rejects.toMatchObject({ code: "permission-denied" });
    await expect(adminEta(booking.bookingId, 2, "no-auth", null)).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(adminEta(booking.bookingId, 2, "non-admin", "customer")).rejects.toMatchObject({ code: "permission-denied" });
    const record = harness.documents.get(`bookings/${booking.bookingId}`)!;
    record.status = "completed";
    await expect(adminEta(booking.bookingId, 2)).rejects.toMatchObject({ code: "failed-precondition" });
    await expect(attach(booking)).rejects.toMatchObject({ code: "failed-precondition" });
    const standard = await createBookingCheckout.run(request(await acknowledged({ checkoutAttemptId: "standard-test" })));
    await expect(attach(standard)).rejects.toMatchObject({ code: "permission-denied" });
  });

  it.each([0, -1, 1.5, 1441, "12", null])("rejects invalid arrival minutes %j", async (minutes) => {
    const booking = await quickBooking();
    await expect(adminEta(booking.bookingId, minutes)).rejects.toMatchObject({ code: "invalid-argument" });
    expect(harness.documents.get(`bookings/${booking.bookingId}`)?.etaMinutes).toBeUndefined();
  });

});
