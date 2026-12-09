// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingConsentNotice, BookingDetailsStep } from "./steps";
import { deriveAirportDirection } from "../lib/airport-fare";
import { getStepIssues, useBookingStore } from "../store/booking-store";

vi.mock("@/features/analytics/client", () => ({
  trackTaxiFormStarted: vi.fn(),
}));

describe("future booking date and time", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-18T02:30:15.000Z"));
    act(() => useBookingStore.getState().resetBooking());
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("prefills an empty future booking five minutes ahead and preserves an existing selection", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Book for Later" }));

    const scheduledAt = screen.getByLabelText("Pickup Date & Time (Sydney time)");
    expect((scheduledAt as HTMLInputElement).value).toBe("2026-08-18T12:35");

    fireEvent.click(screen.getByRole("button", { name: "Book for Now" }));
    fireEvent.click(screen.getByRole("button", { name: "Book for Later" }));

    expect((scheduledAt as HTMLInputElement).value).toBe("2026-08-18T12:35");
  });

  it("opens the native date and time picker from the pencil button", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Book for Later" }));

    const scheduledAt = screen.getByLabelText("Pickup Date & Time (Sydney time)");
    const showPicker = vi.fn();
    Object.defineProperty(scheduledAt, "showPicker", { value: showPicker });

    fireEvent.click(screen.getByRole("button", { name: "Edit pickup date and time" }));

    expect(showPicker).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(scheduledAt);
  });

  it.each(["unavailable", "throws"])("keeps the date input editable when the native picker %s", (behavior) => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Book for Later" }));
    const scheduledAt = screen.getByLabelText("Pickup Date & Time (Sydney time)");
    Object.defineProperty(scheduledAt, "showPicker", {
      value: behavior === "unavailable" ? undefined : () => { throw new DOMException("Picker unavailable", "NotAllowedError"); },
    });

    fireEvent.click(screen.getByRole("button", { name: "Edit pickup date and time" }));

    expect(document.activeElement).toBe(scheduledAt);
    fireEvent.change(scheduledAt, { target: { value: "2026-08-19T10:30" } });
    expect(useBookingStore.getState().scheduledAt).toBe("2026-08-19T10:30");
  });

  it("uses the reassurance for an empty time and keeps the past-time error", () => {
    act(() => useBookingStore.getState().setBookingType("later"));
    act(() => useBookingStore.getState().setScheduledAt(""));
    expect(getStepIssues(useBookingStore.getState())).toContain(
      "You can change your pickup time at any time.",
    );

    act(() => useBookingStore.getState().setScheduledAt("2026-08-18T12:29"));
    expect(getStepIssues(useBookingStore.getState())).toContain(
      "Pickup time can't be in the past.",
    );
  });

  it("defaults to one way and reveals return time and optional route controls", () => {
    act(() => {
      const state = useBookingStore.getState();
      state.setPickup({ id: "pickup", label: "City", address: "Sydney CBD", lat: -33.86, lng: 151.2 });
      state.setDestination({ id: "drop", label: "Airport", address: "Sydney Airport", lat: -33.94, lng: 151.18 });
    });
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    expect((screen.getByRole("radio", { name: "One way" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByLabelText("Return Date & Time (Sydney time)")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Return" }));
    expect(screen.getByLabelText("Return Date & Time (Sydney time)")).toBeTruthy();
    expect(screen.getByText("Sydney Airport")).toBeTruthy();
    expect(screen.getByText("Sydney CBD")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Change/ }));
    expect(screen.getByLabelText("Return pickup")).toBeTruthy();
    expect(screen.getByLabelText("Return destination")).toBeTruthy();
  });
});

describe("compact booking detail controls", () => {
  beforeEach(() => {
    act(() => useBookingStore.getState().resetBooking());
  });

  afterEach(cleanup);

  it("starts each trip option collapsed with accessible disclosure relationships", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    const passengerButton = screen.getByRole("button", { name: "Passengers — 1" });
    const luggageButton = screen.getByRole("button", { name: "Luggage — 0" });
    const vehicleButton = screen.getByRole("button", { name: "Vehicle — Sedan" });

    expect(passengerButton.getAttribute("aria-expanded")).toBe("false");
    expect(passengerButton.getAttribute("aria-controls")).toBe("passengers-selector-panel");
    expect(luggageButton.getAttribute("aria-expanded")).toBe("false");
    expect(luggageButton.getAttribute("aria-controls")).toBe("luggage-selector-panel");
    expect(vehicleButton.getAttribute("aria-expanded")).toBe("false");
    expect(vehicleButton.getAttribute("aria-controls")).toBe("vehicle-selector-panel");
    expect(document.getElementById("passengers-selector-panel")?.hidden).toBe(true);
    expect(document.getElementById("luggage-selector-panel")?.hidden).toBe(true);
    expect(document.getElementById("vehicle-selector-panel")?.hidden).toBe(true);
    expect(document.getElementById("passengers-selector-panel")?.classList.contains("hidden"))
      .toBe(true);
    expect(document.getElementById("luggage-selector-panel")?.classList.contains("hidden"))
      .toBe(true);
    expect(document.getElementById("vehicle-selector-panel")?.classList.contains("hidden"))
      .toBe(true);
  });

  it("keeps only one trip option open and updates compact summaries", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Passengers — 1" }));
    const passengerPanel = document.getElementById("passengers-selector-panel")!;
    fireEvent.click(within(passengerPanel).getByRole("button", { name: "8" }));

    expect(screen.getByRole("button", { name: "Passengers — 8" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Vehicle — 11 seater" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Luggage — 0" }));
    const luggagePanel = document.getElementById("luggage-selector-panel")!;
    expect(passengerPanel.hidden).toBe(true);
    expect(luggagePanel.hidden).toBe(false);
    expect(passengerPanel.classList.contains("hidden")).toBe(true);
    expect(luggagePanel.classList.contains("hidden")).toBe(false);
    fireEvent.click(within(luggagePanel).getByRole("button", { name: "2" }));
    expect(screen.getByRole("button", { name: "Luggage — 2" })).toBeTruthy();
  });

  it("uses submission-based consent and removes the extra fare and notes controls", () => {
    render(<><BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} /><BookingConsentNotice /></>);
    expect(screen.queryByRole("button", { name: /Add driver notes/ })).toBeNull();
    expect(screen.queryByRole("switch", { name: "Toggle fixed price" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Accept legal terms" })).toBeNull();
    expect(screen.getByText(/By sending this request/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Collection Statement" }).getAttribute("href"))
      .toBe("/privacy-policy#collection-statement");
    expect(screen.getByRole("link", { name: "Fare Policy" })).toBeTruthy();
  });

  it("starts contact details collapsed and updates the summary as fields are filled", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    const contactButton = screen.getByRole("button", { name: /Contact details/ });
    expect(contactButton.getAttribute("aria-expanded")).toBe("false");
    expect(contactButton.getAttribute("aria-controls")).toBe("contact-selector-panel");
    expect(document.getElementById("contact-selector-panel")?.hidden).toBe(true);
    expect(contactButton.textContent).toContain("Add contact details");

    fireEvent.click(contactButton);
    const contactPanel = document.getElementById("contact-selector-panel")!;
    expect(contactPanel.hidden).toBe(false);

    fireEvent.change(within(contactPanel).getByLabelText("Passenger name"), {
      target: { value: "Jane Doe" },
    });
    fireEvent.change(within(contactPanel).getByLabelText("Contact number including country code"), {
      target: { value: "+61 412 345 678" },
    });

    expect(useBookingStore.getState().contact.name).toBe("Jane Doe");
    expect(screen.getByRole("button", { name: /Contact details.*Jane Doe/ })).toBeTruthy();
  });

  it("auto-opens contact details with a red outline after a blocked advance attempt, and clears it once fixed", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    const contactButton = screen.getByRole("button", { name: /Contact details/ });
    expect(contactButton.getAttribute("aria-expanded")).toBe("false");
    expect(contactButton.getAttribute("data-invalid")).toBe("false");

    act(() => useBookingStore.getState().bumpStepAdvanceAttempt());

    expect(contactButton.getAttribute("aria-expanded")).toBe("true");
    expect(contactButton.getAttribute("data-invalid")).toBe("true");
    expect(contactButton.className).toContain("border-red-400");
    expect(document.getElementById("contact-selector-panel")?.hidden).toBe(false);

    const contactPanel = document.getElementById("contact-selector-panel")!;
    const nameInput = within(contactPanel).getByLabelText("Passenger name");
    expect(nameInput.getAttribute("aria-invalid")).toBe("true");

    fireEvent.change(nameInput, { target: { value: "Jane Doe" } });
    fireEvent.change(
      within(contactPanel).getByLabelText("Contact number including country code"),
      { target: { value: "+61 412 345 678" } },
    );

    expect(nameInput.getAttribute("aria-invalid")).toBe("false");
    expect(contactButton.getAttribute("data-invalid")).toBe("false");
    expect(contactButton.className).not.toContain("border-red-400");
  });

  it("keeps the calling code once when the browser autofills after the prefilled +61", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Contact details/ }));
    const contactPanel = document.getElementById("contact-selector-panel")!;
    const phoneInput = within(contactPanel).getByLabelText(
      "Contact number including country code",
    ) as HTMLInputElement;

    expect(phoneInput.getAttribute("autocomplete")).toBe("tel");
    fireEvent.change(phoneInput, { target: { value: "+61 +61 412 345 678" } });
    expect(phoneInput.value).toBe("+61 412 345 678");

    fireEvent.blur(phoneInput);
    expect(phoneInput.value).toBe("+61412345678");
    expect(useBookingStore.getState().contact).toMatchObject({
      countryCode: "+61",
      phone: "412345678",
      phoneE164: "+61412345678",
    });
  });

  it("warns when an Australian number is missing a digit", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Contact details/ }));
    const contactPanel = document.getElementById("contact-selector-panel")!;
    const phoneInput = within(contactPanel).getByLabelText("Contact number including country code");

    fireEvent.change(phoneInput, { target: { value: "+61 412 345 67" } });
    fireEvent.blur(phoneInput);

    expect(within(contactPanel).getByRole("alert").textContent).toContain(
      "This number looks incomplete",
    );
    expect(phoneInput.getAttribute("aria-invalid")).toBe("true");
    expect(getStepIssues(useBookingStore.getState())).toContain(
      "Check the contact number. It looks incomplete.",
    );
  });

  it("defaults the airport dropdown to Sydney Airport", () => {
    act(() => useBookingStore.getState().setAirportMode(true));
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    expect(screen.getByRole("combobox", { name: "Airport" }).textContent).toBe("Sydney Airport");
    expect(screen.getByText("Choose terminal (Mascot)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "T1 International" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Switch to Western Sydney Airport" })).toBeTruthy();
  });

  it("switches to Western Sydney Airport, fills its terminal, and clears it when switching back", async () => {
    act(() => useBookingStore.getState().setAirportMode(true));
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Switch to Western Sydney Airport" }));
    });

    expect(screen.getByRole("combobox", { name: "Airport" }).textContent).toBe(
      "Western Sydney Airport",
    );
    expect(screen.getByText("Terminal — 40 Nancy Drive, Luddenham")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "T1 International" })).toBeNull();
    const state = useBookingStore.getState();
    expect(state.airportId).toBe("western-sydney");
    expect(state.airportTerminalId).toBe("wsi-terminal");
    expect(state.pickup?.address).toContain("40 Nancy Drive, Luddenham NSW 2745");
    expect(deriveAirportDirection(state.pickup, state.destination)).toBe("pickup");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Switch to Sydney Airport" }));
    });

    expect(screen.getByText("Choose terminal (Mascot)")).toBeTruthy();
    expect(useBookingStore.getState().airportTerminalId).toBeNull();
    expect(useBookingStore.getState().pickup).toBeNull();
  });

  it("resets the airport choice to Sydney Airport", () => {
    act(() => useBookingStore.getState().setAirportId("western-sydney"));
    act(() => useBookingStore.getState().resetBooking());

    expect(useBookingStore.getState().airportId).toBe("sydney");
  });

  it("exposes the selected booking time through aria-pressed", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    const nowButton = screen.getByRole("button", { name: "Book for Now" });
    const laterButton = screen.getByRole("button", { name: "Book for Later" });
    expect(nowButton.getAttribute("aria-pressed")).toBe("true");
    expect(laterButton.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(laterButton);
    expect(nowButton.getAttribute("aria-pressed")).toBe("false");
    expect(laterButton.getAttribute("aria-pressed")).toBe("true");
  });
});

describe("single-step payment option", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-18T02:30:15.000Z"));
    act(() => useBookingStore.getState().resetBooking());
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("defaults the payment dropdown to Pay to driver", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    const trigger = screen.getByRole("combobox", { name: "Payment option" });
    expect(trigger.textContent).toContain("Pay to driver");
    expect(useBookingStore.getState().paymentMethod).toBe("pay_to_driver");
  });

  it("offers Cabcharge/TTSS alongside Pay to driver and Online card", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    const trigger = screen.getByRole("combobox", { name: "Payment option" });
    fireEvent.keyDown(trigger, { key: "Enter" });

    const options = within(screen.getByRole("listbox"));
    expect(options.getByRole("option", { name: "Pay to driver" })).toBeTruthy();
    expect(options.getByRole("option", { name: "Online card" })).toBeTruthy();
    fireEvent.click(options.getByRole("option", { name: "Pay with Cabcharge/TTSS" }));
    expect(useBookingStore.getState().paymentMethod).toBe("cabcharge");
  });

  it("discloses the card surcharge only when Online card is selected", () => {
    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);
    expect(screen.queryByText(/website card surcharge applies/)).toBeNull();

    act(() => useBookingStore.getState().setPaymentMethod("online"));

    expect(screen.getByText(/website card surcharge applies/)).toBeTruthy();
  });

  it("explains why Online card is unavailable for trips beyond six days", () => {
    act(() => {
      const state = useBookingStore.getState();
      state.setBookingType("later");
      state.setScheduledAt("2026-08-30T10:00");
    });

    render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    expect(
      screen.getByText("Online card is available only when the complete trip is within the next 6 days."),
    ).toBeTruthy();
  });

  it("never shows a fare estimate inside the form", () => {
    act(() => {
      const state = useBookingStore.getState();
      state.setPickup({ id: "p", label: "Sydney CBD", address: "Sydney NSW", lat: -33.8688, lng: 151.2093 });
      state.setDestination({ id: "d", label: "North Sydney", address: "North Sydney NSW", lat: -33.839, lng: 151.207 });
      state.setRouteMetrics(30_000, 30, "35 mins");
    });

    const { container } = render(<BookingDetailsStep onRequestGoogleMapsLoad={vi.fn()} />);

    expect(container.textContent).not.toMatch(/Est\. \$/);
  });
});
