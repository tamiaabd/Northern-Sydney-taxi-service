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

describe("google ads multi-account config", () => {
  it("configures the existing and Northern Silver Ads destinations after consent", async () => {
    vi.resetModules();
    const { setMeasurementConsent } = await import("@/lib/google-ads");

    setMeasurementConsent(true, true);

    const configuredIds = (window.gtag as ReturnType<typeof vi.fn>).mock.calls
      .filter((call) => call[0] === "config")
      .map((call) => call[1]);

    expect(configuredIds).toContain("AW-18168503671");
    expect(configuredIds).not.toContain("AW-18318314053");
    expect(configuredIds).toContain("AW-18460747749");
  });

  it("does not configure Ads destinations twice after the head bootstrap", async () => {
    vi.resetModules();
    window.nstGoogleConsentDefaultSet = true;
    window.nstGoogleTagConfigured = [
      "G-2QX2CWQ2P7",
      "AW-18168503671",
      "AW-18375232449",
      "AW-18460747749",
    ];
    const { setMeasurementConsent } = await import("@/lib/google-ads");

    setMeasurementConsent(true, true);

    const configCalls = (window.gtag as ReturnType<typeof vi.fn>).mock.calls.filter(
      (call) => call[0] === "config",
    );
    expect(configCalls).toHaveLength(0);
  });
});

describe("Northern Silver Taxi website conversions", () => {
  it("sends the primary booking and secondary contact form actions to the Ads account", async () => {
    vi.resetModules();
    const { trackBookingLeadConversion, trackContactFormConversion } = await import("@/lib/google-ads");

    trackBookingLeadConversion();
    trackContactFormConversion();

    expect(conversionCalls()).toContainEqual(["event", "conversion", {
      send_to: "AW-18460747749/rFBXCMOm3fwcEOXP4uJE",
    }]);
    expect(conversionCalls()).toContainEqual(["event", "conversion", {
      send_to: "AW-18460747749/SxGuCKvv1vwcEOXP4uJE",
      value: 1,
      currency: "AUD",
    }]);
  });

});
