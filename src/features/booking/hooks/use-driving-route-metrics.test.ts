import { describe, expect, it } from "vitest";
import { formatRouteDuration } from "@/features/booking/hooks/use-driving-route-metrics";

describe("formatRouteDuration", () => {
  it("formats minute-only routes", () => {
    expect(formatRouteDuration(60)).toBe("1 min");
    expect(formatRouteDuration(1_500)).toBe("25 mins");
  });

  it("formats routes containing hours", () => {
    expect(formatRouteDuration(3_600)).toBe("1 hr");
    expect(formatRouteDuration(5_400)).toBe("1 hr 30 mins");
    expect(formatRouteDuration(7_260)).toBe("2 hrs 1 min");
  });

  it("rejects invalid durations", () => {
    expect(formatRouteDuration(0)).toBeNull();
    expect(formatRouteDuration(Number.NaN)).toBeNull();
  });
});
