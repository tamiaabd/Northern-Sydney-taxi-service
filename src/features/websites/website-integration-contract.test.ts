import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const functionsSourceUrl = new URL("../../../functions/src/index.ts", import.meta.url);
const fareControlSourceUrl = new URL(
  "../admin/components/admin-fare-control.tsx",
  import.meta.url,
);
const dashboardSourceUrl = new URL("../admin/components/admin-dashboard.tsx", import.meta.url);
const indexesUrl = new URL("../../../firestore.indexes.json", import.meta.url);

function sliceFrom(source: string, marker: string, length = 3_000) {
  const start = source.indexOf(marker);
  expect(start, `${marker} not found`).toBeGreaterThan(-1);

  return source.slice(start, start + length);
}

describe("per-website fare settings", () => {
  it("reads each website's own fare document", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const getFareConfig = sliceFrom(source, "async function getFareConfig(", 600);

    expect(getFareConfig).toContain("websiteId: WebsiteId");
    expect(getFareConfig).toContain("getFareDocumentId(websiteId)");
  });

  it("writes only the named website's document and echoes which one it wrote", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const callable = sliceFrom(source, "export const updateFareSettings");

    expect(callable).toContain("await assertAdmin(request.auth?.uid)");
    expect(callable).toContain("readWebsiteId(");
    expect(callable).toContain(".doc(getFareDocumentId(websiteId))");
    // The echo is what lets the admin UI prove the save landed on the website
    // still selected on screen.
    expect(callable).toContain("return { ...fareConfig, websiteId };");
  });

  it("never reports success until the echoed website matches the one saved", async () => {
    const source = await readFile(fareControlSourceUrl, "utf8");

    expect(source).toContain("const targetWebsiteId = websiteId;");
    expect(source).toContain("if (result.data?.websiteId !== targetWebsiteId)");
    expect(source).toContain("websiteId: targetWebsiteId");
    expect(source).toContain("getFareDocumentId(websiteId)");
  });
});

describe("server-side pricing", () => {
  it("prices against the booking's own website", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const pricing = sliceFrom(source, "async function calculateBookingPricing", 2_000);

    expect(pricing).toContain("await getFareConfig(payload.websiteId)");
  });

  it("binds the pricing fingerprint to the website", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const pricing = sliceFrom(source, "async function calculateBookingPricing", 3_000);
    const fingerprint = pricing.slice(pricing.indexOf("createHash(\"sha256\")"));

    // Without this, two websites whose fares happened to match would produce
    // interchangeable quotes.
    expect(fingerprint).toContain("websiteId: payload.websiteId");
  });

  it("validates websiteId as an enum rather than trusting the caller", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const reader = sliceFrom(source, "function readWebsiteId(", 700);

    expect(reader).toContain("if (!isWebsiteId(value))");
    expect(reader).toContain('throw new HttpsError("invalid-argument"');
  });
});

describe("checkout return urls", () => {
  it("sends the customer back to the website they booked on", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");

    expect(source).toContain("success_url: getReturnUrl(bookingRef.id, payload.websiteId)");
    expect(source).toContain("cancel_url: getCancelUrl(bookingRef.id, payload.websiteId)");
  });

  it("takes the website from the stored booking when retrying, never from the client", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");

    expect(source).toContain(
      "getReturnUrl(bookingId, resolveStoredWebsiteId(initialBooking.websiteId))",
    );
  });
});

describe("booking source and website stay independent", () => {
  it("keeps bookingSource meaning call vs website", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const callable = sliceFrom(source, "export const createCallBookingWithSms", 4_000);

    // A Silver Cab phone booking must be both a call booking and a Silver Cab
    // booking. Neither field may be repurposed as the other.
    expect(callable).toContain('bookingSource: "call_booking"');
    expect(callable).toContain("websiteId: payload.websiteId");
  });

  it("tags website bookings without touching bookingSource", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const reader = sliceFrom(source, "function readBookingPayload(", 400);

    expect(reader).toContain("readWebsiteId(input.websiteId)");
    expect(reader).not.toContain("bookingSource");
  });
});

describe("customer messaging tenant isolation", () => {
  it("defaults legacy records to Northern and uses registered partner website copy", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const resolver = sliceFrom(source, "function resolveStoredWebsiteId", 1_200);

    expect(resolver).toContain("isWebsiteId(value) ? value : DEFAULT_WEBSITE_ID");
    expect(resolver).toContain('resolveStoredWebsiteId(booking.websiteId) !== DEFAULT_WEBSITE_ID');
  });

  it("retains Northern wording while Silver messages keep IDs, fare, timing and help", async () => {
    const source = await readFile(functionsSourceUrl, "utf8");
    const confirmed = sliceFrom(source, "function buildBookingConfirmedMessage", 5_000);

    expect(confirmed).toContain("${getBookingWebsite(booking).label} booking ${truncateSmsField(booking.displayId, 20)}");
    expect(confirmed).toContain("Pickup time: ${formatBookingTime(booking)}");
    expect(confirmed).toContain("Estimated ride fare: ${formatCustomerFareEstimate(booking)}");
    expect(confirmed).toContain("Amount authorized online");
    expect(confirmed).toContain("Need assistance or booking your next ride?");
    expect(confirmed).toContain("Thank you for choosing Northern Silver Taxi Sydney");
  });
});

describe("admin bookings dashboard", () => {
  it("labels the website separately from the booking source", async () => {
    const source = await readFile(dashboardSourceUrl, "utf8");

    expect(source).toContain('["Booking source", getBookingSourceLabel(booking)]');
    expect(source).toContain('["Website", getBookingWebsiteLabel(booking)]');
    expect(source).toContain("function getBookingWebsiteId(");
  });

  it("composes the website filter with the existing status and hub filters", async () => {
    const source = await readFile(dashboardSourceUrl, "utf8");
    const scoped = sliceFrom(source, "const websiteScopedBookings", 1_600);

    // The website predicate feeds the existing pipeline rather than replacing it.
    expect(scoped).toContain("getBookingWebsiteId(booking) === websiteFilter");
    expect(scoped).toContain('booking.bookingSource === "call_booking"');
    expect(scoped).toContain("websiteScopedBookings.filter(isClosedBooking)");
  });

  it("only pushes a website filter into the query when its records are all tagged", async () => {
    const source = await readFile(dashboardSourceUrl, "utf8");
    const guard = sliceFrom(source, "function canScopeQueryToWebsite(", 300);

    // Northern has untagged legacy records and Firestore cannot match a missing
    // field, so it must stay an in-memory filter.
    expect(guard).toContain('value !== "all" && value !== DEFAULT_WEBSITE_ID');
    expect(source).toContain('where("websiteId", "==", scopedWebsiteId)');
  });
});

describe("shared inbox unread count", () => {
  it("counts on the server so the badge is not limited to the loaded page", async () => {
    const [hook, inbox] = await Promise.all([
      readFile(new URL("../admin/hooks/use-unread-message-count.ts", import.meta.url), "utf8"),
      readFile(new URL("../admin/components/admin-messages.tsx", import.meta.url), "utf8"),
    ]);

    expect(hook).toContain("getCountFromServer(unreadQuery)");
    expect(hook).toContain('where("read", "==", false)');
    expect(inbox).toContain("useUnreadMessageCount(");
    // Falls back to the loaded page rather than blanking if the count fails.
    expect(inbox).toContain("unreadCount ?? loadedUnreadCount");
  });
});

describe("required indexes", () => {
  it("declares the composite indexes the new queries need", async () => {
    const indexes = JSON.parse(await readFile(indexesUrl, "utf8")) as {
      indexes: { collectionGroup: string; fields: { fieldPath: string }[] }[];
    };
    const signature = (collectionGroup: string, fields: string[]) =>
      indexes.indexes.some(
        (index) =>
          index.collectionGroup === collectionGroup &&
          index.fields.map((field) => field.fieldPath).join(",") === fields.join(","),
      );

    expect(signature("bookings", ["websiteId", "createdAt"])).toBe(true);
    expect(signature("messages", ["websiteId", "createdAt"])).toBe(true);
    // Backs the per-website unread count aggregate in the admin inbox.
    expect(signature("messages", ["websiteId", "read"])).toBe(true);
  });
});
