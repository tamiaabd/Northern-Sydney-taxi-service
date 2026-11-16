// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminNewSmsButton } from "./admin-new-sms-dialog";

type JobListener = (snapshot: { exists: () => boolean; data: () => unknown }) => void;

const firebase = vi.hoisted(() => ({
  create: vi.fn(),
  callableName: "",
  jobPath: [] as string[],
  listener: null as null | ((snapshot: { exists: () => boolean; data: () => unknown }) => void),
  watchFailed: null as null | (() => void),
  unsubscribe: vi.fn(),
}));

vi.mock("firebase/functions", () => ({
  httpsCallable: (_functions: unknown, name: string) => {
    firebase.callableName = name;
    return firebase.create;
  },
}));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => path,
  onSnapshot: (path: string[], next: JobListener, fail: () => void) => {
    firebase.jobPath = path;
    firebase.listener = next;
    firebase.watchFailed = fail;
    return firebase.unsubscribe;
  },
}));
vi.mock("@/lib/firebase", () => ({ getClientFunctions: () => ({}), getClientDb: () => ({}) }));

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const phoneField = () => screen.getByLabelText("Customer mobile number");
const messageField = () => screen.getByLabelText("Message");
const sendButton = () => screen.getByRole("button", { name: "Send SMS" });

function openPopup() {
  render(<AdminNewSmsButton />);
  fireEvent.click(screen.getByRole("button", { name: "New SMS" }));
}

function fill(phone: string, message: string) {
  fireEvent.change(phoneField(), { target: { value: phone } });
  fireEvent.change(messageField(), { target: { value: message } });
}

async function send(phone = "0412 345 678", message = "  Your driver is outside.  ") {
  openPopup();
  fill(phone, message);
  fireEvent.click(sendButton());
  await screen.findByRole("status");
  // The status listener attaches just after the status text first appears.
  await waitFor(() => expect(firebase.listener).not.toBeNull());
}

function jobUpdate(data: unknown) {
  act(() => firebase.listener?.({ exists: () => true, data: () => data }));
}

describe("new SMS popup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    firebase.listener = null;
    firebase.create.mockResolvedValue({ data: { jobId: "job-1", status: "pending" } });
  });
  afterEach(cleanup);

  it("stays closed until the + button is clicked, and sends nothing by opening", () => {
    render(<AdminNewSmsButton />);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "New SMS" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(phoneField()).toBeTruthy();
    expect(messageField()).toBeTruthy();
    expect(firebase.create).not.toHaveBeenCalled();
  });

  it("sends the typed message to the typed number", async () => {
    await send();
    expect(firebase.callableName).toBe("createManualSmsJob");
    expect(firebase.create).toHaveBeenCalledTimes(1);
    expect(firebase.create).toHaveBeenCalledWith({
      phone: "+61412345678",
      message: "Your driver is outside.",
    });
    expect(firebase.jobPath).toEqual(["smsJobs", "job-1"]);
  });

  it.each([
    ["an empty number", "", "Hello"],
    ["a short number", "0412 345", "Hello"],
    ["letters", "call me", "Hello"],
  ])("refuses %s", async (_case, phone, message) => {
    openPopup();
    fill(phone, message);
    fireEvent.click(sendButton());
    expect((await screen.findByRole("alert")).textContent).toMatch(/valid mobile number/);
    expect(firebase.create).not.toHaveBeenCalled();
  });

  it("refuses a blank message", async () => {
    openPopup();
    fill("0412345678", "   ");
    fireEvent.click(sendButton());
    expect((await screen.findByRole("alert")).textContent).toMatch(/Type a message/);
    expect(firebase.create).not.toHaveBeenCalled();
  });

  it("allows 640 characters and blocks 641", () => {
    openPopup();
    fill("0412345678", "a".repeat(640));
    expect(screen.getByText("640/640")).toBeTruthy();
    expect(sendButton().hasAttribute("disabled")).toBe(false);
    fill("0412345678", "a".repeat(641));
    expect(sendButton().hasAttribute("disabled")).toBe(true);
  });

  it("cannot send twice while the first send is running", async () => {
    let finish: (value: unknown) => void = () => undefined;
    firebase.create.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    openPopup();
    fill("0412345678", "Hello");
    const form = sendButton().closest("form") as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(firebase.create).toHaveBeenCalledTimes(1);
    await act(async () => finish({ data: { jobId: "job-1", status: "pending" } }));
  });

  it("shows a server refusal and keeps what was typed", async () => {
    firebase.create.mockRejectedValueOnce(new Error("Manual SMS limit reached. Try again next hour."));
    openPopup();
    fill("0412345678", "Hello");
    fireEvent.click(sendButton());
    expect((await screen.findByRole("alert")).textContent).toContain("limit reached");
    expect((phoneField() as HTMLInputElement).value).toBe("0412345678");
    expect((messageField() as HTMLTextAreaElement).value).toBe("Hello");

    fireEvent.click(sendButton());
    await screen.findByRole("status");
    expect(firebase.create).toHaveBeenCalledTimes(2);
  });

  it("follows the SMS from waiting to sent", async () => {
    await send();
    expect(screen.getByRole("status").textContent).toMatch(/Waiting for your connected phone/);
    jobUpdate({ status: "sending" });
    expect(screen.getByRole("status").textContent).toMatch(/is sending/);
    jobUpdate({ status: "sent", lastError: null });
    expect(screen.getByRole("status").textContent).toMatch(/phone sent this SMS/);
    expect(screen.getByText("sent")).toBeTruthy();
  });

  it("shows why an SMS failed and where to retry it", async () => {
    await send();
    jobUpdate({ status: "failed", lastError: "No signal" });
    expect(screen.getByRole("status").textContent).toMatch(/Retry in SMS history/);
    expect(screen.getByText("No signal")).toBeTruthy();
  });

  it("never claims a result it cannot see", async () => {
    await send();
    act(() => firebase.watchFailed?.());
    expect(screen.getByRole("status").textContent).toMatch(/Check SMS history/);
  });

  it("clears the form for the next SMS and stops watching the last one", async () => {
    await send();
    fireEvent.click(screen.getByRole("button", { name: "Send another" }));
    expect(firebase.unsubscribe).toHaveBeenCalledTimes(1);
    expect((phoneField() as HTMLInputElement).value).toBe("");
    expect((messageField() as HTMLTextAreaElement).value).toBe("");
  });

  it("starts empty when reopened after closing", async () => {
    await send();
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(firebase.unsubscribe).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "New SMS" }));
    expect((phoneField() as HTMLInputElement).value).toBe("");
  });

  it("keeps a half-typed message when clicking beside the popup", async () => {
    openPopup();
    fill("0412345678", "Half typed");
    // Radix only starts listening for outside clicks on the tick after opening.
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    fireEvent.pointerDown(document.body);
    fireEvent.click(document.body);
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect((messageField() as HTMLTextAreaElement).value).toBe("Half typed");
  });
});
