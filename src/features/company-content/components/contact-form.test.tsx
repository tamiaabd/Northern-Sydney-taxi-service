// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CURRENT_WEBSITE_ID } from "@/features/websites/current-website";

const mocks = vi.hoisted(() => ({ initialize: vi.fn(), submit: vi.fn(), callable: vi.fn(), conversion: vi.fn() }));
vi.mock("@/lib/firebase", () => ({
  isFirebaseConfigured: true,
  initializeClientAppCheck: mocks.initialize,
  getClientFunctions: () => ({}),
}));
vi.mock("firebase/functions", () => ({ httpsCallable: mocks.callable }));
vi.mock("@/lib/google-ads", () => ({ trackContactFormConversion: mocks.conversion }));
import { ContactForm } from "./contact-form";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.callable.mockReturnValue(mocks.submit);
});
afterEach(cleanup);

function fill() {
  render(<ContactForm />);
  fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Test customer" } });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "customer@example.com" } });
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: "A test enquiry" } });
  return screen.getByRole("button", { name: "Send message" }).closest("form")!;
}

describe("contact form delivery", () => {
  it("initializes App Check before the callable and only confirms an acknowledged write", async () => {
    let resolve!: (value: unknown) => void;
    mocks.submit.mockReturnValue(new Promise((done) => { resolve = done; }));
    const form = fill();
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(mocks.initialize.mock.invocationCallOrder[0]).toBeLessThan(mocks.callable.mock.invocationCallOrder[0]);
    expect(mocks.submit).toHaveBeenCalledTimes(1);
    expect(mocks.submit).toHaveBeenCalledWith(expect.objectContaining({ websiteId: CURRENT_WEBSITE_ID, body: "A test enquiry" }));
    expect(screen.queryByRole("status")).toBeNull();
    expect(mocks.conversion).not.toHaveBeenCalled();
    await act(async () => resolve({ data: { messageId: "test-only" } }));
    expect(screen.getByRole("status").textContent).toContain("we have your message");
    expect(mocks.conversion).toHaveBeenCalledTimes(1);
  });

  it.each(["functions/unauthenticated", "functions/resource-exhausted", "functions/unavailable"])("keeps text and allows retry after %s", async (code) => {
    mocks.submit.mockRejectedValueOnce({ code }).mockResolvedValueOnce({ data: { messageId: "test-only" } });
    const form = fill();
    fireEvent.submit(form);
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(mocks.conversion).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Message") as HTMLTextAreaElement).value).toBe("A test enquiry");
    fireEvent.submit(form);
    await waitFor(() => expect(screen.getByRole("status")).toBeTruthy());
    expect(mocks.submit).toHaveBeenCalledTimes(2);
    expect(mocks.conversion).toHaveBeenCalledTimes(1);
  });

  it("handles App Check initialization errors without crashing or sending", async () => {
    mocks.initialize.mockImplementation(() => { throw { code: "appCheck/invalid-configuration" }; });
    fireEvent.submit(fill());
    expect(mocks.submit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("could not verify");
    expect((screen.getByLabelText("Message") as HTMLTextAreaElement).value).toBe("A test enquiry");
  });
});
