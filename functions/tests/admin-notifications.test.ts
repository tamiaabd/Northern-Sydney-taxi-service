import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  documents: new Map<string, Record<string, unknown>>(),
  sequence: 0,
  tail: Promise.resolve() as Promise<unknown>,
  email: vi.fn(),
  retrieveIntent: vi.fn(),
  captureIntent: vi.fn(),
  cancelIntent: vi.fn(),
  createCheckoutSession: vi.fn(),
  constructEvent: vi.fn(),
  fetch: vi.fn(),
}));

// Exercise the real callables and webhook with isolated Firestore and service
// adapters. Transactions commit atomically and serialize.
vi.mock("firebase-admin/firestore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("firebase-admin/firestore")>();
  function snapshot(path: string) {
    const data = harness.documents.get(path);
    return { exists: Boolean(data), id: path.split("/").at(-1), ref: ref(path), data: () => data, get: (key: string) => data?.[key] };
  }
  function collection(name: string): Record<string, unknown> {
    const docs = () => [...harness.documents.keys()]
      .filter((path) => path.startsWith(`${name}/`) && !path.slice(name.length + 1).includes("/"))
      .map(snapshot);
    return {
      doc: (id?: string) => ref(`${name}/${id ?? `auto-${++harness.sequence}`}`),
      get: async () => ({ docs: docs() }),
      where: (field: string, _operator: string, value: unknown) => ({
        limit: () => ({ get: async () => ({ docs: docs().filter((item) => item.get(field) === value) }) }),
      }),
    };
  }
  function ref(path: string): Record<string, unknown> {
    return {
      path,
      id: path.split("/").at(-1),
      collection: (name: string) => collection(`${path}/${name}`),
      get: async () => snapshot(path),
      update: async (data: Record<string, unknown>) => {
        harness.documents.set(path, { ...harness.documents.get(path), ...data });
      },
      set: async (data: Record<string, unknown>, options?: { merge: boolean }) => {
        harness.documents.set(path, options?.merge ? { ...harness.documents.get(path), ...data } : data);
      },
    };
  }
  const db = {
    collection,
    batch: () => {
      const writes: Array<() => void> = [];
      return {
        set: (reference: { path: string }, data: Record<string, unknown>, options?: { merge: boolean }) => {
          writes.push(() => harness.documents.set(reference.path, options?.merge ? { ...harness.documents.get(reference.path), ...data } : data));
        },
        update: (reference: { path: string }, data: Record<string, unknown>) => {
          writes.push(() => harness.documents.set(reference.path, { ...harness.documents.get(reference.path), ...data }));
        },
        commit: async () => writes.forEach((write) => write()),
      };
    },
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
vi.mock("stripe", () => ({
  default: class {
    webhooks = { constructEvent: harness.constructEvent };
    paymentIntents = { retrieve: harness.retrieveIntent, capture: harness.captureIntent, cancel: harness.cancelIntent };
    checkout = { sessions: { create: harness.createCheckoutSession } };
  },
}));
vi.mock("firebase-functions", async (importOriginal) => ({
  ...await importOriginal<typeof import("firebase-functions")>(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  assignBookingRider,
  attachBookingContact,
  cancelBooking,
  createBookingCheckout,
  createCallBookingWithSms,
  createManualSmsJob,
  previewBookingPayment,
  previewVeloraFare,
  resendBookingEmail,
  stripeWebhook,
  submitVeloraBooking,
  updateBookingDetails,
  updateBookingEta,
  updateBookingStatus,
  updateBookingTaxi,
} from "../src/index";

const pickup = { id: "p", address: "Sydney CBD", label: "City", lat: -33.86, lng: 151.2 };
const destination = { id: "d", address: "Parramatta", label: "Parramatta", lat: -33.81, lng: 151 };
const contact = {
  name: "Jane", countryCode: "+61", countryIso: "AU", phone: "412345678",
  phoneE164: "+61412345678", email: "jane@example.test",
};

function seedBooking(id: string, overrides: Record<string, unknown> = {}) {
  harness.documents.set(`bookings/${id}`, {
    websiteId: "northern_silver_taxi", displayId: "26103001", status: "pending",
    paymentStatus: "pay_to_driver", paymentMethod: "pay_to_driver", pickup, destination, stops: [],
    bookingType: "now", scheduledAt: null, vehicle: "Sedan", passengerCount: 1, luggage: 0,
    babySeat: false, notes: "", fare: 40, amountCents: 4000, currency: "AUD", routeDistanceKm: 20,
    routeDurationText: "30 mins", fixedPrice: true, contact, ...overrides,
  });
}
function admin<T>(data: unknown) {
  return { data, auth: { uid: "dispatcher", token: {} } } as T;
}
function status(bookingId: string, nextStatus: string, sendEmail = true, requestId = "status-request", sendSms = true) {
  return updateBookingStatus.run(admin({ bookingId, status: nextStatus, sendSms, sendEmail, requestId }));
}
function taxi(bookingId: string, sendEmail: boolean, requestId = "taxi-request", taxiNumber = "T4796", sendSms = true) {
  return updateBookingTaxi.run(admin({ bookingId, taxiNumber, requestId, sendSms, sendEmail }));
}
function edit(bookingId: string, changes: Record<string, unknown> = {}, requestId = "edit-request") {
  return updateBookingDetails.run(admin({
    bookingId, requestId, contact: { name: "Jane", phone: "+61412345678", email: "jane@example.test" },
    pickup, destination, stops: [], bookingType: "now", scheduledAt: null, vehicle: "Sedan",
    passengerCount: 1, luggage: 0, babySeat: false, notes: "", callBookingPaymentType: null,
    fareCents: 4000, routeDistanceKm: 20, routeDurationText: "30 mins",
    notify: { sms: true, email: true, rider: true }, ...changes,
  }));
}
async function webhook(id: string, type: string, object: unknown) {
  harness.constructEvent.mockReturnValueOnce({ id, type, created: 1_790_000_000, data: { object } });
  const response = { status: vi.fn(() => response), send: vi.fn(() => response), json: vi.fn(() => response) };
  await (stripeWebhook as unknown as (req: unknown, res: unknown) => Promise<void>)(
    { method: "POST", rawBody: Buffer.from("{}"), header: () => "signature", headers: {} },
    response,
  );
  expect(response.status).not.toHaveBeenCalled();
}
const smsJobs = () => [...harness.documents.entries()].filter(([path]) => path.startsWith("smsJobs/")).map(([, job]) => job);
const emailsTo = (address: string) => harness.email.mock.calls.filter(([message]) => message.to === address);

describe("admin email choices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-08T00:00:00Z"));
    vi.stubEnv("GOOGLE_MAPS_SERVER_API_KEY", "test-maps-key");
    vi.stubEnv("RESEND_API_KEY", "test-email-key");
    vi.stubEnv("RESEND_API_KEY_AIRPORT_TAXI", "test-airport-email-key");
    vi.stubEnv("RESEND_API_KEY_VELORA", "test-velora-email-key");
    vi.stubEnv("RESEND_FROM_EMAIL", "Bookings <bookings@example.test>");
    vi.stubEnv("RESEND_ADMIN_EMAIL", "inbox@example.test");
    vi.stubEnv("STRIPE_SECRET_KEY", "test-stripe-key");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "test-webhook-secret");
    harness.documents.clear();
    harness.tail = Promise.resolve();
    harness.sequence = 0;
    harness.email.mockResolvedValue({ data: { id: "email-1" }, error: null });
    harness.documents.set("admins/dispatcher", {});
    harness.documents.set("settings/fare", { onlinePaymentSurchargeEnabled: false });
    harness.fetch.mockResolvedValue({ ok: true, json: async () => ({ status: "OK", routes: [{ legs: [{ distance: { value: 20000 }, duration: { value: 1800 } }] }] }) });
    vi.stubGlobal("fetch", harness.fetch);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("uses the same Velora fare for the preview, receipt and automatic customer messages", async () => {
    harness.documents.set("privateFareSettings/fare_velora", {
      fareMultiplier: 1.25, eveningPricingEnabled: true, eveningSurchargePercent: 20,
      eveningStartTime: "18:00", eveningEndTime: "06:00", airportPickupToll: 6.25,
    });
    const trip = { pickup, destination, stops: [], bookingType: "now", vehicle: "Sedan", passengerCount: 1 };
    const preview = await previewVeloraFare.run({ data: trip } as Parameters<typeof previewVeloraFare.run>[0]);
    expect(preview).toMatchObject({ fareCents: 10400, routeDistanceKm: 20 });
    expect(harness.documents.size).toBe(3);
    expect(harness.email).not.toHaveBeenCalled();

    const request = { data: {
      ...trip, requestId: "12345678-1234-4567-8123-123456789abc", contact,
      paymentMethod: "pay_to_driver", luggage: 0, legalAccepted: true,
    } } as Parameters<typeof submitVeloraBooking.run>[0];
    const receipt = await submitVeloraBooking.run(request);
    expect(receipt).toMatchObject({ fareCents: preview.fareCents, status: "pending" });
    expect(harness.documents.get(`bookings/${receipt.bookingId}`)).toMatchObject({ websiteId: "velora", fare: 104 });
    expect(smsJobs()[0].message).toContain("Estimated fare: 104.00 AUD");
    expect(emailsTo(contact.email)[0][0]).toMatchObject({
      text: expect.stringContaining("Estimated fare: 104.00 AUD"),
      html: expect.stringContaining("104.00 AUD"),
    });

    expect(await submitVeloraBooking.run(request)).toEqual(receipt);
    expect(smsJobs()).toHaveLength(1);
    expect(emailsTo(contact.email)).toHaveLength(1);
  });

  describe("booking status", () => {
    it.each(["pending", "accepted", "rejected", "completed", "cancelled", "tomorrow", "future"])(
      "emails the same text as the %s SMS when the admin chooses to", async (nextStatus) => {
        seedBooking("ride", { status: nextStatus === "pending" ? "accepted" : "pending" });
        const result = await status("ride", nextStatus);
        expect(result).toMatchObject({ status: nextStatus, emailNotification: "sent" });
        expect(harness.email).toHaveBeenCalledOnce();
        expect(harness.email.mock.calls[0][0].text).toBe(smsJobs()[0].message);
      });

    it("does the action without an email when the admin says no", async () => {
      seedBooking("ride");
      expect(await status("ride", "accepted", false)).toMatchObject({ status: "accepted", emailNotification: "not_requested" });
      expect(harness.email).not.toHaveBeenCalled();
      expect(smsJobs()).toHaveLength(1);
    });

    it("reports a booking with no email address instead of pretending it sent", async () => {
      seedBooking("ride", { contact: { ...contact, email: "" } });
      expect(await status("ride", "accepted")).toMatchObject({ emailNotification: "no_email" });
      expect(harness.email).not.toHaveBeenCalled();
    });

    it("names the assigned taxi in the confirmation", async () => {
      seedBooking("ride", { taxiNumber: "T4796" });
      await status("ride", "accepted");
      expect(harness.email.mock.calls[0][0].text).toContain("Taxi T4796 has been assigned");
      expect(smsJobs()[0].message).toContain("Taxi T4796 has been assigned");
    });

    it.each(["accepted", "tomorrow", "future"])("includes Velora’s fare in the %s SMS and email", async (nextStatus) => {
      seedBooking("ride", { websiteId: "velora", fare: 58.25 });
      await status("ride", nextStatus);
      expect(smsJobs()[0].message).toContain("Fare: 58.25 AUD");
      expect(emailsTo(contact.email)[0][0].text).toBe(smsJobs()[0].message);
    });

    it.each(["northern_silver_taxi", "silver_cab"])(
      "keeps unreviewed fares and card amounts out of %s confirmation messages", async (websiteId) => {
        seedBooking("ride", {
          websiteId, paymentMethod: "online", paymentStatus: "authorized",
          estimateLowerCents: 3500, estimateUpperCents: 4500,
          onlinePaymentSurchargeCents: 200, paymentTotalCents: 4200,
        });
        await status("ride", "accepted");
        const message = harness.email.mock.calls[0][0].text;
        expect(message).toMatch(/booking.*confirmed/i);
        expect(message).not.toMatch(/fare|surcharge|\$/i);
        expect(smsJobs()[0].message).toBe(message);
      },
    );

    it("sends the saved fare when dispatch chooses to notify on confirmation", async () => {
      seedBooking("ride", { websiteId: "silver_cab", estimateLowerCents: 3500, estimateUpperCents: 4500 });
      await edit("ride", { fareCents: 5500, notify: { email: false, sms: false, rider: false } });
      expect(harness.email).not.toHaveBeenCalled();
      expect(smsJobs()).toHaveLength(0);

      await status("ride", "accepted");
      const message = harness.email.mock.calls[0][0].text;
      expect(message).toContain("Fare: $55.00 AUD");
      expect(smsJobs()[0].message).toBe(message);
    });

    it.each(["northern_silver_taxi", "silver_cab", "airport_taxi"])(
      "does not claim a taxi is assigned before one is for %s", async (websiteId) => {
        seedBooking("ride", { websiteId });
        await status("ride", "accepted");
        expect(harness.email.mock.calls[0][0].text).not.toContain("assigned");
        expect(harness.email.mock.calls[0][0].text).toContain("Your taxi details will follow");
      });

    it("lets an admin deliberately send a confirmation again", async () => {
      seedBooking("ride");
      await status("ride", "accepted", true, "first-choice");
      await status("ride", "tomorrow", false);
      await status("ride", "accepted", true, "second-choice");
      expect(harness.email).toHaveBeenCalledTimes(2);
      expect(harness.email.mock.calls[0][1].idempotencyKey).not.toBe(harness.email.mock.calls[1][1].idempotencyKey);
    });

    it("records a failed send, keeps the status, and retries the identical email", async () => {
      seedBooking("ride");
      harness.email.mockResolvedValueOnce({ data: null, error: { message: "Provider unavailable" } });
      expect(await status("ride", "accepted")).toMatchObject({ status: "accepted", emailNotification: "failed" });
      expect(harness.documents.get("bookings/ride")).toMatchObject({
        status: "accepted", lastCustomerEmail: { status: "failed", to: "jane@example.test" },
      });

      const retried = await resendBookingEmail.run(admin({ bookingId: "ride" }));
      expect(retried).toMatchObject({ emailNotification: "sent" });
      expect(harness.email.mock.calls[1]).toEqual(harness.email.mock.calls[0]);
      const record = harness.documents.get("bookings/ride")!.lastCustomerEmail as Record<string, unknown>;
      expect(record.status).toBe("sent");
      expect(record).not.toHaveProperty("text");
    });

    it("sends a retry to a corrected address under a new provider key", async () => {
      seedBooking("ride");
      harness.email.mockResolvedValueOnce({ data: null, error: { message: "Provider unavailable" } });
      await status("ride", "accepted");
      const booking = harness.documents.get("bookings/ride")!;
      harness.documents.set("bookings/ride", { ...booking, contact: { ...contact, email: "fixed@example.test" } });
      await resendBookingEmail.run(admin({ bookingId: "ride" }));
      expect(harness.email.mock.calls[1][0].to).toBe("fixed@example.test");
      expect(harness.email.mock.calls[1][1].idempotencyKey).not.toBe(harness.email.mock.calls[0][1].idempotencyKey);
    });

    it("refuses a retry when nothing failed", async () => {
      seedBooking("ride");
      await status("ride", "accepted");
      await expect(resendBookingEmail.run(admin({ bookingId: "ride" }))).rejects.toMatchObject({ code: "failed-precondition" });
    });
  });

  describe("nothing is sent unless the admin chooses it", () => {
    const cardFields = { paymentMethod: "online", stripePaymentIntentId: "pi_1" };

    beforeEach(() => {
      harness.captureIntent.mockResolvedValue({ id: "pi_1", status: "succeeded" });
      harness.cancelIntent.mockResolvedValue({ id: "pi_1", status: "canceled" });
    });

    it.each([
      ["pay to driver, accepted", {}, "accepted"],
      ["pay to driver, completed", {}, "completed"],
      ["pay to driver, rejected", {}, "rejected"],
      ["pay to driver, tomorrow", {}, "tomorrow"],
      ["pay to driver, future", {}, "future"],
      ["card authorized, accepted", { ...cardFields, paymentStatus: "authorized" }, "accepted"],
      ["card authorized, captured on completion", { ...cardFields, paymentStatus: "authorized" }, "completed"],
      ["card already captured, completed", { ...cardFields, paymentStatus: "captured" }, "completed"],
      ["card released on rejection", { ...cardFields, paymentStatus: "authorized" }, "rejected"],
      ["card released on cancellation", { ...cardFields, paymentStatus: "authorized" }, "cancelled"],
      ["return job paid with outbound", { ...cardFields, paymentStatus: "paid_with_outbound" }, "accepted"],
    ])("status path: %s", async (_name, overrides, nextStatus) => {
      seedBooking("ride", overrides);
      const result = await status("ride", nextStatus, false, "status-request", false);
      expect(result).toMatchObject({ status: nextStatus, smsNotification: "not_requested", emailNotification: "not_requested" });
      expect(harness.documents.get("bookings/ride")!.status).toBe(nextStatus);
      expect(smsJobs()).toHaveLength(0);
      expect(harness.email).not.toHaveBeenCalled();
    });

    it("sends only the channel that was ticked", async () => {
      seedBooking("sms-only");
      await status("sms-only", "accepted", false, "status-request", true);
      expect(smsJobs()).toHaveLength(1);
      expect(harness.email).not.toHaveBeenCalled();

      seedBooking("email-only");
      await status("email-only", "accepted", true, "status-request", false);
      expect(smsJobs()).toHaveLength(1);
      expect(harness.email).toHaveBeenCalledOnce();
    });

    it("can still send a status SMS later if the first choice skipped it", async () => {
      seedBooking("ride");
      await status("ride", "accepted", false, "first", false);
      await status("ride", "tomorrow", false, "second", false);
      await status("ride", "accepted", false, "third", true);
      expect(smsJobs()).toHaveLength(1);
    });

    it("treats a request with no choice at all as send nothing", async () => {
      seedBooking("ride");
      await updateBookingStatus.run(admin({ bookingId: "ride", status: "accepted" }));
      await updateBookingTaxi.run(admin({ bookingId: "ride", taxiNumber: "T1", requestId: "taxi-request" }));
      await updateBookingEta.run(admin({ bookingId: "ride", etaMinutes: 10, requestId: "arrival-request" }));
      expect(smsJobs()).toHaveLength(0);
      expect(harness.email).not.toHaveBeenCalled();
    });

    it("saves a taxi number silently, and retrying stays silent", async () => {
      seedBooking("ride");
      expect(await taxi("ride", false, "taxi-request", "T4796", false)).toMatchObject({
        taxiNumber: "T4796", delivery: "no_notification", emailNotification: "not_requested",
      });
      expect(harness.documents.get("bookings/ride")!.taxiNumber).toBe("T4796");
      expect(await taxi("ride", false, "taxi-request", "T4796", false)).toMatchObject({ delivery: "no_notification" });
      expect(smsJobs()).toHaveLength(0);
      expect(harness.email).not.toHaveBeenCalled();
    });

    it("does not call a phone-only customer unreachable when the admin sends nothing", async () => {
      seedBooking("ride", { contact: { ...contact, email: "" } });
      expect(await taxi("ride", false, "taxi-request", "T4796", false)).toMatchObject({ delivery: "no_notification" });
    });

    it("can email a taxi number without an SMS", async () => {
      seedBooking("ride");
      expect(await taxi("ride", true, "taxi-request", "T4796", false)).toMatchObject({ delivery: "email_sent", emailNotification: "sent" });
      expect(smsJobs()).toHaveLength(0);
      expect(harness.email).toHaveBeenCalledOnce();
    });

    it("does not count a silent taxi update against the SMS limit", async () => {
      seedBooking("ride");
      await taxi("ride", false, "taxi-request", "T4796", false);
      expect([...harness.documents.keys()].filter((path) => path.startsWith("smsRateLimits/"))).toHaveLength(0);
    });

    it("starts the arrival countdown without telling the customer", async () => {
      seedBooking("ride");
      const result = await updateBookingEta.run(admin({ bookingId: "ride", etaMinutes: 10, requestId: "arrival-request", sendSms: false, sendEmail: false }));
      expect(result).toMatchObject({ smsStatus: "not_requested", emailStatus: "not_requested" });
      expect(harness.documents.get("bookings/ride")!.etaMinutes).toBe(10);
      expect(harness.documents.get("bookingStatuses/ride")).toMatchObject({ etaMinutes: 10 });
      expect(smsJobs()).toHaveLength(0);
      expect(harness.email).not.toHaveBeenCalled();
    });

    it("can email an arrival update without an SMS", async () => {
      seedBooking("ride");
      const result = await updateBookingEta.run(admin({ bookingId: "ride", etaMinutes: 10, requestId: "arrival-request", sendSms: false, sendEmail: true }));
      expect(result).toMatchObject({ smsStatus: "not_requested", emailStatus: "sent" });
      expect(smsJobs()).toHaveLength(0);
    });

    it("creates a call booking without any message", async () => {
      const result = await createCallBookingWithSms.run(admin({
        websiteId: "northern_silver_taxi", phone: "+61412345678", message: "Booking confirmed for Jane",
        name: "Jane", email: "jane@example.test", sendSms: false, sendEmail: false, pickup, destination,
        stops: [], bookingType: "now", scheduledAt: null, vehicle: "Sedan", passengerCount: 1, luggage: 0,
        callBookingPaymentType: "cash", isReturn: false, returnTrip: null, fareCents: 4000, taxiNumber: "",
        instructions: "", routeDistanceKm: 20, routeDurationText: "30 mins",
      }));
      expect(result).toMatchObject({ status: "accepted", smsNotification: "not_requested", emailNotification: "not_requested" });
      expect(result).not.toHaveProperty("jobId");
      expect(harness.documents.get(`bookings/${result.bookingId}`)).toMatchObject({ status: "accepted", bookingSource: "call_booking" });
      expect(smsJobs()).toHaveLength(0);
      expect(harness.email).not.toHaveBeenCalled();
      expect([...harness.documents.keys()].filter((path) => path.startsWith("smsRateLimits/"))).toHaveLength(0);
    });

    it("still sends a rider their job SMS without asking", async () => {
      seedBooking("ride");
      await assignBookingRider.run(admin({ bookingId: "ride", riderPhone: "+61400000000", requestId: "rider-request" }));
      expect(smsJobs()).toHaveLength(1);
      expect(smsJobs()[0]).toMatchObject({ phone: "+61400000000", purpose: "rider_assignment" });
    });

    it("still tells a customer who adds their own contact details", async () => {
      seedBooking("ride", {
        websiteId: "airport_taxi", submissionFlow: "quick", customerCancelToken: "token",
        contact: { name: "", countryCode: "+61", countryIso: "AU", phone: "", email: "" },
      });
      await attachBookingContact.run({ data: {
        bookingId: "ride", cancelToken: "token", requestId: "contact-request",
        contact: { name: "Jane", countryCode: "+61", countryIso: "AU", phone: "412345678", email: "jane@example.test" },
      } } as Parameters<typeof attachBookingContact.run>[0]);
      expect(smsJobs()).toHaveLength(1);
      expect(harness.email).toHaveBeenCalledOnce();
    });

    it("does not stop a customer's own cancellation from messaging them", async () => {
      seedBooking("ride", { customerCancelToken: "token" });
      await cancelBooking.run({ data: { bookingId: "ride", cancelToken: "token" } } as Parameters<typeof cancelBooking.run>[0]);
      expect(smsJobs()).toHaveLength(1);
      expect(harness.email).toHaveBeenCalledOnce();
    });
  });

  describe("taxi number", () => {
    it("sends both SMS and email, once, even when the request is retried", async () => {
      seedBooking("ride");
      expect(await taxi("ride", true)).toMatchObject({ delivery: "sms_queued", emailNotification: "sent" });
      expect(await taxi("ride", true)).toMatchObject({ delivery: "sms_already_exists", emailNotification: "sent" });
      expect(harness.email).toHaveBeenCalledOnce();
      expect(harness.email.mock.calls[0][0].text).toBe("Your Taxi no is T4796.");
      expect(smsJobs()).toHaveLength(1);
    });

    it("keeps the SMS when the admin declines the email", async () => {
      seedBooking("ride");
      expect(await taxi("ride", false)).toMatchObject({ delivery: "sms_queued", emailNotification: "not_requested" });
      expect(harness.email).not.toHaveBeenCalled();
      expect(smsJobs()).toHaveLength(1);
    });

    it("finishes only the email when a retry follows a failed send", async () => {
      seedBooking("ride");
      harness.email.mockResolvedValueOnce({ data: null, error: { message: "Provider unavailable" } });
      expect(await taxi("ride", true)).toMatchObject({ delivery: "sms_queued", emailNotification: "failed" });
      expect(await taxi("ride", true)).toMatchObject({ delivery: "sms_already_exists", emailNotification: "sent" });
      expect(harness.email.mock.calls[1]).toEqual(harness.email.mock.calls[0]);
      expect(smsJobs()).toHaveLength(1);
    });

    it("emails a customer with no phone, and reports when nobody is told", async () => {
      seedBooking("ride", { contact: { ...contact, phone: "", phoneE164: "" } });
      expect(await taxi("ride", true)).toMatchObject({ delivery: "email_sent", emailNotification: "sent" });
      seedBooking("quiet", { contact: { ...contact, phone: "", phoneE164: "" } });
      expect(await taxi("quiet", false)).toMatchObject({ delivery: "no_notification" });
      seedBooking("unreachable", { contact: { ...contact, phone: "", phoneE164: "", email: "" } });
      expect(await taxi("unreachable", true)).toMatchObject({ delivery: "no_recipient" });
    });

    it("emails call bookings too, now that they can hold an address", async () => {
      seedBooking("ride", { bookingSource: "call_booking", contact: { ...contact, phone: "", phoneE164: "" } });
      expect(await taxi("ride", true)).toMatchObject({ delivery: "email_sent" });
    });
  });

  it("asks before sending an arrival email", async () => {
    seedBooking("ride");
    const eta = (requestId: string, sendEmail: boolean) => updateBookingEta.run(admin({ bookingId: "ride", etaMinutes: 10, requestId, sendSms: true, sendEmail }));
    expect(await eta("arrival-one", false)).toMatchObject({ emailStatus: "not_requested", smsStatus: "queued" });
    expect(harness.email).not.toHaveBeenCalled();
    expect(await eta("arrival-two", true)).toMatchObject({ emailStatus: "sent", smsStatus: "queued" });
    expect(harness.email).toHaveBeenCalledOnce();
  });

  describe("typed SMS", () => {
    const send = (data: Record<string, unknown>) => createManualSmsJob.run(admin(data));

    it("queues exactly the typed message for the gateway phone", async () => {
      const result = await send({ phone: "+61412345678", message: "Your driver is outside." });
      expect(result.status).toBe("pending");
      expect(smsJobs()).toHaveLength(1);
      expect(harness.documents.get(`smsJobs/${result.jobId}`)).toMatchObject({
        phone: "+61412345678", message: "Your driver is outside.", status: "pending",
        type: "manual", createdByUid: "dispatcher", claimedByUid: null, attempts: 0,
      });
    });

    it("accepts the longest message the popup allows", async () => {
      await send({ phone: "+61412345678", message: "a".repeat(640) });
      expect(String(smsJobs()[0].message)).toHaveLength(640);
      await expect(send({ phone: "+61412345678", message: "a".repeat(641) })).rejects.toMatchObject({ code: "invalid-argument" });
    });

    it.each([
      ["a local number", { phone: "0412345678", message: "Hello" }],
      ["a blank message", { phone: "+61412345678", message: "   " }],
    ])("refuses %s", async (_case, data) => {
      await expect(send(data)).rejects.toMatchObject({ code: "invalid-argument" });
      expect(smsJobs()).toHaveLength(0);
    });

    it("requires an admin", async () => {
      await expect(createManualSmsJob.run({ data: { phone: "+61412345678", message: "Hello" }, auth: { uid: "stranger", token: {} } } as never))
        .rejects.toMatchObject({ code: "permission-denied" });
      expect(smsJobs()).toHaveLength(0);
    });

    it("stops at the hourly limit", async () => {
      for (let sent = 0; sent < 60; sent += 1) await send({ phone: "+61412345678", message: "Hello" });
      await expect(send({ phone: "+61412345678", message: "Hello" })).rejects.toMatchObject({ code: "resource-exhausted" });
      expect(smsJobs()).toHaveLength(60);
    });
  });

  describe("call bookings", () => {
    const callBooking = (changes: Record<string, unknown> = {}) => createCallBookingWithSms.run(admin({
      websiteId: "northern_silver_taxi", phone: "+61412345678", message: "Booking confirmed for Jane",
      name: "Jane", email: "jane@example.test", sendSms: true, sendEmail: true, pickup, destination, stops: [],
      bookingType: "now", scheduledAt: null, vehicle: "Sedan", passengerCount: 1, luggage: 0,
      callBookingPaymentType: "cash", isReturn: false, returnTrip: null, fareCents: 4000,
      taxiNumber: "", instructions: "", routeDistanceKm: 20, routeDurationText: "30 mins", ...changes,
    }));

    it("stores the address and emails the same text as the SMS", async () => {
      const result = await callBooking();
      expect(result).toMatchObject({ emailNotification: "sent" });
      expect(harness.email.mock.calls[0][0]).toMatchObject({ to: "jane@example.test", text: "Booking confirmed for Jane" });
      expect((harness.documents.get(`bookings/${result.bookingId}`)!.contact as { email: string }).email).toBe("jane@example.test");
    });

    it("keeps the address without emailing when the admin says no", async () => {
      const result = await callBooking({ sendEmail: false });
      expect(result).toMatchObject({ emailNotification: "not_requested" });
      expect(harness.email).not.toHaveBeenCalled();
      expect((harness.documents.get(`bookings/${result.bookingId}`)!.contact as { email: string }).email).toBe("jane@example.test");
    });

    it("still works with no email, and rejects a malformed one", async () => {
      expect(await callBooking({ email: "", sendEmail: false })).toMatchObject({ emailNotification: "not_requested" });
      await expect(callBooking({ email: "not-an-email" })).rejects.toMatchObject({ code: "invalid-argument" });
    });

    it("shows the agreed fare instead of a historical record on later messages", async () => {
      seedBooking("ride", { bookingSource: "call_booking", status: "tomorrow" });
      await status("ride", "accepted");
      expect(harness.email.mock.calls[0][0].text).toContain("Fare: $40.00 AUD");
      expect(harness.email.mock.calls[0][0].text).not.toContain("Historical");
    });
  });

  it("emails a customer who cancels, once", async () => {
    seedBooking("ride", { customerCancelToken: "token" });
    const cancel = () => cancelBooking.run({ data: { bookingId: "ride", cancelToken: "token" } } as Parameters<typeof cancelBooking.run>[0]);
    await cancel();
    await cancel();
    expect(harness.email).toHaveBeenCalledOnce();
    expect(harness.email.mock.calls[0][0].text).toBe(smsJobs()[0].message);
  });

  it.each([
    ["northern_silver_taxi", "pay_to_driver", "Pay to driver"],
    ["silver_cab", "cabcharge", "Cabcharge"],
  ])("sends a fare-free booking receipt for %s paid by %s", async (websiteId, paymentMethod, label) => {
    const data = {
      websiteId, checkoutAttemptId: "offline-attempt", pickup, destination,
      stops: [], bookingType: "now", scheduledAt: null, isReturn: false, returnTrip: null,
      fixedPrice: true, paymentMethod, vehicle: "Sedan",
      passengerCount: 1, luggage: 0, bookFullVehicle: false, babySeat: false,
      airportDirection: null, airportTerminalId: null, contact, notes: "", legalAccepted: true,
    };
    const request = (payload: unknown) => ({ data: payload }) as Parameters<typeof createBookingCheckout.run>[0];
    const preview = await previewBookingPayment.run(request(data));
    const result = await createBookingCheckout.run(request({
      ...data,
      acknowledgedPricingFingerprint: preview.pricingFingerprint,
      acknowledgedPaymentTotalCents: preview.paymentTotalCents,
    }));
    expect(result).toMatchObject({ status: "pending", paymentMethod });
    const [[receipt]] = emailsTo(contact.email);
    expect(receipt.subject).toContain("Booking request received");
    expect(receipt.text).toContain(`Payment: ${label}`);
    expect(receipt.text).not.toMatch(/fare|\$/i);
    expect(receipt.html).not.toMatch(/fare|\$/i);
    expect(smsJobs()[0].message).not.toMatch(/fare|\$/i);
  });

  describe("online payments", () => {
    const session = { id: "cs_1", metadata: { bookingId: "ride" }, payment_intent: "pi_1" };
    const pendingCard = {
      status: "payment_pending", paymentStatus: "checkout_created", paymentMethod: "online",
      stripePaymentIntentId: "pi_1", stripeCheckoutSessionId: "cs_1",
    };

    beforeEach(() => {
      harness.documents.set("bookingRecipients/recipient", {
        name: "Dispatch", email: "dispatch@example.test", active: true,
        channels: { email: true, sms: false }, websiteIds: ["northern_silver_taxi"],
      });
      harness.retrieveIntent.mockResolvedValue({ id: "pi_1", status: "requires_capture" });
    });

    it("sends nothing while the customer is still at checkout", async () => {
      harness.createCheckoutSession.mockResolvedValue({
        id: "cs_1", url: "https://checkout.stripe.com/c/1", payment_intent: "pi_1", created: 1_790_000_000,
      });
      const data = {
        websiteId: "northern_silver_taxi", checkoutAttemptId: "online-attempt", pickup, destination,
        stops: [], bookingType: "now", scheduledAt: null, isReturn: false, returnTrip: null,
        fixedPrice: true, paymentMethod: "online", onlinePaymentType: "stripe_card", vehicle: "Sedan",
        passengerCount: 1, luggage: 0, bookFullVehicle: false, babySeat: false, airportDirection: null,
        airportTerminalId: null, contact, notes: "", legalAccepted: true,
      };
      const request = (payload: unknown) => ({ data: payload }) as Parameters<typeof createBookingCheckout.run>[0];
      const preview = await previewBookingPayment.run(request(data));
      const result = await createBookingCheckout.run(request({
        ...data,
        acknowledgedPricingFingerprint: preview.pricingFingerprint,
        acknowledgedPaymentTotalCents: preview.paymentTotalCents,
      }));
      expect(result).toMatchObject({ status: "payment_pending" });
      expect(harness.email).not.toHaveBeenCalled();
      expect(smsJobs()).toHaveLength(0);
    });

    it.each(["northern_silver_taxi", "silver_cab"])(
      "announces %s bookings once when payment is authorized, with amounts only in the dispatch email",
      async (websiteId) => {
        harness.documents.set("bookingRecipients/recipient", {
          name: "Dispatch", email: "dispatch@example.test", active: true,
          channels: { email: true, sms: false }, websiteIds: [websiteId],
        });
        seedBooking("ride", {
          ...pendingCard, websiteId, estimateLowerCents: 3500, estimateUpperCents: 4500,
          onlinePaymentSurchargeCents: 200, paymentTotalCents: 4200,
        });
        await webhook("evt_1", "checkout.session.completed", session);
        expect(emailsTo("dispatch@example.test")).toHaveLength(1);
        expect(emailsTo(contact.email)).toHaveLength(1);
        expect(emailsTo("dispatch@example.test")[0][0].text).toContain("Status: pending");
        expect(emailsTo("dispatch@example.test")[0][0].text).toContain("Amount authorized online");
        const [[receipt]] = emailsTo(contact.email);
        expect(receipt.text).not.toMatch(/fare|surcharge|\$/i);
        expect(receipt.html).not.toMatch(/fare|surcharge|\$/i);
        expect(smsJobs()).toHaveLength(1);
        expect(smsJobs()[0].message).not.toMatch(/fare|surcharge|\$/i);

        await webhook("evt_2", "checkout.session.completed", session);
        expect(harness.email).toHaveBeenCalledTimes(2);
        expect(smsJobs()).toHaveLength(1);
      },
    );

    it("does not repeat an SMS already queued by a booking made before this change", async () => {
      seedBooking("ride", pendingCard);
      harness.documents.set("smsJobs/booking-status-ride-pending", { status: "sent", message: "old" });
      await webhook("evt_1", "checkout.session.completed", session);
      expect(harness.documents.get("smsJobs/booking-status-ride-pending")).toMatchObject({ status: "sent" });
    });

    it("falls back to the default inbox only when every recipient email fails", async () => {
      seedBooking("ride", pendingCard);
      harness.email.mockImplementationOnce(async () => { throw new Error("Provider unavailable"); });
      await webhook("evt_1", "checkout.session.completed", session);
      expect(emailsTo("dispatch@example.test")).toHaveLength(1);
      expect(emailsTo("inbox@example.test")).toHaveLength(1);
    });

    it("leaves the default inbox out when a recipient received the booking", async () => {
      seedBooking("ride", pendingCard);
      await webhook("evt_1", "checkout.session.completed", session);
      expect(emailsTo("inbox@example.test")).toHaveLength(0);
    });

    it("stays silent for an abandoned checkout", async () => {
      seedBooking("ride", pendingCard);
      await webhook("evt_1", "checkout.session.expired", session);
      expect(harness.email).not.toHaveBeenCalled();
      expect(smsJobs()).toHaveLength(0);
    });

    describe("refunds", () => {
      const refund = (metadata: Record<string, string>) => ({
        id: "re_1", status: "succeeded", amount: 2000, created: 1_790_000_000,
        payment_intent: "pi_1", currency: "aud", metadata,
      });

      it.each([
        ["neither", { notifySms: "false", notifyEmail: "false" }, 0, 0],
        ["SMS only", { notifySms: "true", notifyEmail: "false" }, 1, 0],
        ["email only", { notifySms: "false", notifyEmail: "true" }, 0, 1],
        ["both", { notifySms: "true", notifyEmail: "true" }, 1, 1],
      ])("sends what the admin chose: %s", async (_name, metadata, sms, emails) => {
        seedBooking("ride", { ...pendingCard, status: "completed", paymentStatus: "captured" });
        await webhook("evt_1", "refund.updated", refund(metadata));
        expect(smsJobs()).toHaveLength(sms);
        expect(harness.email).toHaveBeenCalledTimes(emails);
      });

      it("emails once for a refund made directly in Stripe, even if events repeat", async () => {
        seedBooking("ride", { ...pendingCard, status: "completed", paymentStatus: "captured" });
        await webhook("evt_1", "refund.updated", refund({}));
        await webhook("evt_2", "refund.updated", refund({}));
        expect(harness.email).toHaveBeenCalledOnce();
        expect(harness.email.mock.calls[0][0].text).toBe(smsJobs()[0].message);
      });

      it("still emails a customer with no valid phone", async () => {
        seedBooking("ride", {
          ...pendingCard, status: "completed", paymentStatus: "captured",
          contact: { ...contact, phone: "", phoneE164: "" },
        });
        await webhook("evt_1", "refund.updated", refund({ notifySms: "true", notifyEmail: "true" }));
        expect(harness.email).toHaveBeenCalledOnce();
        expect(smsJobs()).toHaveLength(0);
      });
    });
  });

  describe("booking edits", () => {
    const newPickup = { id: "n", address: "Bondi Beach", label: "Bondi", lat: -33.89, lng: 151.27 };

    it("saves the change and sends every chosen notification once", async () => {
      seedBooking("ride", { riderPhone: "+61400000000", estimateLowerCents: 3000, estimateUpperCents: 5000 });
      const result = await edit("ride", { pickup: newPickup, fareCents: 5500 });
      expect(result).toMatchObject({
        changed: ["Route", "Fare"], smsNotification: "queued", riderSmsNotification: "queued", emailNotification: "sent",
      });
      expect(harness.documents.get("bookings/ride")).toMatchObject({ pickup: newPickup, fare: 55, amountCents: 5500, fixedPrice: true });
      const [customer, rider] = smsJobs();
      expect(customer.message).toContain("Bondi");
      expect(customer.message).toContain("$55.00 AUD");
      expect(harness.email.mock.calls[0][0].text).toBe(customer.message);
      expect(rider).toMatchObject({ phone: "+61400000000", purpose: "booking_update_rider" });
      expect(rider.message).toContain("Bondi Beach");
      expect(harness.documents.get("bookings/ride/edits/edit-request")).toMatchObject({
        createdByUid: "dispatcher", changed: ["Route", "Fare"],
        before: { fareCents: 4000 }, after: { fareCents: 5500 },
      });
    });

    it("sends nothing when every notification is unticked", async () => {
      seedBooking("ride");
      const result = await edit("ride", { notes: "Gate code 1234", notify: { sms: false, email: false, rider: false } });
      expect(result).toMatchObject({ smsNotification: "not_requested", emailNotification: "not_requested" });
      expect(harness.email).not.toHaveBeenCalled();
      expect(smsJobs()).toHaveLength(0);
      expect(harness.documents.get("bookings/ride")).toMatchObject({ notes: "Gate code 1234" });
    });

    it("emails the corrected address, not the old one", async () => {
      seedBooking("ride");
      await edit("ride", { contact: { name: "Jane", phone: "+61412345678", email: "new@example.test" } });
      expect(harness.email.mock.calls[0][0].to).toBe("new@example.test");
      expect(harness.email.mock.calls[0][0].text).not.toMatch(/fare|\$/i);
      expect(smsJobs()[0].message).not.toMatch(/fare|\$/i);
    });

    it("adopts a corrected phone number for SMS", async () => {
      seedBooking("ride");
      await edit("ride", { contact: { name: "Jane", phone: "+61498765432", email: "jane@example.test" } });
      expect(smsJobs()[0].phone).toBe("+61498765432");
    });

    it("applies a retried request only once and finishes a failed email", async () => {
      seedBooking("ride");
      harness.email.mockResolvedValueOnce({ data: null, error: { message: "Provider unavailable" } });
      expect(await edit("ride", { fareCents: 5500 })).toMatchObject({ emailNotification: "failed" });
      expect(await edit("ride", { fareCents: 5500 })).toMatchObject({ emailNotification: "sent" });
      expect(smsJobs()).toHaveLength(1);
      expect(harness.email.mock.calls[1]).toEqual(harness.email.mock.calls[0]);
    });

    it("rejects a reused request ID with different details", async () => {
      seedBooking("ride");
      await edit("ride", { fareCents: 5500 });
      await expect(edit("ride", { fareCents: 6000 })).rejects.toMatchObject({ code: "failed-precondition" });
    });

    it("saves nothing when nothing changed", async () => {
      seedBooking("ride");
      await expect(edit("ride")).rejects.toMatchObject({ code: "failed-precondition", message: "No changes to save." });
      expect(harness.email).not.toHaveBeenCalled();
    });

    it.each(["completed", "cancelled", "rejected", "payment_pending"])("refuses to edit a %s booking", async (bookingStatus) => {
      seedBooking("ride", { status: bookingStatus });
      await expect(edit("ride", { fareCents: 5500 })).rejects.toMatchObject({ code: "failed-precondition" });
    });

    it("requires an admin", async () => {
      seedBooking("ride");
      await expect(updateBookingDetails.run({ data: {}, auth: { uid: "stranger", token: {} } } as never)).rejects.toMatchObject({ code: "permission-denied" });
    });

    it("locks the fare of a card booking but still lets the route change", async () => {
      const card = { status: "pending", paymentStatus: "authorized", paymentMethod: "online", estimateLowerCents: 3000 };
      seedBooking("ride", card);
      await expect(edit("ride", { fareCents: 5500 })).rejects.toMatchObject({ code: "failed-precondition" });
      await edit("ride", { pickup: newPickup }, "route-request");
      expect(harness.documents.get("bookings/ride")).toMatchObject({ pickup: newPickup, fare: 40, estimateLowerCents: 3000 });
    });

    it("rejects a pickup in the past only when the time actually changed", async () => {
      seedBooking("ride", { bookingType: "later", scheduledAt: "2026-10-07T09:00" });
      const unchanged = { bookingType: "later", scheduledAt: "2026-10-07T09:00" };
      await expect(edit("ride", { ...unchanged, notes: "Gate code" }, "late-note")).resolves.toMatchObject({ changed: ["Notes"] });
      await expect(edit("ride", { ...unchanged, scheduledAt: "2026-10-07T10:00" }, "late-time")).rejects.toMatchObject({ code: "failed-precondition" });
    });

    describe("return trips", () => {
      function seedReturnTrip() {
        const returnTrip = { scheduledAt: "2026-10-10T17:00", pickup: destination, destination: pickup };
        seedBooking("out", {
          tripLeg: "outbound", linkedBookingId: "out-return", linkedDisplayId: "26103001-R", isReturn: true,
          returnTrip, bookingType: "later", scheduledAt: "2026-10-10T09:00", fare: 80, amountCents: 8000,
          rideFareCents: 8000, paymentTotalCents: 8000, jobFareCents: 4000,
        });
        seedBooking("out-return", {
          tripLeg: "return", linkedBookingId: "out", linkedDisplayId: "26103001", displayId: "26103001-R",
          pickup: destination, destination: pickup, bookingType: "later", scheduledAt: "2026-10-10T17:00",
          fare: 40, amountCents: 4000, jobFareCents: 4000,
        });
      }
      const outboundTimes = { bookingType: "later", scheduledAt: "2026-10-10T09:00" };
      const returnFields = { ...outboundTimes, scheduledAt: "2026-10-10T17:00", pickup: destination, destination: pickup };

      it("copies contact changes to the other leg", async () => {
        seedReturnTrip();
        await edit("out", { ...outboundTimes, contact: { name: "Janet", phone: "+61412345678", email: "jane@example.test" } });
        expect((harness.documents.get("bookings/out-return")!.contact as { name: string }).name).toBe("Janet");
      });

      it("keeps the customer total equal to both legs when either fare changes", async () => {
        seedReturnTrip();
        await edit("out", { ...outboundTimes, fareCents: 5000 });
        expect(harness.documents.get("bookings/out")).toMatchObject({ jobFareCents: 5000, fare: 90, amountCents: 9000, rideFareCents: 9000, paymentTotalCents: 9000 });
        await edit("out-return", { ...returnFields, fareCents: 6000 }, "return-fare");
        expect(harness.documents.get("bookings/out-return")).toMatchObject({ jobFareCents: 6000, fare: 60, amountCents: 6000 });
        expect(harness.documents.get("bookings/out")).toMatchObject({ jobFareCents: 5000, fare: 110, amountCents: 11000, rideFareCents: 11000 });
      });

      it("keeps the outbound booking's return details in step with the return job", async () => {
        seedReturnTrip();
        await edit("out-return", { ...returnFields, scheduledAt: "2026-10-10T18:30" });
        expect((harness.documents.get("bookings/out")!.returnTrip as { scheduledAt: string }).scheduledAt).toBe("2026-10-10T18:30");
      });

      it("enforces the order of the two legs", async () => {
        seedReturnTrip();
        await expect(edit("out", { ...outboundTimes, scheduledAt: "2026-10-10T18:00" })).rejects.toThrow("Return time must be after");
        await expect(edit("out-return", { ...returnFields, scheduledAt: "2026-10-10T08:00" })).rejects.toThrow("Return time must be after");
      });

      it("keeps a return job scheduled and free of stops", async () => {
        seedReturnTrip();
        await expect(edit("out-return", { ...returnFields, stops: [pickup] })).rejects.toMatchObject({ code: "invalid-argument" });
        await expect(edit("out-return", { ...returnFields, bookingType: "now", scheduledAt: null })).rejects.toMatchObject({ code: "invalid-argument" });
      });
    });

    it.each(["northern_silver_taxi", "silver_cab", "airport_taxi", "velora"])(
      "keeps the update within the SMS limit at maximum length for %s", async (websiteId) => {
        const longLabel = "L".repeat(180);
        const stop = { ...pickup, label: longLabel };
        seedBooking("ride", { websiteId, contact: { ...contact, name: "N".repeat(120) } });
        await edit("ride", {
          contact: { name: "M".repeat(120), phone: "+61412345678", email: "jane@example.test" },
          pickup: { ...pickup, label: longLabel },
          destination: { ...destination, label: longLabel },
          stops: [stop, stop, stop, stop],
        });
        expect(String(smsJobs()[0].message).length).toBeLessThanOrEqual(640);
      });

    it.each([
      ["velora", "0498 374 409"],
      ["northern_silver_taxi", "1300 046 956"],
      ["silver_cab", "1300 046 956"],
    ])("gives %s customers their website's support number", async (websiteId, phone) => {
      seedBooking("ride", { websiteId });
      await edit("ride", { notes: "Gate code 1234" });
      const message = String(smsJobs()[0].message);
      expect(message).toContain(phone);
      if (websiteId === "velora") expect(message).not.toContain("1300 046 956");
    });
  });
});
