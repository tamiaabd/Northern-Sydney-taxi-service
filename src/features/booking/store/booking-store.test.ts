// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import { getStepIssues, useBookingStore } from "./booking-store";

describe("single-step booking workflow", () => {
  beforeEach(() => {
    localStorage.clear();
    useBookingStore.getState().resetBooking();
  });

  it("keeps the form on its only step", () => {
    useBookingStore.getState().setStep(4);
    expect(useBookingStore.getState().step).toBe(1);

    useBookingStore.getState().nextStep();
    expect(useBookingStore.getState().step).toBe(1);
  });

  it("defaults payment to Pay to driver", () => {
    expect(useBookingStore.getState().paymentMethod).toBe("pay_to_driver");
  });

  it("clears the trip form but keeps the submitted booking for the confirmation page", () => {
    const state = useBookingStore.getState();
    state.setNotes("Gate code 1234");
    state.setSubmittedBooking({
      bookingId: "booking-1",
      status: "pending",
      paymentStatus: "pay_to_driver",
      paymentMethod: "pay_to_driver",
      fare: 50,
      currency: "AUD",
      routeDistanceKm: 12,
      routeDurationText: "20 mins",
    });

    useBookingStore.getState().clearBookingForm();

    expect(useBookingStore.getState().notes).toBe("");
    expect(useBookingStore.getState().submittedBooking?.bookingId).toBe("booking-1");
  });

  it("requires legal acceptance in booking details", () => {
    expect(getStepIssues(useBookingStore.getState())).toContain(
      "Accept the collection statement, privacy notice, fare policy, and terms.",
    );

    useBookingStore.getState().setLegalAccepted(true);
    expect(getStepIssues(useBookingStore.getState())).not.toContain(
      "Accept the collection statement, privacy notice, fare policy, and terms.",
    );
  });

  it("requires passenger contact details in booking details", () => {
    expect(getStepIssues(useBookingStore.getState())).toContain(
      "Enter the passenger name.",
    );
    expect(getStepIssues(useBookingStore.getState())).toContain(
      "Enter a contact number.",
    );

    useBookingStore.getState().setContact({ name: "Jane Doe", phone: "412 345 678" });
    expect(getStepIssues(useBookingStore.getState())).not.toContain(
      "Enter the passenger name.",
    );
    expect(getStepIssues(useBookingStore.getState())).not.toContain(
      "Enter a contact number.",
    );
  });

  it("defaults to one way and doubles the fare with a reversed return route", () => {
    const pickup = { id: "pickup", label: "City", address: "City", lat: -33.86, lng: 151.2 };
    const destination = { id: "drop", label: "Airport", address: "Airport", lat: -33.94, lng: 151.18 };
    const state = useBookingStore.getState();

    expect(state.isReturn).toBe(false);
    state.setPickup(pickup);
    state.setDestination(destination);
    state.setRouteMetrics(10_000, 10, "20 mins");
    const oneWayFare = useBookingStore.getState().fare;
    useBookingStore.getState().setIsReturn(true);

    expect(useBookingStore.getState().fare).toBe(oneWayFare * 2);
    expect(useBookingStore.getState().returnPickup).toEqual(destination);
    expect(useBookingStore.getState().returnDestination).toEqual(pickup);

    useBookingStore.getState().addDestination();
    expect(useBookingStore.getState().returnPickup).toBeNull();
  });

  it("keeps a custom return route until it is reset", () => {
    const pickup = { id: "pickup", label: "City", address: "City", lat: -33.86, lng: 151.2 };
    const destination = { id: "drop", label: "Airport", address: "Airport", lat: -33.94, lng: 151.18 };
    const custom = { id: "custom", label: "Hotel", address: "Hotel", lat: -33.87, lng: 151.21 };
    const state = useBookingStore.getState();
    state.setPickup(pickup);
    state.setDestination(destination);
    state.setIsReturn(true);
    useBookingStore.getState().setReturnPickup(custom);
    useBookingStore.getState().setDestination({ ...destination, address: "New airport" });
    expect(useBookingStore.getState().returnPickup).toEqual(custom);

    useBookingStore.getState().resetReturnRoute();
    expect(useBookingStore.getState().returnPickup?.address).toBe("New airport");
    expect(useBookingStore.getState().returnDestination).toEqual(pickup);
  });

  it("requires a return time after the outbound pickup and applies the online window", () => {
    const state = useBookingStore.getState();
    state.setBookingType("later");
    const outboundTime = useBookingStore.getState().scheduledAt;
    useBookingStore.getState().setIsReturn(true);
    expect(getStepIssues(useBookingStore.getState())).toContain("Choose a return date and time.");

    useBookingStore.getState().setReturnScheduledAt(outboundTime);
    expect(getStepIssues(useBookingStore.getState())).toContain(
      "Return time must be after the outbound pickup.",
    );

    useBookingStore.getState().setBookingType("now");
    useBookingStore.getState().setReturnScheduledAt("2099-01-01T12:00");
    useBookingStore.getState().setPaymentMethod("online");
    expect(getStepIssues(useBookingStore.getState()).join(" ")).toContain(
      "Online card authorization is available only when the complete trip is within the next 6 days",
    );
  });

  it("migrates the compact form while preserving trip options and discarding removed controls", async () => {
    const migrate = useBookingStore.persist.getOptions().migrate;
    expect(migrate).toBeTypeOf("function");

    const migrated = await migrate?.(
      {
        step: 4,
        notes: "Meet by the side entrance.",
        fixedPrice: false,
        legalAccepted: true,
        passengerCount: 3,
        luggage: 2,
      },
      20,
    );
    const state = migrated as {
      step: number;
      notes: string;
      passengerCount: number;
      luggage: number;
    };

    expect(state.step).toBe(1);
    expect(state.notes).toBe("");
    expect((state as typeof state & { fixedPrice: boolean }).fixedPrice).toBe(true);
    expect((state as typeof state & { legalAccepted: boolean }).legalAccepted).toBe(false);
    expect(state.passengerCount).toBe(3);
    expect(state.luggage).toBe(2);
    expect((state as typeof state & { isReturn: boolean }).isReturn).toBe(false);
  });

  it("resets a saved legacy contact-details step back to step one", async () => {
    const migrate = useBookingStore.persist.getOptions().migrate;
    expect(migrate).toBeTypeOf("function");

    const migrated = await migrate?.({ step: 2 }, 20);
    const state = migrated as { step: number };

    expect(state.step).toBe(1);
  });
});
