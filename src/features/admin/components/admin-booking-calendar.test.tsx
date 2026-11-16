// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { BookingRecord } from "@/features/booking/types/booking";
import { BookingCalendarBoard } from "./admin-booking-calendar";

afterEach(cleanup);

function booking(id: string, overrides: Partial<BookingRecord>): BookingRecord {
  const createdMs = Date.parse("2026-09-01T00:00:00Z");
  return {
    id,
    status: "pending",
    bookingType: "later",
    scheduledAt: "2026-09-14T09:30",
    createdAt: { toMillis: () => createdMs },
    contact: { name: `Customer ${id}`, countryCode: "+61", phone: "412345678", email: "" },
    pickup: { label: `Pickup ${id}`, address: "" },
    destination: { label: `Drop ${id}`, address: "" },
    websiteId: "northern_silver_taxi",
    ...overrides,
  } as BookingRecord;
}

const bookings = [
  booking("a", { status: "pending" }),
  booking("b", { status: "pending", scheduledAt: "2026-09-14T07:00" }),
  booking("c", { status: "cancelled" }),
  booking("d", { status: "accepted", scheduledAt: "2026-09-20T12:00" }),
];

function renderBoard() {
  return render(
    <BookingCalendarBoard bookings={bookings} month={{ year: 2026, month: 8 }} today="2026-09-10" />,
  );
}

function dayCell(name: RegExp) {
  return within(screen.getByRole("region", { name: "Booking calendar" })).getByRole("button", { name });
}

describe("BookingCalendarBoard", () => {
  it("shows each status count on its pickup day", () => {
    renderBoard();

    const day = dayCell(/14 Sep.*, 3 bookings/);
    expect(within(day).getByText("Pending 2")).toBeTruthy();
    expect(within(day).getByText("Canceled 1")).toBeTruthy();
    expect(within(dayCell(/20 Sep.*, 1 booking$/)).getByText("Accepted 1")).toBeTruthy();
  });

  it("limits the calendar to the chosen statuses", () => {
    renderBoard();

    fireEvent.click(within(screen.getByRole("group", { name: "Filter by status" })).getByRole("button", { name: /Canceled/ }));

    const day = dayCell(/14 Sep.*, 1 booking$/);
    expect(within(day).queryByText("Pending 2")).toBeNull();
    expect(within(day).getByText("Canceled 1")).toBeTruthy();
    expect(dayCell(/20 Sep.*, 0 bookings/)).toBeTruthy();
  });

  it("lists a clicked day's bookings in pickup order with a link to the bookings page", () => {
    renderBoard();

    fireEvent.click(dayCell(/14 Sep/));

    const panel = screen.getByRole("region", { name: "Bookings on selected day" });
    const names = within(panel).getAllByText(/^Customer /).map((node) => node.textContent);
    expect(names).toEqual(["Customer b", "Customer a", "Customer c"]);
    expect(within(panel).getByRole("link", { name: /Open in bookings/ }).getAttribute("href")).toBe(
      "/admin/bookings?dates=2026-09-14",
    );
  });
});
