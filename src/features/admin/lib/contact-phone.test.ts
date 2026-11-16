import { describe, expect, it } from "vitest";
import {
  formatContactPhone,
  getContactDialNumber,
  getCustomerSmsPhone,
  parseManualSmsPhone,
} from "@/features/admin/lib/contact-phone";

describe("formatContactPhone", () => {
  it("joins a verified national number with its calling code", () => {
    expect(formatContactPhone({ countryCode: "+61", phone: "412345678" })).toBe("+61 412345678");
  });

  it("does not repeat a calling code already stored in the phone", () => {
    expect(formatContactPhone({ countryCode: "+61", phone: "+6147196526" })).toBe("+61 47196526");
    expect(formatContactPhone({ countryCode: "+61", phone: "+61 412 345 678" })).toBe(
      "+61 412 345 678",
    );
    expect(formatContactPhone({ countryCode: "+61", phone: "0061 412 345 678" })).toBe(
      "+61 412 345 678",
    );
  });

  it("keeps only the last number when autofill stored the code twice", () => {
    expect(formatContactPhone({ countryCode: "+61", phone: "+61 +61412345678" })).toBe(
      "+61 412345678",
    );
  });

  it("trusts the phone's own calling code when it differs from the stored one", () => {
    expect(formatContactPhone({ countryCode: "+61", phone: "+44 7911 123456" })).toBe(
      "+44 7911 123456",
    );
  });

  it("handles a missing calling code or phone", () => {
    expect(formatContactPhone({ countryCode: "", phone: "0412345678" })).toBe("0412345678");
    expect(formatContactPhone({ countryCode: "+61", phone: "" })).toBe("Contact details not provided");
  });
});

describe("getCustomerSmsPhone", () => {
  it("uses the verified number first", () => {
    expect(getCustomerSmsPhone({ phoneE164: "+61412345678", phone: "garbage", countryCode: "+61" })).toBe("+61412345678");
  });

  it("builds the number from the calling code like the server", () => {
    expect(getCustomerSmsPhone({ phone: "412345678", countryCode: "+61" })).toBe("+61412345678");
    expect(getCustomerSmsPhone({ phone: "+61412345678", countryCode: "+61" })).toBe("+61412345678");
    expect(getCustomerSmsPhone({ phone: "0061412345678" })).toBe("+61412345678");
  });

  it("refuses numbers the server would skip", () => {
    expect(getCustomerSmsPhone({ phone: "12", countryCode: "+61" })).toBeNull();
    expect(getCustomerSmsPhone({ phone: "" })).toBeNull();
    expect(getCustomerSmsPhone({})).toBeNull();
  });
});

describe("getContactDialNumber", () => {
  it("prefers the verified number", () => {
    expect(getContactDialNumber({ phoneE164: "+61412345678", phone: "garbage", countryCode: "+61" })).toBe(
      "+61412345678",
    );
    expect(getContactDialNumber({ phone: "412345678", countryCode: "+61" })).toBe("+61412345678");
  });

  it("falls back to an unverified number as typed, without spaces", () => {
    expect(getContactDialNumber({ phone: "+61 4719 6526", countryCode: "+61" })).toBe("+6147196526");
    expect(getContactDialNumber({ phone: "9000 1111", countryCode: "" })).toBe("90001111");
  });

  it("offers nothing when there is no usable number", () => {
    expect(getContactDialNumber({ phone: "", countryCode: "+61" })).toBeNull();
    expect(getContactDialNumber({ phone: "12", countryCode: "" })).toBeNull();
    expect(getContactDialNumber({})).toBeNull();
  });
});

describe("parseManualSmsPhone", () => {
  it.each([
    "0412345678",
    "0412 345 678",
    "0412-345-678",
    "(04) 1234 5678",
    "412345678",
    "+61412345678",
    "+61 412 345 678",
    "0061 412 345 678",
    "+61 +61 412 345 678",
    "  +61412345678  ",
  ])("reads %s as the same Australian mobile", (value) => {
    expect(parseManualSmsPhone(value)).toBe("+61412345678");
  });

  it("keeps a number with its own country code", () => {
    expect(parseManualSmsPhone("+44 7911 123456")).toBe("+447911123456");
    expect(parseManualSmsPhone("+92 300 1234567")).toBe("+923001234567");
    expect(parseManualSmsPhone("0044 7911 123456")).toBe("+447911123456");
  });

  it("never guesses another country for a number without a code", () => {
    expect(parseManualSmsPhone("07911 123456")).toBeNull();
    expect(parseManualSmsPhone("0300 1234567")).toBeNull();
  });

  it.each(["", "   ", "0412", "0412 345 67", "0412 345 6789", "+61 412 345", "+44 7911 12345", "call me", "+"])(
    "refuses %j",
    (value) => {
      expect(parseManualSmsPhone(value)).toBeNull();
    },
  );
});
