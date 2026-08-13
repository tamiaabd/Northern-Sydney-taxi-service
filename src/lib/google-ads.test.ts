// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/");
  window.gtag = vi.fn();
  delete window.nstGoogleConsentDefaultSet;
  delete window.nstGoogleTagConfigured;
});

function conversionCalls() {
  return (window.gtag as ReturnType<typeof vi.fn>).mock.calls.filter(
    (call) => call[0] === "event" && call[1] === "conversion",
  );
}

describe("purchase conversion on checkout return", () => {
  it("fires once with the checkout session id as transaction_id", async () => {
    vi.resetModules();
    window.history.replaceState(
      {},
      "",
      "/?booking_id=BOOK-1&checkout_session_id=cs_test_123",
    );
    const { firePurchaseConversionOnCheckoutReturn } = await import("@/lib/google-ads");

    await firePurchaseConversionOnCheckoutReturn(async () => true);

    expect(window.gtag).toHaveBeenCalledWith("event", "conversion", {
      send_to: "AW-18318314053/a4N8CMzO_9scEMWU7Z5E",
      transaction_id: "cs_test_123",
    });
  });

  it("does not fire on a normal visit with no checkout params", async () => {
    vi.resetModules();
    const { firePurchaseConversionOnCheckoutReturn } = await import("@/lib/google-ads");

    await firePurchaseConversionOnCheckoutReturn(async () => true);

    expect(conversionCalls()).toHaveLength(0);
  });

  it("does not fire on the checkout cancel url", async () => {
    vi.resetModules();
    window.history.replaceState(
      {},
      "",
      "/?booking_id=BOOK-1&checkout_cancelled=1",
    );
    const { firePurchaseConversionOnCheckoutReturn } = await import("@/lib/google-ads");

    await firePurchaseConversionOnCheckoutReturn(async () => true);

    expect(conversionCalls()).toHaveLength(0);
  });

  it("does not fire twice for the same checkout session", async () => {
    vi.resetModules();
    window.history.replaceState(
      {},
      "",
      "/?booking_id=BOOK-1&checkout_session_id=cs_test_123",
    );
    const { firePurchaseConversionOnCheckoutReturn } = await import("@/lib/google-ads");

    await firePurchaseConversionOnCheckoutReturn(async () => true);
    await firePurchaseConversionOnCheckoutReturn(async () => true);

    expect(conversionCalls()).toHaveLength(1);
  });

  it("fires again for a different checkout session", async () => {
    vi.resetModules();
    const { firePurchaseConversionOnCheckoutReturn } = await import("@/lib/google-ads");

    window.history.replaceState(
      {},
      "",
      "/?booking_id=BOOK-1&checkout_session_id=cs_test_123",
    );
    await firePurchaseConversionOnCheckoutReturn(async () => true);
    window.history.replaceState(
      {},
      "",
      "/?booking_id=BOOK-2&checkout_session_id=cs_test_456",
    );
    await firePurchaseConversionOnCheckoutReturn(async () => true);

    expect(conversionCalls()).toHaveLength(2);
  });

  it("does not fire when the server cannot verify the checkout", async () => {
    vi.resetModules();
    window.history.replaceState(
      {},
      "",
      "/?booking_id=BOOK-1&checkout_session_id=cs_test_unpaid",
    );
    const { firePurchaseConversionOnCheckoutReturn } = await import("@/lib/google-ads");

    await firePurchaseConversionOnCheckoutReturn(async () => false);

    expect(conversionCalls()).toHaveLength(0);
    expect(window.sessionStorage.getItem("nst-purchase-conversion-fired")).toBeNull();
  });

  it("passes both return identifiers to server verification", async () => {
    vi.resetModules();
    window.history.replaceState(
      {},
      "",
      "/?booking_id=BOOK-1&checkout_session_id=cs_test_123",
    );
    const verifyCheckout = vi.fn(async () => true);
    const { firePurchaseConversionOnCheckoutReturn } = await import("@/lib/google-ads");

    await firePurchaseConversionOnCheckoutReturn(verifyCheckout);

    expect(verifyCheckout).toHaveBeenCalledWith("BOOK-1", "cs_test_123");
  });
});

describe("google ads multi-account config", () => {
  it("configures both the primary and purchase accounts after consent", async () => {
    vi.resetModules();
    const { setMeasurementConsent } = await import("@/lib/google-ads");

    setMeasurementConsent(true, true);

    const configuredIds = (window.gtag as ReturnType<typeof vi.fn>).mock.calls
      .filter((call) => call[0] === "config")
      .map((call) => call[1]);

    expect(configuredIds).toContain("AW-18168503671");
    expect(configuredIds).toContain("AW-18318314053");
  });

  it("does not configure Ads destinations twice after the head bootstrap", async () => {
    vi.resetModules();
    window.nstGoogleConsentDefaultSet = true;
    window.nstGoogleTagConfigured = [
      "G-2QX2CWQ2P7",
      "AW-18168503671",
      "AW-18318314053",
      "AW-18375232449",
    ];
    const { setMeasurementConsent } = await import("@/lib/google-ads");

    setMeasurementConsent(true, true);

    const configCalls = (window.gtag as ReturnType<typeof vi.fn>).mock.calls.filter(
      (call) => call[0] === "config",
    );
    expect(configCalls).toHaveLength(0);
  });
});
