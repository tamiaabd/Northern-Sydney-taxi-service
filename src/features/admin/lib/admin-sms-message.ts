import {
  parseSydneyDateTimeLocal,
  toSydneyDateTimeLocalValue,
} from "@/features/booking/lib/fare-config";
import type { BookingType } from "@/features/booking/types/booking";
import { getWebsiteLabel, type WebsiteId } from "@/features/websites/websites";

export const MAX_SMS_MESSAGE_LENGTH = 640;
export const ADMIN_SMS_SCHEDULE_MAX_DAYS = 90;

const ADMIN_SMS_SCHEDULE_MAX_MS =
  ADMIN_SMS_SCHEDULE_MAX_DAYS * 24 * 60 * 60 * 1000;

const FIELD_LIMITS = {
  name: 30,
  pickup: 45,
  destination: 45,
  destinationRoute: 36,
  vehicle: 24,
  taxiNumber: 15,
  instructions: 35,
  multiDestinationInstructions: 20,
} as const;

export interface AdminSmsMessageInput {
  websiteId: WebsiteId;
  name: string;
  pickup: string;
  destinations: string[];
  bookingType: BookingType;
  scheduledAt: string;
  passengerCount: number;
  luggage: number;
  paymentType: "cash" | "card" | "cabcharge";
  vehicle: string;
  isReturn: boolean;
  /** Sydney datetime-local of the return pickup; only used when isReturn. */
  returnScheduledAt?: string;
  fareCents: number | null;
  taxiNumber: string;
  instructions: string;
}

const PAYMENT_TYPE_LABELS: Record<AdminSmsMessageInput["paymentType"], string> = {
  cash: "Cash",
  card: "Card",
  cabcharge: "Cabcharge",
};

export function getAdminSmsScheduleBounds(now = new Date()) {
  return {
    minScheduledAt: toSydneyDateTimeLocalValue(now),
    maxScheduledAt: toSydneyDateTimeLocalValue(
      new Date(now.getTime() + ADMIN_SMS_SCHEDULE_MAX_MS),
    ),
  };
}

export function getAdminSmsScheduleError(
  bookingType: BookingType,
  scheduledAt: string,
  now = new Date(),
) {
  if (bookingType === "now") {
    return null;
  }

  if (!scheduledAt) {
    return "Choose a pickup date and time.";
  }

  if (!parseSydneyDateTimeLocal(scheduledAt)) {
    return "Enter a valid pickup date and time.";
  }

  const { minScheduledAt, maxScheduledAt } = getAdminSmsScheduleBounds(now);

  if (scheduledAt < minScheduledAt) {
    return "Pickup time can't be in the past.";
  }

  if (scheduledAt > maxScheduledAt) {
    return `Pickup time must be within ${ADMIN_SMS_SCHEDULE_MAX_DAYS} days.`;
  }

  return null;
}

/**
 * A return call booking becomes a separate return job, so it needs its own
 * pickup time: after the outbound pickup and within the booking window.
 */
export function getAdminReturnScheduleError(
  bookingType: BookingType,
  scheduledAt: string,
  returnScheduledAt: string,
  now = new Date(),
) {
  if (!returnScheduledAt) {
    return "Choose the return date and time.";
  }

  if (!parseSydneyDateTimeLocal(returnScheduledAt)) {
    return "Enter a valid return date and time.";
  }

  const { minScheduledAt, maxScheduledAt } = getAdminSmsScheduleBounds(now);
  const outboundAt = bookingType === "later" && scheduledAt ? scheduledAt : minScheduledAt;

  if (returnScheduledAt <= outboundAt) {
    return "Return time must be after the outbound pickup.";
  }

  if (returnScheduledAt > maxScheduledAt) {
    return `Return time must be within ${ADMIN_SMS_SCHEDULE_MAX_DAYS} days.`;
  }

  return null;
}

/**
 * One-way fare of each job when a return total is split into outbound and
 * return jobs. Mirrors splitReturnFareCents in functions/src/return-jobs.ts:
 * the outbound job takes the odd cent.
 */
export function splitReturnFareCents(totalCents: number) {
  const returnCents = Math.floor(totalCents / 2);
  return { outboundCents: totalCents - returnCents, returnCents };
}

function formatTripSummary(isReturn: boolean, returnScheduledAt: string | undefined) {
  if (!isReturn) return "One way";
  return returnScheduledAt ? `Return, back ${returnScheduledAt.replace("T", " ")}` : "Return";
}

export function formatAdminSmsPickupTime(
  bookingType: BookingType,
  scheduledAt: string,
) {
  if (bookingType === "now") {
    return "Book for now";
  }

  return scheduledAt ? `${scheduledAt.replace("T", " ")} (Sydney time)` : "Not provided";
}

export function truncateSmsValue(value: string, maxLength: number) {
  const trimmed = value.trim();

  if (trimmed.length <= maxLength) {
    return trimmed;
  }

  return `${trimmed.slice(0, maxLength - 1)}…`;
}

export function formatSmsFare(fareCents: number | null) {
  if (fareCents === null || !Number.isFinite(fareCents) || fareCents <= 0) {
    return "$0.00 AUD";
  }

  return `$${(fareCents / 100).toFixed(2)} AUD`;
}

export function toggleReturnFareCents(fareCents: number | null, nextIsReturn: boolean) {
  if (fareCents === null) {
    return null;
  }

  return nextIsReturn ? fareCents * 2 : Math.round(fareCents / 2);
}

function buildDestinationLine(destinations: string[]) {
  if (destinations.length <= 1) {
    return `📍 Destination: ${truncateSmsValue(
      destinations[0] ?? "",
      FIELD_LIMITS.destination,
    )}`;
  }

  const separator = " → ";
  const availableCharacters =
    FIELD_LIMITS.destinationRoute - separator.length * (destinations.length - 1);
  const perDestinationLimit = Math.max(4, Math.floor(availableCharacters / destinations.length));
  const route = destinations
    .map((destination) => {
      const shortAddress = destination.split(",")[0]?.trim() || destination;
      return truncateSmsValue(shortAddress, perDestinationLimit);
    })
    .join(separator);

  return `📍 Destinations: ${route}`;
}

// How far the name and instructions may be shortened to keep an over-long
// message (e.g. a return trip with every field at its maximum) within the limit.
const MIN_SQUEEZED_NAME = 12;
const MIN_SQUEEZED_INSTRUCTIONS = 8;
const MAX_SQUEEZE = FIELD_LIMITS.name - MIN_SQUEEZED_NAME;

export function buildAdminBookingSmsMessage(input: AdminSmsMessageInput) {
  let message = composeAdminBookingSmsMessage(input, 0);

  // Messages that already fit are unchanged; only overflow trims the free-text fields.
  for (let squeeze = 1; message.length > MAX_SMS_MESSAGE_LENGTH && squeeze <= MAX_SQUEEZE; squeeze += 1) {
    message = composeAdminBookingSmsMessage(input, squeeze);
  }

  return message;
}

function composeAdminBookingSmsMessage(
  {
    websiteId,
    name,
    pickup,
    destinations,
    bookingType,
    scheduledAt,
    passengerCount,
    luggage,
    paymentType,
    vehicle,
    isReturn,
    returnScheduledAt,
    fareCents,
    taxiNumber,
    instructions,
  }: AdminSmsMessageInput,
  squeeze: number,
) {
  const tripSummary = formatTripSummary(isReturn, returnScheduledAt);
  const safeName = truncateSmsValue(name, Math.max(MIN_SQUEEZED_NAME, FIELD_LIMITS.name - squeeze));
  const safePickup = truncateSmsValue(pickup, FIELD_LIMITS.pickup);
  const safeVehicle = truncateSmsValue(vehicle, FIELD_LIMITS.vehicle);
  const safeTaxiNumber = truncateSmsValue(taxiNumber, FIELD_LIMITS.taxiNumber);
  const instructionLimit = Math.max(
    MIN_SQUEEZED_INSTRUCTIONS,
    (destinations.length > 1
      ? FIELD_LIMITS.multiDestinationInstructions
      : FIELD_LIMITS.instructions) - squeeze,
  );
  const safeInstructions = truncateSmsValue(instructions, instructionLimit);
  const destinationLine = buildDestinationLine(destinations);
  const instructionLine = safeInstructions ? `\n📝 Instructions: ${safeInstructions}` : "";
  const taxiLine = safeTaxiNumber
    ? `🚖 Taxi: ${safeTaxiNumber}. Driver will contact you.`
    : "🚖 Your taxi details will follow. Driver will contact you.";

  if (websiteId === "silver_cab" || websiteId === "airport_taxi") {
    return `Hi ${safeName},

Your ${getWebsiteLabel(websiteId)} booking is confirmed.

Pickup: ${safePickup}
${destinationLine.replace(/^.*Destination/, "Destination")}
Pickup time: ${formatAdminSmsPickupTime(bookingType, scheduledAt)}
Passengers: ${passengerCount}; luggage: ${luggage}
Vehicle: ${safeVehicle}; trip: ${tripSummary}
Payment: ${PAYMENT_TYPE_LABELS[paymentType]}
Fare: ${formatSmsFare(fareCents)}${safeInstructions ? `\nInstructions: ${safeInstructions}` : ""}

${safeTaxiNumber ? `Taxi: ${safeTaxiNumber}. Driver will contact you.` : "Your taxi details will follow. Driver will contact you."}

Need help? Reply or call 1300 046 956.
${getWebsiteLabel(websiteId)}`;
  }

  return `Dear ${safeName},

✅ Booking confirmed.

📍 Pickup: ${safePickup}
${destinationLine}
📅 Pickup time: ${formatAdminSmsPickupTime(bookingType, scheduledAt)}
👥 Passengers: ${passengerCount}
🧳 Luggage: ${luggage}
🚕 Vehicle: ${safeVehicle}
🔁 Trip: ${tripSummary}
💳 Payment: ${PAYMENT_TYPE_LABELS[paymentType]}
💲 Fare: ${formatSmsFare(fareCents)}${instructionLine}

${taxiLine}

📞 1300 046 956
📱 Reply to this message
📧 book@northernsilvertaxisydney.com.au
🌐 northernsilvertaxisydney.com.au

Thank you for choosing Northern Silver Taxi Sydney. We look forward to serving you again.`;
}
