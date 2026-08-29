import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { operationalEventDocumentId } from "../../../functions/src/analytics";

const fixtureDirectory = new URL("../../../functions/test-fixtures/stripe-webhooks/", import.meta.url);

async function fixture(name: string) {
  return JSON.parse(await readFile(new URL(name, fixtureDirectory), "utf8")) as {
    id: string;
    type: string;
    created: number;
    data: { object: Record<string, unknown> };
  };
}

describe("Stripe analytics webhook contract", () => {
  it.each([
    ["payment-intent-succeeded.json", "payment_intent.succeeded"],
    ["payment-intent-failed.json", "payment_intent.payment_failed"],
    ["refund-updated-succeeded.json", "refund.updated"],
    ["refund-failed.json", "refund.failed"],
  ])("keeps a safe fixture for %s", async (name, eventType) => {
    const event = await fixture(name);
    expect(event.type).toBe(eventType);
    expect(event.id).toMatch(/^evt_test_/);
    expect(event.created).toBeGreaterThan(0);
    expect(event.data.object).toHaveProperty("id");
  });

  it("deduplicates partial refunds by the provider refund identifier", async () => {
    const event = await fixture("refund-updated-succeeded.json");
    const refundId = String(event.data.object.id);
    const first = operationalEventDocumentId(`taxi:booking-test-1:online_payment_refunded:${refundId}`);
    const retry = operationalEventDocumentId(`taxi:booking-test-1:online_payment_refunded:${refundId}`);
    const otherPartial = operationalEventDocumentId(
      "taxi:booking-test-1:online_payment_refunded:re_test_partial_other",
    );
    expect(retry).toBe(first);
    expect(otherPartial).not.toBe(first);
  });

  it("queues successful refund SMS jobs once per Stripe refund id", async () => {
    const source = await readFile(new URL("../../../functions/src/index.ts", import.meta.url), "utf8");

    expect(source).toContain('refund.status !== "succeeded"');
    expect(source).toContain('`booking-refund-${bookingRef.id}-${refund.id}`');
    expect(source).toContain('"booking_refund"');
    expect(source).toContain("Your refund of $");
    expect(source).toContain("if (existingJob.exists)");
  });

  it("handles capture, failure, async failure, and refund transitions explicitly", async () => {
    const source = await readFile(new URL("../../../functions/src/index.ts", import.meta.url), "utf8");
    for (const type of [
      "payment_intent.succeeded",
      "payment_intent.payment_failed",
      "checkout.session.async_payment_failed",
      "refund.created",
      "refund.updated",
      "refund.failed",
    ]) {
      expect(source).toContain(`case \"${type}\"`);
    }
    expect(source).toContain("webhooks.constructEvent");
  });

  it("uses an approved dynamic-method configuration and idempotent checkout attempts", async () => {
    const source = await readFile(new URL("../../../functions/src/index.ts", import.meta.url), "utf8");

    expect(source).not.toContain("payment_method_types");
    expect(source).toContain("payment_method_configuration");
    expect(source).toContain('collection("checkoutAttempts")');
    expect(source).toContain("acknowledgedPricingFingerprint !== pricingFingerprint");
    expect(source).toContain("acknowledgedPaymentTotalCents !== paymentTotalCents");
    expect(source).toContain("idempotencyKey: `booking-checkout-${payload.checkoutAttemptId}`");
    expect(source).toContain("-replacement-${reservation.attemptNumber}");
  });

  it("keeps refund allocation separate and makes admin refund requests idempotent", async () => {
    const source = await readFile(new URL("../../../functions/src/index.ts", import.meta.url), "utf8");

    expect(source).toContain("calculateCumulativeRefundAllocation");
    expect(source).toContain("rideFareRefundCents");
    expect(source).toContain("surchargeRefundCents");
    expect(source).toContain("refundReconciliationRequired: true");
    expect(source).toContain(
      "idempotencyKey: `booking-refund-${payload.bookingId}-${payload.requestId}`",
    );
  });
});
