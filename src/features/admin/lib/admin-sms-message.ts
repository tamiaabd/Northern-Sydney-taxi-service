export const MAX_SMS_MESSAGE_LENGTH = 640;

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
👥 Passengers: ${passengerCount}
🧳 Luggage: ${luggage}
🚕 Vehicle: ${safeVehicle}
🔁 Trip: ${isReturn ? "Return" : "One way"}
💳 Payment: ${PAYMENT_TYPE_LABELS[paymentType]}
💲 Fare: ${formatSmsFare(fareCents)}${instructionLine}

${taxiLine}

Need assistance or booking your next ride?
📞 1300 046 956
📱 Reply to this message
📧 book@northernsilvertaxisydney.com.au
🌐 northernsilvertaxisydney.com.au

Thank you for choosing Northern Silver Taxi Sydney. We look forward to serving you again.`;
}
