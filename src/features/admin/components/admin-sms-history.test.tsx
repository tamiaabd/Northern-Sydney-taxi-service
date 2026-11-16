// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminMessages } from "./admin-messages";
import { AdminSmsHistory } from "./admin-sms-history";

interface Listener {
  target: { name: string; constraints: unknown[] };
  next: (snapshot: unknown) => void;
  fail: (error: Error) => void;
}

const firebase = vi.hoisted(() => ({
  retry: vi.fn(),
  callableName: "",
  listeners: [] as unknown[],
  unsubscribe: vi.fn(),
}));

vi.mock("firebase/functions", () => ({
  httpsCallable: (_functions: unknown, name: string) => {
    firebase.callableName = name;
    return firebase.retry;
  },
}));
vi.mock("firebase/firestore", () => ({
  collection: (_db: unknown, name: string) => ({ name }),
  doc: (_db: unknown, ...path: string[]) => ({ name: path.join("/") }),
  where: (...args: unknown[]) => ({ where: args }),
  orderBy: (...args: unknown[]) => ({ orderBy: args }),
  limit: (size: number) => ({ limit: size }),
  query: (source: { name: string }, ...constraints: unknown[]) => ({ name: source.name, constraints }),
  getCountFromServer: async () => ({ data: () => ({ count: 0 }) }),
  onSnapshot: (target: unknown, next: unknown, fail: unknown) => {
    firebase.listeners.push({ target, next, fail });
    return firebase.unsubscribe;
  },
}));
vi.mock("@/lib/firebase", () => ({
  getClientFunctions: () => ({}),
  getClientDb: () => ({}),
  isFirebaseConfigured: true,
}));

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

const job = (id: string, fields: Record<string, unknown> = {}) => ({
  id,
  data: () => ({ phone: "+61412345678", message: `Message ${id}`, status: "pending", type: "manual", ...fields }),
});

function listenerFor(name: string) {
  return (firebase.listeners as Listener[]).find((listener) => listener.target.name === name)!;
}

function showJobs(...docs: unknown[]) {
  act(() => listenerFor("smsJobs").next({ docs }));
}

describe("SMS history", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    firebase.listeners.length = 0;
    firebase.retry.mockResolvedValue({ data: { status: "pending" } });
  });
  afterEach(cleanup);

  it("reads the newest SMS first, with no status filter", () => {
    render(<AdminSmsHistory />);
    expect(listenerFor("smsJobs").target.constraints).toEqual([
      { orderBy: ["createdAt", "desc"] },
      { limit: 80 },
    ]);
  });

  it("shows a message waiting in the queue, and every other status", () => {
    render(<AdminSmsHistory />);
    showJobs(
      job("queued"),
      job("in-progress", { status: "sending" }),
      job("done", { status: "sent" }),
      job("broken", { status: "failed" }),
    );
    expect(screen.getByText("Message queued")).toBeTruthy();
    expect(screen.getByText("Message in-progress")).toBeTruthy();
    expect(screen.getByText("Message done")).toBeTruthy();
    expect(screen.getByText("Message broken")).toBeTruthy();
    ["pending", "sending", "sent", "failed"].forEach((status) => {
      expect(screen.getByText(status)).toBeTruthy();
    });
    expect(screen.getAllByText("+61412345678")).toHaveLength(4);
  });

  it("explains a pending SMS only on pending rows", () => {
    render(<AdminSmsHistory />);
    showJobs(job("queued"), job("done", { status: "sent" }));
    expect(screen.getAllByText(/Waiting for your connected phone/)).toHaveLength(1);
  });

  it("updates a row when the phone reports back", () => {
    render(<AdminSmsHistory />);
    showJobs(job("queued"));
    showJobs(job("queued", { status: "sent" }));
    expect(screen.getByText("sent")).toBeTruthy();
    expect(screen.queryByText("pending")).toBeNull();
  });

  it("says where each SMS came from", () => {
    render(<AdminSmsHistory />);
    showJobs(
      job("typed"),
      job("taxi", { purpose: "taxi_update", bookingDisplayId: "26103001" }),
      job("status", { type: "booking_status", bookingStatus: "accepted", bookingDisplayId: "26103002" }),
    );
    expect(screen.getByText(/^Manual message/)).toBeTruthy();
    expect(screen.getByText(/^Taxi update 26103001/)).toBeTruthy();
    expect(screen.getByText(/^Booking 26103002 · Accepted/)).toBeTruthy();
  });

  it("offers Retry on anything not sent, and shows why it failed", async () => {
    render(<AdminSmsHistory />);
    showJobs(job("broken", { status: "failed", lastError: "No signal" }), job("done", { status: "sent" }));
    expect(screen.getByText("No signal")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Retry" })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("SMS moved back to the queue.")).toBeTruthy();
    expect(firebase.callableName).toBe("retrySmsJob");
    expect(firebase.retry).toHaveBeenCalledWith({ jobId: "broken" });
  });

  it("reports a refused retry", async () => {
    firebase.retry.mockRejectedValueOnce(new Error("Sent messages cannot be retried."));
    render(<AdminSmsHistory />);
    showJobs(job("broken", { status: "failed" }));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Sent messages cannot be retried.")).toBeTruthy();
  });

  it("tells loading, empty and failed apart", () => {
    render(<AdminSmsHistory />);
    expect(screen.getByText("Loading SMS...")).toBeTruthy();
    showJobs();
    expect(screen.getByText("No SMS jobs yet.")).toBeTruthy();
    act(() => listenerFor("smsJobs").fail(new Error("Missing permissions")));
    expect(screen.getByText("Missing permissions")).toBeTruthy();
  });

  it("stops listening when the page closes", () => {
    const { unmount } = render(<AdminSmsHistory />);
    unmount();
    expect(firebase.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("shows the action it is given", () => {
    render(<AdminSmsHistory action={<button type="button">Extra</button>} />);
    expect(screen.getByRole("button", { name: "Extra" })).toBeTruthy();
  });
});

describe("Messages page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    firebase.listeners.length = 0;
  });
  afterEach(cleanup);

  it("lists sent and queued SMS beside the enquiries, with one New SMS button", async () => {
    render(<AdminMessages />);
    await waitFor(() => expect(listenerFor("messages")).toBeTruthy());
    act(() => listenerFor("messages").next({ docs: [] }));
    showJobs(job("queued"));
    expect(screen.getByRole("heading", { name: "SMS history" })).toBeTruthy();
    expect(screen.getByText("No enquiries yet.")).toBeTruthy();
    expect(screen.getByText("Message queued")).toBeTruthy();
    expect(screen.getByText("pending")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "New SMS" })).toHaveLength(1);
  });
});
