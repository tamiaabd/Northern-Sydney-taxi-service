// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getEmailNotice,
  getNotificationNotice,
  getSmsNotice,
  hasValidCustomerEmail,
  useNotificationChoice,
  type NotificationRequest,
} from "./admin-notification-choice";

// jsdom has no layout engine; Radix checkboxes only use this to measure themselves.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const reachable = { phoneE164: "+61412345678", email: "jane@example.test" };

function Harness({ contact }: { contact: NotificationRequest["contact"] }) {
  const { askNotificationChoice, notificationChoiceDialog } = useNotificationChoice();
  const [choice, setChoice] = useState("none");

  return (
    <>
      {notificationChoiceDialog}
      <button
        type="button"
        onClick={() =>
          void askNotificationChoice({ title: "Accept this booking?", contact }).then((result) =>
            setChoice(JSON.stringify(result)),
          )
        }
      >
        Act
      </button>
      <output>{choice}</output>
    </>
  );
}

const outcome = () => screen.getByRole("status", { hidden: true }).textContent;
const box = (name: string) => screen.getByRole("checkbox", { name });
const confirm = () => fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

async function open(contact: NotificationRequest["contact"] = reachable) {
  render(<Harness contact={contact} />);
  fireEvent.click(screen.getByRole("button", { name: "Act" }));
  await screen.findByRole("dialog");
}

describe("notification choice popup", () => {
  afterEach(cleanup);

  it("shows the action and both destinations with nothing ticked", async () => {
    await open();
    expect(screen.getByText("Accept this booking?")).toBeTruthy();
    expect(screen.getByText("+61412345678")).toBeTruthy();
    expect(screen.getByText("jane@example.test")).toBeTruthy();
    expect(box("SMS").getAttribute("data-state")).toBe("unchecked");
    expect(box("Email").getAttribute("data-state")).toBe("unchecked");
  });

  it("sends nothing when confirmed with both boxes unticked", async () => {
    await open();
    confirm();
    await waitFor(() => expect(outcome()).toBe('{"sendSms":false,"sendEmail":false}'));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    [["SMS"], '{"sendSms":true,"sendEmail":false}'],
    [["Email"], '{"sendSms":false,"sendEmail":true}'],
    [["SMS", "Email"], '{"sendSms":true,"sendEmail":true}'],
  ])("returns exactly what was ticked: %j", async (ticked, expected) => {
    await open();
    ticked.forEach((name) => fireEvent.click(box(name)));
    confirm();
    await waitFor(() => expect(outcome()).toBe(expected));
  });

  it("starts unticked again the next time it opens", async () => {
    await open();
    fireEvent.click(box("SMS"));
    confirm();
    await waitFor(() => expect(outcome()).toContain('"sendSms":true'));
    fireEvent.click(screen.getByRole("button", { name: "Act" }));
    await screen.findByRole("dialog");
    expect(box("SMS").getAttribute("data-state")).toBe("unchecked");
  });

  it.each(["Cancel button", "Escape key"])("resolves null so nothing happens: %s", async (method) => {
    await open();
    fireEvent.click(box("SMS"));
    if (method === "Escape key") {
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    } else {
      fireEvent.click(screen.getAllByRole("button", { name: "Cancel" })[0]);
    }
    await waitFor(() => expect(outcome()).toBe("null"));
  });

  it("only offers the channel the booking can use", async () => {
    await open({ phoneE164: "", phone: "", email: "jane@example.test" });
    expect(box("SMS").hasAttribute("disabled")).toBe(true);
    expect(box("Email").hasAttribute("disabled")).toBe(false);
    expect(screen.getByText("No valid phone number")).toBeTruthy();
    cleanup();
    await open({ phoneE164: "+61412345678", email: "" });
    expect(box("Email").hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("No valid email address")).toBeTruthy();
  });

  it.each([
    [{}],
    [{ phone: "", email: "" }],
    [{ phone: "12", countryCode: "+61", email: "not-an-email" }],
  ])("asks nothing when the customer can't be reached: %j", async (contact) => {
    render(<Harness contact={contact} />);
    fireEvent.click(screen.getByRole("button", { name: "Act" }));
    await waitFor(() => expect(outcome()).toBe('{"sendSms":false,"sendEmail":false}'));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("notification notices", () => {
  it("reports what actually happened", () => {
    expect(getEmailNotice("sent")).toBe("Customer email sent.");
    expect(getEmailNotice("failed")).toContain("failed");
    expect(getEmailNotice("no_email")).toBe("No customer email on file.");
    expect(getEmailNotice("not_requested")).toBe("");
    expect(getSmsNotice("queued")).toBe("Customer SMS queued.");
    expect(getSmsNotice("already_exists")).toContain("already");
    expect(getSmsNotice("skipped_invalid_phone")).toContain("invalid");
    expect(getSmsNotice("not_requested")).toBe("");
  });

  it("combines both channels", () => {
    expect(getNotificationNotice("queued", "sent")).toBe("Customer SMS queued. Customer email sent.");
    expect(getNotificationNotice("queued", "not_requested")).toBe("Customer SMS queued.");
    expect(getNotificationNotice("not_requested", "sent")).toBe("Customer email sent.");
  });

  it("says so when nothing was sent", () => {
    expect(getNotificationNotice("not_requested", "not_requested")).toBe("No message was sent.");
    expect(getNotificationNotice(undefined, undefined)).toBe("No message was sent.");
  });

  it("matches the server's address check", () => {
    expect(hasValidCustomerEmail(" jane@example.test ")).toBe(true);
    expect(hasValidCustomerEmail("jane@example")).toBe(false);
    expect(hasValidCustomerEmail(undefined)).toBe(false);
  });
});
