// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingSubmissionProvider } from "./booking-submission-provider";
import { useBookingStore } from "../store/booking-store";
import { useBookingSubmissionStore } from "../store/booking-submission-store";
import type { BookingRequestPayload } from "../types/booking";

const resume = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("../lib/background-submission", () => ({ resumeBookingSubmission: resume }));

describe("application submission recovery", () => {
  beforeEach(async () => {
    resume.mockClear();
    useBookingSubmissionStore.getState().clear();
    await useBookingStore.persist.rehydrate();
    await useBookingSubmissionStore.persist.rehydrate();
  });
  afterEach(cleanup);

  it("resumes a sending request on mount, including after refresh", () => {
    act(() => useBookingSubmissionStore.getState().begin({ checkoutAttemptId: "resume-attempt" } as BookingRequestPayload));
    render(<BookingSubmissionProvider />);
    expect(resume).toHaveBeenCalledOnce();
  });

  it("waits for an explicit retry after a failed request", () => {
    act(() => {
      useBookingSubmissionStore.getState().begin({ checkoutAttemptId: "retry-attempt" } as BookingRequestPayload);
      useBookingSubmissionStore.setState({ pending: { ...useBookingSubmissionStore.getState().pending!, status: "failed", error: "Network interrupted" } });
    });
    render(<BookingSubmissionProvider />);
    expect(resume).not.toHaveBeenCalled();
    act(() => useBookingSubmissionStore.getState().retry());
    expect(resume).toHaveBeenCalledOnce();
  });
});
