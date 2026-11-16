// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RideTracking, useTrackingBookingId } from "./ride-tracking";
import { countdown, trackingBookingId, type PublicRideTracking } from "../lib/ride-tracking";

const stream = vi.hoisted(() => ({ subscribe: vi.fn(), stop: vi.fn(), receive: null as null | ((ride: PublicRideTracking) => void), fail: null as null | ((message: string) => void) }));
vi.mock("../lib/ride-tracking", async (original) => ({
  ...await original<typeof import("../lib/ride-tracking")>(),
  subscribeToRideTracking: stream.subscribe,
}));
const ride: PublicRideTracking = { bookingId: "ride-1", displayId: "AT-42", status: "accepted", estimatedArrivalAtMs: null, cached: false };

describe("arrival tracking", () => {
  beforeEach(() => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-10-25T10:00:00Z"));
    stream.subscribe.mockImplementation((_id, receive, fail) => { stream.receive = receive; stream.fail = fail; return stream.stop; });
    window.history.replaceState(null, "", "/booking-thanks");
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

  it("loads, waits for dispatch, and follows a server-anchored countdown across remounts", () => {
    const view = render(<RideTracking bookingId="ride-1" />);
    expect(screen.getByRole("status").textContent).toMatch(/Loading/);
    act(() => stream.receive!(ride));
    expect(screen.getByText("Waiting for an arrival estimate.")).toBeTruthy();
    const estimatedArrivalAtMs = Date.now() + 12 * 60_000;
    act(() => stream.receive!({ ...ride, estimatedArrivalAtMs }));
    expect(screen.getByLabelText("Arrival countdown").textContent).toBe("12:00");
    act(() => vi.advanceTimersByTime(61_000));
    expect(screen.getByLabelText("Arrival countdown").textContent).toBe("10:59");
    view.unmount();
    render(<RideTracking bookingId="ride-1" />);
    act(() => stream.receive!({ ...ride, estimatedArrivalAtMs }));
    expect(screen.getByLabelText("Arrival countdown").textContent).toBe("10:59");
    act(() => stream.receive!({ ...ride, estimatedArrivalAtMs: Date.now() + 3 * 60_000 }));
    expect(screen.getByLabelText("Arrival countdown").textContent).toBe("3:00");
  });

  it("does not claim the driver has arrived when an estimate expires", () => {
    render(<RideTracking bookingId="ride-1" />);
    act(() => stream.receive!({ ...ride, estimatedArrivalAtMs: Date.now() - 1000 }));
    expect(screen.getByText(/estimated arrival time has been reached/)).toBeTruthy();
    expect(screen.queryByLabelText("Arrival countdown")).toBeNull();
    expect(countdown(Date.now() - 10_000, Date.now())).toEqual({ minutes: 0, text: "0:00" });
  });

  it.each(["completed", "cancelled", "rejected"] as const)("replaces the countdown with %s status", (status) => {
    render(<RideTracking bookingId="ride-1" />);
    act(() => stream.receive!({ ...ride, status, estimatedArrivalAtMs: Date.now() + 60_000 }));
    expect(screen.getByRole("status").textContent?.toLowerCase()).toContain(status);
    expect(screen.queryByLabelText("Arrival countdown")).toBeNull();
  });

  it("shows stream failures, retries, and cleans up subscriptions", () => {
    const view = render(<RideTracking bookingId="ride-1" />);
    act(() => stream.fail!("No booking was found for this tracking link."));
    expect(screen.getByRole("alert").textContent).toMatch(/No booking/);
    fireEvent.click(screen.getByRole("button", { name: "Retry tracking" }));
    expect(stream.subscribe).toHaveBeenCalledTimes(2);
    view.rerender(<RideTracking bookingId="another-ride" />);
    expect(screen.getByRole("status").textContent).toMatch(/Loading/);
    view.unmount();
    expect(stream.stop).toHaveBeenCalledTimes(3);
  });

  it("keeps malformed links explicit and observes hash changes", () => {
    expect(trackingBookingId("#other=value")).toBeNull();
    expect(trackingBookingId("#booking=../private")).toBe("");
    function LinkedRide() { const id = useTrackingBookingId(); return <span>{id === null ? "no-link" : id || "invalid-link"}</span>; }
    render(<LinkedRide />);
    act(() => { window.history.replaceState(null, "", "#booking=ride-1"); window.dispatchEvent(new HashChangeEvent("hashchange")); });
    expect(screen.getByText("ride-1")).toBeTruthy();
    act(() => { window.history.replaceState(null, "", "#main-content"); window.dispatchEvent(new HashChangeEvent("hashchange")); });
    expect(screen.getByText("ride-1")).toBeTruthy();
    act(() => { window.history.replaceState(null, "", "#booking="); window.dispatchEvent(new HashChangeEvent("hashchange")); });
    expect(screen.getByText("invalid-link")).toBeTruthy();
  });
});
