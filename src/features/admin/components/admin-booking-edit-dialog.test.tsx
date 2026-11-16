// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  BookingRecord,
  Location,
  UpdateBookingDetailsResult,
} from "@/features/booking/types/booking";
import {
  AdminBookingEditDialog,
  canEditBooking,
  getBookingEditNotice,
  isBookingFareLocked,
} from "./admin-booking-edit-dialog";

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  route: {
    distanceMeters: null as number | null,
    distanceKm: null as number | null,
    durationText: null as string | null,
    isCalculating: false,
    routeError: null as string | null,
  },
  routeInputs: vi.fn(),
}));

vi.mock("@/features/booking/lib/booking-service", () => ({ updateBookingDetails: mocks.update }));
vi.mock("@/lib/firebase", () => ({ getClientDb: () => ({}) }));
vi.mock("firebase/firestore", () => ({
  doc: () => ({}),
  getDoc: async () => ({ exists: () => false }),
}));
vi.mock("@/features/booking/hooks/use-driving-route-metrics", () => ({
  useDrivingRouteMetrics: (pickup: Location | null) => {
    mocks.routeInputs(pickup);
    return mocks.route;
  },
}));
vi.mock("@/features/booking/components/location-input", () => ({
  LocationInput: ({
    label,
    location,
    onLocationChange,
  }: {
    label: string;
    location: Location | null;
    onLocationChange: (location: Location) => void;
  }) => (
    <input
      aria-label={label}
      value={location?.address ?? ""}
      onChange={(event) =>
        onLocationChange({ ...(location as Location), id: "moved", address: event.target.value, lat: -33.9 })
      }
    />
  ),
}));

// jsdom has no layout engine; Radix checkboxes only use this to measure themselves.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const city: Location = { id: "p", address: "Sydney CBD", label: "City", lat: -33.86, lng: 151.2 };
const airport: Location = { id: "d", address: "Sydney Airport", label: "Airport", lat: -33.94, lng: 151.17 };
const booking = {
  id: "ride-1",
  displayId: "26103001",
  websiteId: "northern_silver_taxi",
  status: "pending",
  paymentMethod: "pay_to_driver",
  paymentStatus: "pay_to_driver",
  contact: { name: "Jane", countryCode: "+61", phone: "412345678", phoneE164: "+61412345678", email: "jane@example.test" },
  pickup: city,
  destination: airport,
  stops: [],
  bookingType: "now",
  scheduledAt: null,
  vehicle: "Sedan",
  passengerCount: 1,
  luggage: 0,
  babySeat: false,
  notes: "",
  fare: 40,
  routeDistanceKm: 20,
  routeDurationText: "30 mins",
} as unknown as BookingRecord;
const saved: UpdateBookingDetailsResult = {
  bookingId: "ride-1",
  changed: ["Fare"],
  smsNotification: "queued",
  riderSmsNotification: "not_requested",
  emailNotification: "sent",
};

function open(overrides: Partial<BookingRecord> = {}) {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  render(<AdminBookingEditDialog booking={{ ...booking, ...overrides }} onSaved={onSaved} onClose={onClose} />);
  return { onSaved, onClose };
}
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

describe("who may edit", () => {
  it.each(["pending", "accepted", "tomorrow", "future"] as const)("offers Edit on a %s booking", (status) => {
    expect(canEditBooking({ status })).toBe(true);
  });

  it.each(["payment_pending", "completed", "cancelled", "rejected"] as const)("hides Edit on a %s booking", (status) => {
    expect(canEditBooking({ status })).toBe(false);
  });

  it("locks the fare only for card-held money", () => {
    expect(isBookingFareLocked({ paymentMethod: "online", paymentStatus: "authorized" })).toBe(true);
    expect(isBookingFareLocked({ paymentMethod: "online", paymentStatus: "paid_with_outbound" })).toBe(true);
    expect(isBookingFareLocked({ paymentMethod: "pay_to_driver", paymentStatus: "pay_to_driver" })).toBe(false);
  });
});

describe("edit dialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.route.distanceKm = null;
    mocks.route.durationText = null;
    mocks.route.isCalculating = false;
    mocks.update.mockResolvedValue(saved);
  });
  afterEach(cleanup);

  it("opens with the booking's details and nothing ticked to send", () => {
    open({ riderPhone: "+61400000000" });
    expect(screen.getByLabelText<HTMLInputElement>("Customer name").value).toBe("Jane");
    expect(screen.getByLabelText<HTMLInputElement>("Pickup").value).toBe("Sydney CBD");
    expect(screen.getByLabelText<HTMLInputElement>("Fare (AUD)").value).toBe("40.00");
    for (const name of [/Customer SMS/, /Customer email/, /Rider SMS/]) {
      expect(screen.getByRole("checkbox", { name }).getAttribute("data-state")).toBe("unchecked");
    }
  });

  it("saves the edited fields with the chosen notifications", async () => {
    const { onSaved } = open();
    fireEvent.change(screen.getByLabelText("Fare (AUD)"), { target: { value: "55.50" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Customer email/ }));
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
    expect(mocks.update.mock.calls[0][0]).toMatchObject({
      bookingId: "ride-1",
      fareCents: 5550,
      notify: { sms: false, email: true, rider: false },
    });
  });

  it("sends nothing unless a box is ticked", async () => {
    const { onSaved } = open({ riderPhone: "+61400000000" });
    fireEvent.change(screen.getByLabelText("Fare (AUD)"), { target: { value: "55.50" } });
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mocks.update.mock.calls[0][0].notify).toEqual({ sms: false, email: false, rider: false });
  });

  it("does not spend a Directions request on an untouched route", () => {
    open();
    expect(mocks.routeInputs).toHaveBeenCalledWith(null);
  });

  it("measures a changed route and sends its new metrics", async () => {
    mocks.route.distanceKm = 12.5;
    mocks.route.durationText = "18 mins";
    const { onSaved } = open();
    fireEvent.change(screen.getByLabelText("Pickup"), { target: { value: "Bondi Beach" } });
    expect(mocks.routeInputs).toHaveBeenLastCalledWith(expect.objectContaining({ address: "Bondi Beach" }));
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mocks.update.mock.calls[0][0]).toMatchObject({ routeDistanceKm: 12.5, routeDurationText: "18 mins" });
  });

  it("offers a suggested fare but never replaces the fare by itself", async () => {
    mocks.route.distanceKm = 60;
    open();
    fireEvent.change(screen.getByLabelText("Pickup"), { target: { value: "Bondi Beach" } });
    const useSuggestion = await screen.findByRole("button", { name: "Use this" });
    expect(screen.getByLabelText<HTMLInputElement>("Fare (AUD)").value).toBe("40.00");
    fireEvent.click(useSuggestion);
    expect(screen.getByLabelText<HTMLInputElement>("Fare (AUD)").value).not.toBe("40.00");
  });

  it("waits for the route before saving", () => {
    mocks.route.isCalculating = true;
    open();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save changes" }).disabled).toBe(true);
  });

  it("locks the fare on a card booking and keeps the charged amount", async () => {
    const { onSaved } = open({ paymentMethod: "online", paymentStatus: "authorized" });
    expect(screen.getByLabelText<HTMLInputElement>("Fare (AUD)").disabled).toBe(true);
    expect(screen.getByText(/can't change after a card payment/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Customer name"), { target: { value: "Janet" } });
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mocks.update.mock.calls[0][0].fareCents).toBe(4000);
  });

  it("edits the job's own fare on a return leg", () => {
    open({ tripLeg: "outbound", linkedDisplayId: "26103001-R", fare: 80, jobFareCents: 4000 });
    expect(screen.getByLabelText<HTMLInputElement>("Job fare (AUD)").value).toBe("40.00");
    expect(screen.getByText(/Open job 26103001-R to edit the return/)).toBeTruthy();
  });

  it("keeps a return job scheduled and without stops", () => {
    open({ tripLeg: "return", linkedDisplayId: "26103001", bookingType: "later", scheduledAt: "2026-11-01T09:00" });
    expect(screen.queryByRole("group", { name: "Pickup timing" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add stop" })).toBeNull();
  });

  it("disables email until the address is valid", () => {
    open();
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "not-an-email" } });
    expect(screen.getByRole("checkbox", { name: /Customer email/ }).hasAttribute("disabled")).toBe(true);
    save();
    expect(screen.getByRole("alert").textContent).toBe("Enter a valid email address.");
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("refuses to blank a saved phone number", () => {
    open();
    fireEvent.change(screen.getByLabelText("Phone number"), { target: { value: " " } });
    save();
    expect(screen.getByRole("alert").textContent).toBe("A contact number is required.");
  });

  it("does not require contact details a quick booking never had", async () => {
    const { onSaved } = open({ contact: { name: "", countryCode: "+61", phone: "", email: "" } });
    fireEvent.change(screen.getByLabelText("Fare (AUD)"), { target: { value: "50" } });
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mocks.update.mock.calls[0][0].notify).toMatchObject({ sms: false, email: false });
  });

  it("allows a pickup time already in the past until that time is changed", async () => {
    const { onSaved } = open({ bookingType: "later", scheduledAt: "2020-01-01T09:00" });
    fireEvent.change(screen.getByLabelText("Customer name"), { target: { value: "Janet" } });
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it("rejects a newly chosen past pickup time", () => {
    open({ bookingType: "later", scheduledAt: "2020-01-01T09:00" });
    fireEvent.change(screen.getByLabelText(/Date & Time/), { target: { value: "2020-02-01T09:00" } });
    save();
    expect(screen.getByRole("alert").textContent).toMatch(/past/);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("shows the server's message and retries with the same request ID", async () => {
    mocks.update.mockRejectedValueOnce(new Error("No changes to save."));
    const { onSaved } = open();
    save();
    expect((await screen.findByRole("alert")).textContent).toBe("No changes to save.");
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mocks.update.mock.calls[1][0].requestId).toBe(mocks.update.mock.calls[0][0].requestId);
  });

  it("uses a new request ID once the details change", async () => {
    mocks.update.mockRejectedValueOnce(new Error("Network interrupted"));
    const { onSaved } = open();
    save();
    await screen.findByRole("alert");
    fireEvent.change(screen.getByLabelText("Fare (AUD)"), { target: { value: "60" } });
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(mocks.update.mock.calls[1][0].requestId).not.toBe(mocks.update.mock.calls[0][0].requestId);
  });

  it("closes without saving on Cancel", () => {
    const { onClose } = open();
    fireEvent.click(screen.getAllByRole("button", { name: "Cancel" })[0]);
    expect(onClose).toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
});

describe("edit notice", () => {
  it("lists what changed and every message sent", () => {
    expect(getBookingEditNotice({ ...saved, riderSmsNotification: "queued" })).toBe(
      "Booking updated (Fare). Customer SMS queued. Rider SMS queued. Customer email sent.",
    );
  });

  it("says so when nobody was told", () => {
    expect(
      getBookingEditNotice({ ...saved, smsNotification: "not_requested", emailNotification: "not_requested" }),
    ).toBe("Booking updated (Fare). No message was sent.");
  });

  it("warns when a chosen channel could not be used", () => {
    expect(getBookingEditNotice({ ...saved, smsNotification: "not_available" })).toContain("No valid customer phone");
  });
});
