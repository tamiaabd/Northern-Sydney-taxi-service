// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import { getStepIssues, useBookingStore } from "./booking-store";

describe("three-step booking workflow", () => {
  beforeEach(() => {
    localStorage.clear();
    useBookingStore.getState().resetBooking();
  });

  it("clamps navigation to the payment and review step", () => {
    useBookingStore.getState().setStep(4);
    expect(useBookingStore.getState().step).toBe(3);

    useBookingStore.getState().nextStep();
    expect(useBookingStore.getState().step).toBe(3);
  });

  it("requires legal acceptance in booking details", () => {
    expect(getStepIssues(useBookingStore.getState(), 1)).toContain(
      "Accept the collection statement, privacy notice, fare policy, and terms.",
    );

    useBookingStore.getState().setLegalAccepted(true);
    expect(getStepIssues(useBookingStore.getState(), 1)).not.toContain(
      "Accept the collection statement, privacy notice, fare policy, and terms.",
    );
  });

  it("migrates a saved fourth step to step three without dropping entered data", async () => {
    const migrate = useBookingStore.persist.getOptions().migrate;
    expect(migrate).toBeTypeOf("function");

    const migrated = await migrate?.(
      {
        step: 4,
        notes: "Meet by the side entrance.",
        passengerCount: 3,
        luggage: 2,
      },
      19,
    );
    const state = migrated as {
      step: number;
      notes: string;
      passengerCount: number;
      luggage: number;
    };

    expect(state.step).toBe(3);
    expect(state.notes).toBe("Meet by the side entrance.");
    expect(state.passengerCount).toBe(3);
    expect(state.luggage).toBe(2);
  });
});
