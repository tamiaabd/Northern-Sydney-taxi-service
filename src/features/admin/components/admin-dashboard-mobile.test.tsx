// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminDashboard } from "./admin-dashboard";

interface BookingDoc {
  id: string;
  data: () => Record<string, unknown>;
}

const firebase = vi.hoisted(() => ({
  bookingsListener: null as ((snapshot: { docs: unknown[] }) => void) | null,
}));
let locationSearch = "";

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");

  return {
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
    usePathname: () => "/admin/bookings",
    useSearchParams: () =>
      new URLSearchParams(
        useSyncExternalStore(
          (onChange) => {
            window.addEventListener("test-url-change", onChange);
            return () => window.removeEventListener("test-url-change", onChange);
          },
          () => locationSearch,
        ),
      ),
  };
});
vi.mock("firebase/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("firebase/auth")>()),
  onAuthStateChanged: (_auth: unknown, next: (user: unknown) => void) => {
    next({ uid: "admin", email: "admin@example.com" });
    return () => {};
  },
}));
vi.mock("firebase/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("firebase/firestore")>()),
  collection: (_db: unknown, name: string) => ({ name }),
  doc: () => ({}),
  where: () => ({}),
  orderBy: () => ({}),
  limit: () => ({}),
  query: (source: { name: string }) => source,
  getDoc: async () => ({ exists: () => true }),
  getCountFromServer: async () => ({ data: () => ({ count: 2 }) }),
  onSnapshot: (target: { name: string }, next: (snapshot: { docs: unknown[] }) => void) => {
    if (target.name === "bookings") firebase.bookingsListener = next;
    return () => {};
  },
}));
vi.mock("@/lib/firebase", () => ({
  getClientAuth: () => ({}),
  getClientDb: () => ({}),
  getClientFunctions: () => ({}),
  isFirebaseConfigured: true,
}));

const fareBreakdown = {
  calculatedFareCents: 4000,
  applicableMinimumFareCents: 2500,
  minimumAdjustmentCents: 0,
  eveningSurchargeCents: 0,
  airportPickupTollCents: 0,
  finalFareCents: 4000,
};

function bookingDoc(id: string, fields: Record<string, unknown> = {}): BookingDoc {
  return {
    id,
    data: () => ({
      displayId: `REF-${id}`,
      status: "pending",
      bookingType: "now",
      scheduledAt: null,
      createdAt: { toMillis: () => Date.parse("2026-09-01T00:00:00Z") },
      contact: { name: `Customer ${id}`, countryCode: "+61", phone: "412345678", email: "" },
      pickup: { label: `Pickup ${id}`, address: `${id} Pickup St` },
      destination: { label: `Drop ${id}`, address: `${id} Drop St` },
      websiteId: "northern_silver_taxi",
      vehicle: "Sedan",
      routeDistanceKm: 10,
      fare: 40,
      currency: "AUD",
      notes: "",
      ...fields,
    }),
  };
}

function syncUrl() {
  act(() => {
    locationSearch = window.location.search;
    window.dispatchEvent(new Event("test-url-change"));
  });
}

function setViewport(isCompact: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: isCompact,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
}

async function showBookings(...docs: BookingDoc[]) {
  await waitFor(() => expect(firebase.bookingsListener).not.toBeNull());
  act(() => firebase.bookingsListener?.({ docs }));
}

function bookingRow(id: string) {
  return screen.getByText(`Customer ${id}`, { selector: "button p" }).closest("button")!;
}

function listPanel() {
  return bookingRow("a").closest("section")!;
}

function detailPanel() {
  return screen.getByText("Dispatch assignment").closest("section")!.closest("div.grid")!.closest("section")!;
}

beforeEach(() => {
  window.history.replaceState(null, "", "/admin/bookings");
  window.localStorage.clear();
  locationSearch = "";
  firebase.bookingsListener = null;
  setViewport(true);
  window.scrollTo = vi.fn();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AdminDashboard on a phone", () => {
  it("shows only the list until a booking is tapped", async () => {
    render(<AdminDashboard view="bookings" />);
    await showBookings(bookingDoc("a"), bookingDoc("b"));

    expect(detailPanel().className).toContain("max-lg:hidden");
    expect(listPanel().className).not.toContain("max-lg:hidden");
    expect(screen.queryByRole("navigation", { name: "Booking actions" })).toBeNull();
  });

  it("opens the tapped booking as its own screen", async () => {
    render(<AdminDashboard view="bookings" />);
    await showBookings(bookingDoc("a"), bookingDoc("b"));

    fireEvent.click(bookingRow("b"));
    syncUrl();

    expect(window.location.search).toBe("?booking=b");
    expect(listPanel().className).toContain("max-lg:hidden");
    expect(detailPanel().className).not.toContain("max-lg:hidden");
    expect(within(detailPanel()).getByRole("heading", { name: "REF-b" })).toBeTruthy();
    expect(screen.queryByRole("tablist", { name: "Booking sources and recipients" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Primary admin navigation" })).toBeNull();

    const actions = within(screen.getByRole("navigation", { name: "Booking actions" }));
    expect(actions.getByRole("link", { name: "Call" }).getAttribute("href")).toBe("tel:+61412345678");
    expect(actions.getByRole("link", { name: "SMS" }).getAttribute("href")).toBe("sms:+61412345678");
    expect(actions.getByRole("link", { name: "Maps" }).getAttribute("href")).toContain("origin=b+Pickup+St");
  });

  it("never swaps in another customer's job when the open booking closes", async () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    render(<AdminDashboard view="bookings" />);
    await showBookings(bookingDoc("a"), bookingDoc("b"));

    fireEvent.click(bookingRow("a"));
    syncUrl();
    await showBookings(bookingDoc("a", { status: "completed" }), bookingDoc("b"));

    expect(back).toHaveBeenCalledOnce();
    expect(screen.queryByRole("navigation", { name: "Booking actions" })).toBeNull();
    expect(screen.getByText("Customer b", { selector: "button p" }).closest("section")!.className).not.toContain(
      "max-lg:hidden",
    );
    expect(detailPanel().className).toContain("max-lg:hidden");
    back.mockRestore();
  });

  it("opens a booking from a link once the bookings arrive", async () => {
    window.history.replaceState(null, "", "/admin/bookings?booking=b");
    locationSearch = window.location.search;
    render(<AdminDashboard view="bookings" />);

    await showBookings(bookingDoc("a"), bookingDoc("b"));

    expect(within(detailPanel()).getByRole("heading", { name: "REF-b" })).toBeTruthy();
    expect(listPanel().className).toContain("max-lg:hidden");
  });

  it("falls back to the list when a linked booking does not exist", async () => {
    window.history.replaceState(null, "", "/admin/bookings?booking=missing");
    locationSearch = window.location.search;
    render(<AdminDashboard view="bookings" />);

    await showBookings(bookingDoc("a"));
    syncUrl();

    expect(window.location.search).toBe("");
    expect(detailPanel().className).toContain("max-lg:hidden");
  });

  it("starts the fare breakdown closed to shorten the screen", async () => {
    render(<AdminDashboard view="bookings" />);
    await showBookings(bookingDoc("a", { fareBreakdown }));

    fireEvent.click(bookingRow("a"));
    syncUrl();

    expect(screen.getByText("Fare breakdown").closest("details")?.open).toBe(false);
  });

  it("sums the booking up in one trip card and a short fact list", async () => {
    render(<AdminDashboard view="bookings" />);
    await showBookings(
      bookingDoc("a", {
        stops: [{ id: "1", label: "Ryde", address: "Ryde NSW" }],
        notes: "Two large suitcases",
      }),
    );

    fireEvent.click(bookingRow("a"));
    syncUrl();

    const detail = within(detailPanel());
    const route = detail.getByRole("list");
    expect(within(route).getAllByRole("listitem").map((place) => place.textContent)).toEqual([
      "Pickup: Pickup a · a Pickup St",
      "Stop 1: Ryde NSW",
      "Destination: Drop a · a Drop St",
    ]);
    expect(detail.getByText("Two large suitcases")).toBeTruthy();
    expect(detail.getByText("Fare").closest("div")?.textContent).toContain("$40.00 AUD");
    expect(detail.getByText("Vehicle").closest("div")?.textContent).toContain("Sedan");
    expect(detail.getByText("Driver arrival").closest("details")?.open).toBe(false);
  });

  it("changes status from a dropdown that holds the current status", async () => {
    render(<AdminDashboard view="bookings" />);
    await showBookings(bookingDoc("a", { status: "accepted" }));

    fireEvent.click(bookingRow("a"));
    syncUrl();

    const trigger = screen.getByRole("combobox", { name: "Update status" });
    expect(trigger.textContent).toContain("Accepted");
    expect(within(detailPanel()).queryByRole("button", { name: "Completed" })).toBeNull();
  });

  it("narrows the list and its counts with the search box", async () => {
    render(<AdminDashboard view="bookings" />);
    await showBookings(bookingDoc("a"), bookingDoc("b"));

    fireEvent.change(screen.getByRole("searchbox", { name: "Search bookings" }), {
      target: { value: "Customer b" },
    });

    expect(screen.queryByText("Customer a", { selector: "button p" })).toBeNull();
    expect(screen.getByText("1 of 2 requests")).toBeTruthy();
  });

  it("shows the unread count on the bottom navigation", async () => {
    render(<AdminDashboard view="bookings" />);

    expect(await screen.findByRole("link", { name: "Messages, 2 unread" })).toBeTruthy();
  });
});

describe("AdminDashboard on desktop", () => {
  it("keeps both panels and leaves the URL alone", async () => {
    setViewport(false);
    render(<AdminDashboard view="bookings" />);
    await showBookings(bookingDoc("a"), bookingDoc("b"));

    fireEvent.click(bookingRow("b"));

    expect(window.location.search).toBe("");
    expect(within(detailPanel()).getByRole("heading", { name: "REF-b" })).toBeTruthy();
    expect(listPanel().className).not.toContain("max-lg:hidden");
  });

  it("always shows the fare breakdown", async () => {
    setViewport(false);
    render(<AdminDashboard view="bookings" />);
    await showBookings(bookingDoc("a", { fareBreakdown }));

    const details = screen.getByText("Fare breakdown").closest("details")!;
    expect(details.open).toBe(true);

    fireEvent.click(screen.getByText("Fare breakdown"));
    expect(details.open).toBe(true);
  });
});
