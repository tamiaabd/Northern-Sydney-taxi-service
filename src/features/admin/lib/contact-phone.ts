import { parsePhoneNumberFromString } from "libphonenumber-js/max";
import { removeDuplicateCallingCode } from "@/features/booking/lib/phone-number";
import type { ContactDetails } from "@/features/booking/types/booking";

/** The number an SMS would go to. Mirrors getBookingSmsPhone on the server. */
export function getCustomerSmsPhone(
  contact: Partial<Pick<ContactDetails, "countryCode" | "phone" | "phoneE164">>,
) {
  const phone = (contact.phone ?? "").trim();
  const rawCandidate =
    phone.startsWith("+") || phone.startsWith("00") ? phone : `${contact.countryCode ?? ""}${phone}`;

  for (const candidate of [contact.phoneE164 ?? "", rawCandidate]) {
    if (!candidate) continue;
    const parsedPhone = parsePhoneNumberFromString(
      candidate.startsWith("00") ? `+${candidate.slice(2)}` : candidate,
    );
    if (parsedPhone?.isValid()) return parsedPhone.number as string;
  }

  return null;
}

/**
 * The number for a tel: or sms: link. Falls back to what the customer typed,
 * because an admin can still try a number the booking form could not verify.
 */
export function getContactDialNumber(
  contact: Partial<Pick<ContactDetails, "countryCode" | "phone" | "phoneE164">>,
) {
  const verified = getCustomerSmsPhone(contact);
  if (verified) return verified;

  const dialable = formatContactPhone({
    countryCode: contact.countryCode ?? "",
    phone: contact.phone ?? "",
  }).replace(/[^\d+]/g, "");

  return dialable.replace(/\D/g, "").length >= 6 ? dialable : null;
}

/**
 * The number a typed SMS should go to. A number with no country code is always
 * read as Australian, so a mistyped one is refused rather than matched to
 * another country.
 */
export function parseManualSmsPhone(value: string) {
  const candidate = removeDuplicateCallingCode(value).trim().replace(/^00/, "+");
  const parsedPhone = parsePhoneNumberFromString(candidate, "AU");
  return parsedPhone?.isValid() ? (parsedPhone.number as string) : null;
}

/**
 * Shows a booking's contact number with its calling code exactly once.
 *
 * Numbers the booking forms could not verify are stored as typed, so the
 * phone field can already start with the calling code ("+6147196526"), or
 * even carry it twice after autofill ("+61 +61 412 345 678").
 */
export function formatContactPhone(contact: Pick<ContactDetails, "countryCode" | "phone">) {
  const countryCode = (contact.countryCode ?? "").trim();
  let phone = (contact.phone ?? "").trim();

  if (!phone) return "Contact details not provided";

  const lastPlus = phone.lastIndexOf("+");
  if (lastPlus > 0) {
    phone = phone.slice(lastPlus);
  }
  if (phone.startsWith("00")) {
    phone = `+${phone.slice(2)}`;
  }

  if (!phone.startsWith("+")) {
    return [countryCode, phone].filter(Boolean).join(" ");
  }

  if (countryCode && phone.startsWith(countryCode)) {
    return [countryCode, phone.slice(countryCode.length).trim()].filter(Boolean).join(" ");
  }

  return phone;
}
