import { describe, expect, it } from "vitest";
import {
  isIncompleteAustralianNumber,
  normalizePhoneNumber,
  removeDuplicateCallingCode,
} from "./phone-number";

describe("removeDuplicateCallingCode", () => {
  it("keeps the calling code once when autofill lands after the prefilled code", () => {
    expect(removeDuplicateCallingCode("+61 +61 412 345 678")).toBe("+61 412 345 678");
    expect(removeDuplicateCallingCode("+61 +61412345678")).toBe("+61412345678");
    expect(removeDuplicateCallingCode("+61 61412345678")).toBe("+61 412345678");
    expect(removeDuplicateCallingCode("+61 0061 412 345 678")).toBe("+61 412345678");
    expect(removeDuplicateCallingCode("+61 +44 7911 123456")).toBe("+44 7911 123456");
  });

  it("removes invisible iOS formatting characters", () => {
    expect(removeDuplicateCallingCode("+61 ‪+61 412 345 678‬")).toBe(
      "+61 412 345 678",
    );
  });

  it("leaves genuine numbers unchanged", () => {
    expect(removeDuplicateCallingCode("+61 412 345 678")).toBe("+61 412 345 678");
    expect(removeDuplicateCallingCode("0412 345 678")).toBe("0412 345 678");
    expect(removeDuplicateCallingCode("+61 4")).toBe("+61 4");
    expect(removeDuplicateCallingCode("+61 6")).toBe("+61 6");
  });
});

describe("normalizePhoneNumber with autofilled duplicates", () => {
  it.each([
    "+61 +61 412 345 678",
    "+61 61412345678",
    "+61 0061 412 345 678",
    "+61 0412 345 678",
    "+61 ‪+61 412 345 678‬",
  ])("normalizes %s to a valid Australian number", (value) => {
    expect(normalizePhoneNumber(value, "AU")).toMatchObject({
      status: "valid",
      countryIso: "AU",
      e164: "+61412345678",
    });
  });
});

describe("isIncompleteAustralianNumber", () => {
  it("flags Australian numbers with a missing or extra digit", () => {
    expect(isIncompleteAustralianNumber("+6147196526", "AU")).toBe(true);
    expect(isIncompleteAustralianNumber("0412 345 67", "AU")).toBe(true);
    expect(isIncompleteAustralianNumber("+61 0412 345 6789", undefined)).toBe(true);
  });

  it("accepts complete, service and overseas numbers", () => {
    expect(isIncompleteAustralianNumber("+61 412 345 678", "AU")).toBe(false);
    expect(isIncompleteAustralianNumber("+61 +61 412 345 678", "AU")).toBe(false);
    expect(isIncompleteAustralianNumber("0412 345 678", "AU")).toBe(false);
    expect(isIncompleteAustralianNumber("412345678", "AU")).toBe(false);
    expect(isIncompleteAustralianNumber("131 008", "AU")).toBe(false);
    expect(isIncompleteAustralianNumber("+44 7911 123456", "AU")).toBe(false);
    expect(isIncompleteAustralianNumber("7911 1234", "GB")).toBe(false);
  });
});
