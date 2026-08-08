// @vitest-environment jsdom

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  reportCalls: [] as number[],
  recentCalls: 0,
  deferReports: false,
  pendingReports: new Map<number, () => void>(),
}));

function scopeReport(allWebsite: boolean) {
  return {
    unique: {
      ...(allWebsite ? { visits: 12 } : { engagedSessions: 8 }),
      starts: 6,
      callClickSessions: 3,
      uniqueConvertedSessions: 2,
    },
    operational: {
      totalRequests: 4,
      totalOnlinePaymentStarts: 3,
      totalPayToDriverSelections: 1,
      totalCabchargeSelections: 0,
      totalCompletedOnlinePayments: 2,
      totalOnlinePaymentFailures: 0,
      totalRefundedOnlinePayments: 0,
      totalRefundEvents: 0,
      totalRefundAmountCents: 0,
    },
    attributed: { requests: 2, completedPayments: 1, requestCoverage: 50 },
    rates: allWebsite
      ? { visitToOnlineBookingRequest: 16.67 }
      : { interestToStart: 75, startToOnlineBookingRequest: 33.33 },
    funnel: [
      { key: "service_activated", label: "Showed booking interest", count: 8, dropOff: 0, incompleteTracking: false },
      { key: "form_started", label: "Started booking form", count: 6, dropOff: 2, incompleteTracking: false },
      { key: "contact_details", label: "Reached contact details", count: 5, dropOff: 1, incompleteTracking: false },
      { key: "driver_instructions", label: "Reached driver instructions", count: 4, dropOff: 1, incompleteTracking: false },
      { key: "review_payment", label: "Reached review and payment", count: 3, dropOff: 1, incompleteTracking: false },
      { key: "request_created", label: "Online booking request created", count: 2, dropOff: 1, incompleteTracking: false },
    ],
    traffic: {
      sources: [{ key: "direct", name: "Direct", visits: 12, starts: 6, callClicks: 3, requests: 2, completedPayments: 1, convertedSessions: 2, conversion: 16.67 }],
      campaigns: [{ key: "direct__not_applicable", source: "Direct", campaign: "Not applicable", visits: 12, starts: 6, callClicks: 3, requests: 2, completedPayments: 1, convertedSessions: 2, conversion: 16.67 }],
      landingPages: [{ key: "homepage", name: "Homepage", visits: 12, starts: 6, callClicks: 3, requests: 2, completedPayments: 1, convertedSessions: 2, conversion: 16.67 }],
    },
    comparisons: {
      available: true,
      visits: 10,
      starts: 0,
      callClicks: null,
      conversion: 5,
      totalRequests: 20,
      completedPayments: null,
    },
  };
}

function report(days: 7 | 30 | 90) {
  const starts = { 7: "2026-07-15", 30: "2026-06-22", 90: "2026-04-23" } as const;
  return {
    version: 2,
    timezone: "Australia/Sydney",
    range: { startDate: starts[days], endDate: "2026-07-21", days },
    trackingDeployedAt: "2026-04-01T00:00:00+11:00",
    firstAcceptedEventAt: "2026-04-01T01:00:00.000Z",
    generatedAt: "2026-07-21T03:00:00.000Z",
    dataThrough: "2026-07-21T02:59:00.000Z",
    coverageWarnings: [],
    allWebsite: scopeReport(true),
    taxiBookings: scopeReport(false),
    dataQuality: {
      status: "Healthy",
      limitedTraffic: false,
      rejectionRate: 0,
      latestHeartbeat: "2026-07-21T02:55:00.000Z",
      lastIngestionSuccessAt: "2026-07-21T02:50:00.000Z",
      lastRollupSuccessAt: "2026-07-21T02:50:00.000Z",
      lastReportSuccessAt: "2026-07-21T02:45:00.000Z",
      lastRealEventAt: "2026-07-21T02:50:00.000Z",
      pendingAttributionCount: 0,
      oldestPendingAttributionMinutes: null,
    },
    permissions: { technical: false },
  };
}

vi.mock("@/lib/firebase", () => ({ getClientFunctions: () => ({}) }));
vi.mock("firebase/functions", () => ({
  httpsCallable:
    (_functions: unknown, name: string) =>
    async (payload: { days?: 7 | 30 | 90 }) => {
      if (name === "getRecentAnalyticsActivity") {
        mocks.recentCalls += 1;
        return {
          data: {
            events: [
              {
                label: "Anonymous session 17",
                description: "Started the taxi booking form",
                occurredAt: "2026-07-21T02:50:00.000Z",
              },
            ],
            refreshedAt: "2026-07-21T03:00:00.000Z",
          },
        };
      }
      const days = payload.days ?? 30;
      mocks.reportCalls.push(days);
      if (mocks.deferReports) {
        return new Promise((resolve) => {
          mocks.pendingReports.set(days, () => resolve({ data: report(days) }));
        });
      }
      return { data: report(days) };
    },
}));

import { AdminAnalytics } from "./admin-analytics";

afterEach(() => {
  cleanup();
  mocks.reportCalls.length = 0;
  mocks.recentCalls = 0;
  mocks.deferReports = false;
  mocks.pendingReports.clear();
});

describe("AdminAnalytics", () => {
  it("renders exactly the three requested keyboard-operable primary tabs", async () => {
    const user = userEvent.setup();
    render(<AdminAnalytics />);
    await screen.findByText("Website visits");
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "All Website",
      "Taxi Bookings",
      "Data Quality",
    ]);

    tabs[0].focus();
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(tabs[1]);
    await user.keyboard("{Enter}");
    expect(tabs[1].getAttribute("data-state")).toBe("active");
    tabs[2].focus();
    await user.keyboard("{Space}");
    expect(tabs[2].getAttribute("data-state")).toBe("active");
  });

  it("opens explanations with a real button and closes them with Escape", async () => {
    const user = userEvent.setup();
    render(<AdminAnalytics />);
    await screen.findByText("Website visits");
    const trigger = screen.getByRole("button", { name: "About Website visits" });
    await user.click(trigger);
    expect(screen.getByRole("dialog", { name: "Website visits" })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Website visits" })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("provides sortable column state and keeps recent activity independent of range", async () => {
    const user = userEvent.setup();
    render(<AdminAnalytics />);
    await screen.findByText("Traffic performance");
    const visitsHeader = screen.getByRole("columnheader", { name: /Visits/ });
    expect(visitsHeader.getAttribute("aria-sort")).toBe("none");
    await user.click(within(visitsHeader).getByRole("button", { name: "Visits" }));
    expect(visitsHeader.getAttribute("aria-sort")).toBe("descending");

    await user.click(screen.getByRole("button", { name: /Recent Visitor Activity/ }));
    await screen.findByText(/Anonymous session 17/);
    expect(mocks.recentCalls).toBe(1);

    await user.click(screen.getByRole("button", { name: "7 days" }));
    await screen.findByText("2026-07-15 to 2026-07-21");
    expect(mocks.recentCalls).toBe(1);
  });

  it("shows Healthy first in Data Quality", async () => {
    const user = userEvent.setup();
    render(<AdminAnalytics />);
    await screen.findByText("Website visits");
    await user.click(screen.getByRole("tab", { name: "Data Quality" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Healthy" })).toBeTruthy());
  });

  it("prevents an older range response from replacing the newest selection", async () => {
    const user = userEvent.setup();
    render(<AdminAnalytics />);
    await screen.findByText("2026-06-22 to 2026-07-21");
    mocks.deferReports = true;

    await user.click(screen.getByRole("button", { name: "7 days" }));
    await waitFor(() => expect(mocks.pendingReports.has(7)).toBe(true));
    await user.click(screen.getByRole("button", { name: "90 days" }));
    await waitFor(() => expect(mocks.pendingReports.has(90)).toBe(true));

    mocks.pendingReports.get(90)?.();
    await screen.findByText("2026-04-23 to 2026-07-21");
    mocks.pendingReports.get(7)?.();
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    expect(screen.queryByText("2026-07-15 to 2026-07-21")).toBeNull();
    expect(screen.getByText("2026-04-23 to 2026-07-21")).toBeTruthy();
  });
});
