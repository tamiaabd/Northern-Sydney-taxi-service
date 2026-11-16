import {
  getCountries,
  getCountryCallingCode,
  isSupportedCountry,
  parsePhoneNumberFromString,
  type CountryCode,
  type PhoneNumber,
} from "libphonenumber-js/max";
import type { ContactDetails } from "@/features/booking/types/booking";

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

export interface CountryCallingCodeOption {
  code: string;
  country: CountryCode;
  flag: string;
  name: string;
  symbol: string;
}

export type PhoneNormalizationResult =
  | {
      status: "valid";
      countryIso: CountryCode;
      countryCode: string;
      phone: string;
      e164: string;
    }
  | {
      status: "country-required";
      countryCode?: string;
      e164?: string;
      possibleCountries?: CountryCode[];
    }
  | { status: "empty" | "invalid" };

function countryFlag(country: CountryCode) {
  return String.fromCodePoint(...country.split("").map((letter) => 127397 + letter.charCodeAt(0)));
}

function countrySymbol(country: CountryCode) {
  return country === "AU" ? "AUS" : country;
}

export const countryCallingCodeOptions: CountryCallingCodeOption[] = getCountries()
  .map((country) => ({
    code: `+${getCountryCallingCode(country)}`,
    country,
    flag: countryFlag(country),
    name: countryNames.of(country) ?? country,
    symbol: countrySymbol(country),
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

export function getCountryCallingCodeValue(country: CountryCode) {
  return `+${getCountryCallingCode(country)}`;
}

export function getSupportedCountry(countryIso: string | undefined) {
  return countryIso && isSupportedCountry(countryIso) ? countryIso : undefined;
}

export function detectInternationalCallingCode(
  value: string,
  selectedCountryIso: string | undefined,
) {
  const compact = value.trim().replace(/[\s()-]/g, "");
  if (!/^(?:\+|00)\d+$/.test(compact)) {
    return null;
  }

  const digits = compact.startsWith("+") ? compact.slice(1) : compact.slice(2);
  const callingCode = Array.from(new Set(countryCallingCodeOptions.map((option) => option.code)))
    .sort((a, b) => b.length - a.length)
    .find((code) => digits.startsWith(code.slice(1)));

  if (!callingCode) {
    return null;
  }

  const matchingCountries = countryCallingCodeOptions.filter(
    (option) => option.code === callingCode,
  );
  const selectedCountry = getSupportedCountry(selectedCountryIso);
  const selectedCountryMatches = matchingCountries.some(
    (option) => option.country === selectedCountry,
  );

  return {
    countryCode: callingCode,
    countryIso:
      matchingCountries.length === 1
        ? matchingCountries[0].country
        : selectedCountryMatches
          ? selectedCountry
          : undefined,
  };
}

export function getPersistedCountry(
  countryIso: string | undefined,
  callingCode = "+61",
): CountryCode {
  if (countryIso && isSupportedCountry(countryIso)) {
    return countryIso;
  }

  if (callingCode === "+61") {
    return "AU";
  }

  return (
    countryCallingCodeOptions.find((option) => option.code === callingCode)?.country ?? "AU"
  );
}

/**
 * iOS autofill and copied numbers can carry invisible direction marks,
 * non-breaking spaces, a full-width plus, or dots between digit groups.
 */
export function stripPhoneFormatting(value: string) {
  return value
    .replace(/[​-‏‪-‮⁠-⁩﻿]/g, "")
    .replace(/[  -   　.]/g, " ")
    .replace(/＋/g, "+");
}

function isValidInternational(compact: string) {
  return Boolean(parsePhoneNumberFromString(compact)?.isValid());
}

/**
 * Browser autofill lands after the prefilled calling code, so the code can
 * appear twice: "+61 +61 412 345 678", "+61 61412345678" or
 * "+61 0061 412 345 678". Keep the number once. A repeat without its own
 * "+" is only dropped when that turns an invalid number into a valid one,
 * so genuine numbers are never changed.
 */
export function removeDuplicateCallingCode(rawValue: string) {
  const formatted = stripPhoneFormatting(rawValue);
  const lastPlus = formatted.lastIndexOf("+");
  const value = lastPlus > 0 ? formatted.slice(lastPlus) : formatted;

  const compact = value.replace(/[\s()-]/g, "");
  const match = /^(\+|00)(\d+)$/.exec(compact);
  if (!match || isValidInternational(`+${match[2]}`)) {
    return value;
  }

  const digits = match[2];
  const callingCodes = Array.from(
    new Set(countryCallingCodeOptions.map((option) => option.code.slice(1))),
  ).filter((code) => digits.startsWith(code));

  for (const code of callingCodes) {
    const rest = digits.slice(code.length);
    for (const repeat of [`00${code}`, code]) {
      if (rest.startsWith(repeat)) {
        const national = rest.slice(repeat.length);
        if (isValidInternational(`+${code}${national}`)) {
          return `+${code} ${national}`;
        }
      }
    }
  }

  return value;
}

function cleanPhoneInput(value: string) {
  const compact = stripPhoneFormatting(value).trim().replace(/[\s()-]/g, "");
  return /^\+?\d+$/.test(compact) ? compact : null;
}

/**
 * Australian landline and mobile numbers are always 9 digits after the
 * trunk "0" (04xx xxx xxx). The generic library length rules also accept
 * short service numbers, so they cannot catch a dropped digit on their own.
 */
export function isIncompleteAustralianNumber(value: string, selectedCountryIso: string | undefined) {
  const cleaned = cleanPhoneInput(removeDuplicateCallingCode(value));
  if (!cleaned) {
    return false;
  }

  let national: string;
  if (cleaned.startsWith("+61")) {
    national = cleaned.slice(3);
  } else if (cleaned.startsWith("0061")) {
    national = cleaned.slice(4);
  } else if (cleaned.startsWith("+") || cleaned.startsWith("00")) {
    return false;
  } else if (getSupportedCountry(selectedCountryIso) === "AU") {
    national = cleaned;
  } else {
    return false;
  }

  national = national.replace(/^0/, "");
  return /^[23478]/.test(national) && national.length !== 9;
}

function validPhone(value: string, country?: CountryCode) {
  const parsed = parsePhoneNumberFromString(value, country);
  return parsed?.isValid() ? parsed : null;
}

function resultFromPhoneNumber(
  phoneNumber: PhoneNumber,
  countryIso: CountryCode,
): PhoneNormalizationResult {
  return {
    status: "valid",
    countryIso,
    countryCode: `+${phoneNumber.countryCallingCode}`,
    phone: phoneNumber.nationalNumber,
    e164: phoneNumber.number,
  };
}

function validPhoneForCountry(value: string, country: CountryCode) {
  const parsed = validPhone(value, country);
  if (!parsed || parsed.countryCallingCode !== getCountryCallingCode(country)) {
    return null;
  }

  if (parsed.country === country || parsed.getPossibleCountries().includes(country)) {
    return parsed;
  }

  return null;
}

function normalizeInternationalNumber(
  value: string,
  selectedCountry: CountryCode | undefined,
): PhoneNormalizationResult {
  const parsed = validPhone(value);
  if (!parsed) {
    return { status: "invalid" };
  }

  if (parsed.country) {
    return resultFromPhoneNumber(parsed, parsed.country);
  }

  const possibleCountries = parsed.getPossibleCountries();
  if (
    selectedCountry &&
    getCountryCallingCode(selectedCountry) === parsed.countryCallingCode &&
    possibleCountries.includes(selectedCountry)
  ) {
    return resultFromPhoneNumber(parsed, selectedCountry);
  }

  return {
    status: "country-required",
    countryCode: `+${parsed.countryCallingCode}`,
    e164: parsed.number,
    possibleCountries,
  };
}

export function normalizePhoneNumber(
  value: string,
  selectedCountryIso: string | undefined,
): PhoneNormalizationResult {
  if (!value.trim()) {
    return { status: "empty" };
  }

  const cleaned = cleanPhoneInput(removeDuplicateCallingCode(value));
  if (!cleaned) {
    return { status: "invalid" };
  }

  const selectedCountry = getSupportedCountry(selectedCountryIso);

  if (cleaned.startsWith("+")) {
    return normalizeInternationalNumber(cleaned, selectedCountry);
  }

  if (cleaned.startsWith("00")) {
    return normalizeInternationalNumber(`+${cleaned.slice(2)}`, selectedCountry);
  }

  if (selectedCountry) {
    const selectedMatch = validPhoneForCountry(cleaned, selectedCountry);
    if (selectedMatch) {
      return resultFromPhoneNumber(selectedMatch, selectedCountry);
    }
  }

  const strongMobileMatches = new Map<CountryCode, PhoneNumber>();

  for (const country of getCountries()) {
    const match = validPhoneForCountry(cleaned, country);
    if (!match) {
      continue;
    }

    const type = match.getType();
    if (type === "MOBILE" || type === "FIXED_LINE_OR_MOBILE") {
      strongMobileMatches.set(country, match);
    }
  }

  if (strongMobileMatches.size === 1) {
    const [country, match] = strongMobileMatches.entries().next().value as [
      CountryCode,
      PhoneNumber,
    ];
    return resultFromPhoneNumber(match, country);
  }

  return { status: "country-required" };
}

export function normalizeContactPhone(contact: ContactDetails) {
  return normalizePhoneNumber(contact.phone, contact.countryIso);
}
