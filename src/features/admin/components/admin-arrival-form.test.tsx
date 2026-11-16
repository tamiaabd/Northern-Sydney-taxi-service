// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminArrivalForm } from "./admin-arrival-form";
import type { BookingRecord } from "@/features/booking/types/booking";
const service = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock("firebase/functions", () => ({ httpsCallable: () => service.update }));
vi.mock("@/lib/firebase", () => ({ getClientFunctions: () => ({}) }));
const booking = { id: "ride-1", websiteId: "airport_taxi", status: "pending", contact: { email: "" } } as BookingRecord;
const reachable = { ...booking, contact: { phoneE164: "+61412345678", email: "jane@example.test" } } as BookingRecord;
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
function submit(value = "12") {
  fireEvent.change(screen.getByLabelText("Driver arrival (minutes)"), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Send arrival update" }));
}
describe("dispatch arrival estimates", () => {
  beforeEach(() => { vi.clearAllMocks(); service.update.mockResolvedValue({ data: { emailStatus: "sent", smsStatus: "queued" } }); });
  afterEach(cleanup);
  it.each(["airport_taxi", "silver_cab", "northern_silver_taxi"] as const)("supports %s without changing the booking status", async (websiteId) => {
    render(<AdminArrivalForm booking={{ ...booking, websiteId }} />); submit();
    await screen.findByRole("status");
    expect(service.update.mock.calls[0][0]).toMatchObject({ bookingId: "ride-1", etaMinutes: 12 });
    expect(service.update.mock.calls[0][0]).not.toHaveProperty("status");
    const previous = service.update.mock.calls[0][0].requestId;
    fireEvent.click(screen.getByRole("button", { name: "Send arrival update" }));
    await waitFor(() => expect(service.update).toHaveBeenCalledTimes(2));
    expect(service.update.mock.calls[1][0].requestId).not.toBe(previous);
  });
  it.each(["0", "1.5", "1441"])("rejects invalid minutes %s", (value) => {
    render(<AdminArrivalForm booking={booking} />); submit(value);
    expect(screen.getByRole("alert").textContent).toMatch(/whole number/);
    expect(service.update).not.toHaveBeenCalled();
  });
  it("retries pending email delivery with the original request and minutes", async () => {
    service.update.mockResolvedValueOnce({ data: { emailStatus: "pending", smsStatus: "queued" } });
    render(<AdminArrivalForm booking={booking} />); submit();
    fireEvent.click(await screen.findByRole("button", { name: "Retry notifications" }));
    await waitFor(() => expect(service.update).toHaveBeenCalledTimes(2));
    expect(service.update.mock.calls[1][0]).toEqual(service.update.mock.calls[0][0]);
  });
  it("keeps the request ID after an uncertain network response", async () => {
    service.update.mockRejectedValueOnce(new Error("Network interrupted"));
    render(<AdminArrivalForm booking={booking} />); submit();
    fireEvent.click(await screen.findByRole("button", { name: "Retry arrival update" }));
    await waitFor(() => expect(service.update).toHaveBeenCalledTimes(2));
    expect(service.update.mock.calls[1][0]).toEqual(service.update.mock.calls[0][0]);
  });
  it("restores the pending notification retry after an admin page reload", async () => {
    render(<AdminArrivalForm booking={{ ...booking, etaMinutes: 8, etaUpdateRequestId: "saved-request", etaEmailStatus: "pending" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Retry notifications" }));
    await waitFor(() => expect(service.update).toHaveBeenCalledWith({ bookingId: "ride-1", etaMinutes: 8, requestId: "saved-request", sendSms: false, sendEmail: true }));
  });
  it("skips the popup when there is no address to email", async () => {
    render(<AdminArrivalForm booking={booking} />); submit();
    await waitFor(() => expect(service.update).toHaveBeenCalledOnce());
    expect(service.update.mock.calls[0][0]).toMatchObject({ sendSms: false, sendEmail: false });
  });
  it.each([[[], false, false], [["SMS"], true, false], [["Email"], false, true], [["SMS", "Email"], true, true]] as const)("passes the admin's choice: %j", async (ticked, sendSms, sendEmail) => {
    render(<AdminArrivalForm booking={reachable} />); submit();
    await screen.findByRole("dialog");
    ticked.forEach((name) => fireEvent.click(screen.getByRole("checkbox", { name })));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(service.update).toHaveBeenCalledOnce());
    expect(service.update.mock.calls[0][0]).toMatchObject({ sendSms, sendEmail });
  });
  it("says so when nothing was sent", async () => {
    service.update.mockResolvedValueOnce({ data: { emailStatus: "not_requested", smsStatus: "not_requested" } });
    render(<AdminArrivalForm booking={reachable} />); submit();
    fireEvent.click(await screen.findByRole("button", { name: "Confirm" }));
    expect((await screen.findByRole("status")).textContent).toContain("no message was sent");
  });
  it("sends nothing when the popup is cancelled", async () => {
    render(<AdminArrivalForm booking={reachable} />); submit();
    fireEvent.click((await screen.findAllByRole("button", { name: "Cancel" }))[0]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(service.update).not.toHaveBeenCalled();
  });
  it("keeps the first answer when retrying an uncertain request", async () => {
    service.update.mockRejectedValueOnce(new Error("Network interrupted"));
    render(<AdminArrivalForm booking={reachable} />); submit();
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("checkbox", { name: "Email" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry arrival update" }));
    await waitFor(() => expect(service.update).toHaveBeenCalledTimes(2));
    expect(service.update.mock.calls[1][0]).toEqual(service.update.mock.calls[0][0]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("keeps closed and unclassified bookings read-only", () => {
    const view = render(<AdminArrivalForm booking={{ ...booking, status: "completed", etaMinutes: 8 }} />);
    expect(screen.getByText(/read-only/)).toBeTruthy(); expect(screen.queryByRole("button")).toBeNull();
    view.rerender(<AdminArrivalForm booking={{ ...booking, websiteId: undefined }} />);
    expect(screen.getByText(/specified website/)).toBeTruthy(); expect(screen.queryByRole("button")).toBeNull();
  });
});
