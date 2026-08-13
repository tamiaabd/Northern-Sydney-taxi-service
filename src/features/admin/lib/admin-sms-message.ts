import {
  parseSydneyDateTimeLocal,
  toSydneyDateTimeLocalValue,
} from "@/features/booking/lib/fare-config";
import type { BookingType } from "@/features/booking/types/booking";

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

export function buildAdminBookingSmsMessage({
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
  fareCents,
  taxiNumber,
  instructions,
}: AdminSmsMessageInput) {
  const safeName = truncateSmsValue(name, FIELD_LIMITS.name);
  const safePickup = truncateSmsValue(pickup, FIELD_LIMITS.pickup);
  const safeVehicle = truncateSmsValue(vehicle, FIELD_LIMITS.vehicle);
  const safeTaxiNumber = truncateSmsValue(taxiNumber, FIELD_LIMITS.taxiNumber);
  const instructionLimit =
    destinations.length > 1
      ? FIELD_LIMITS.multiDestinationInstructions
      : FIELD_LIMITS.instructions;
  const safeInstructions = truncateSmsValue(instructions, instructionLimit);
  const destinationLine = buildDestinationLine(destinations);
  const instructionLine = safeInstructions ? `\n📝 Instructions: ${safeInstructions}` : "";
  const taxiLine = safeTaxiNumber
    ? `🚖 Taxi: ${safeTaxiNumber}. Driver will contact you.`
    : "🚖 A taxi has been assigned. Driver will contact you.";

  return `Dear ${safeName},

✅ Booking confirmed.

📍 Pickup: ${safePickup}
${destinationLine}
📅 Pickup time: ${formatAdminSmsPickupTime(bookingType, scheduledAt)}
👥 Passengers: ${passengerCount}
🧳 Luggage: ${luggage}
🚕 Vehicle: ${safeVehicle}
🔁 Trip: ${isReturn ? "Return" : "One way"}
💳 Payment: ${PAYMENT_TYPE_LABELS[paymentType]}
💲 Fare: ${formatSmsFare(fareCents)}${instructionLine}

${taxiLine}

📞 1300 046 956
📱 Reply to this message
📧 book@northernsilvertaxisydney.com.au
🌐 northernsilvertaxisydney.com.au

Thank you for choosing Northern Silver Taxi Sydney. We look forward to serving you again.`;
}
