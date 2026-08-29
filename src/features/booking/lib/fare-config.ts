export const FARE_CONFIG_COLLECTION = "settings";
export const FARE_CONFIG_DOCUMENT_ID = "fare";

export const DEFAULT_FARE_MULTIPLIER = 1;
export const MIN_FARE_MULTIPLIER = 0.5;
export const MAX_FARE_MULTIPLIER = 1.5;
export const FARE_MULTIPLIER_STEP = 0.05;
export const DEFAULT_ONLINE_PAYMENT_SURCHARGE_ENABLED = true;
export const DEFAULT_ONLINE_PAYMENT_SURCHARGE_PERCENT = 5;
export const MIN_ONLINE_PAYMENT_SURCHARGE_PERCENT = 0;
export const MAX_ONLINE_PAYMENT_SURCHARGE_PERCENT = 5;
export const ONLINE_PAYMENT_SURCHARGE_PERCENT_STEP = 0.1;

export const DEFAULT_STANDARD_MINIMUM_FARE = 38;
export const DEFAULT_AIRPORT_PICKUP_MINIMUM_FARE = 45;
export const DEFAULT_AIRPORT_DROPOFF_MINIMUM_FARE = 40;
export const MIN_MINIMUM_FARE = 0;
export const MAX_MINIMUM_FARE = 1_000;

export const DEFAULT_EVENING_PRICING_ENABLED = true;
export const DEFAULT_EVENING_SURCHARGE_PERCENT = 20;
export const MIN_EVENING_SURCHARGE_PERCENT = 0;
export const MAX_EVENING_SURCHARGE_PERCENT = 100;
export const EVENING_SURCHARGE_PERCENT_STEP = 5;
export const DEFAULT_EVENING_START_TIME = "18:00";
export const DEFAULT_EVENING_END_TIME = "06:00";
export const PRICING_TIME_ZONE = "Australia/Sydney";

export const DEFAULT_AIRPORT_PICKUP_TOLL = 6.25;
export const MIN_AIRPORT_PICKUP_TOLL = 0;
export const MAX_AIRPORT_PICKUP_TOLL = 100;

export interface FareConfig {
  under12FareMultiplier: number;
  over20FareMultiplier: number;
  over35FareMultiplier: number;
  over60FareMultiplier: number;
  standardMinimumFare: number;
  airportPickupMinimumFare: number;
  airportDropoffMinimumFare: number;
  eveningPricingEnabled: boolean;
  eveningSurchargePercent: number;
  eveningStartTime: string;
  eveningEndTime: string;
  airportPickupToll: number;
  onlinePaymentSurchargeEnabled: boolean;
  onlinePaymentSurchargePercent: number;
}

export const DEFAULT_FARE_CONFIG: FareConfig = {
  under12FareMultiplier: DEFAULT_FARE_MULTIPLIER,
  over20FareMultiplier: DEFAULT_FARE_MULTIPLIER,
  over35FareMultiplier: DEFAULT_FARE_MULTIPLIER,
  over60FareMultiplier: DEFAULT_FARE_MULTIPLIER,
  standardMinimumFare: DEFAULT_STANDARD_MINIMUM_FARE,
  airportPickupMinimumFare: DEFAULT_AIRPORT_PICKUP_MINIMUM_FARE,
  airportDropoffMinimumFare: DEFAULT_AIRPORT_DROPOFF_MINIMUM_FARE,
  eveningPricingEnabled: DEFAULT_EVENING_PRICING_ENABLED,
  eveningSurchargePercent: DEFAULT_EVENING_SURCHARGE_PERCENT,
  eveningStartTime: DEFAULT_EVENING_START_TIME,
  eveningEndTime: DEFAULT_EVENING_END_TIME,
  airportPickupToll: DEFAULT_AIRPORT_PICKUP_TOLL,
  onlinePaymentSurchargeEnabled: DEFAULT_ONLINE_PAYMENT_SURCHARGE_ENABLED,
  onlinePaymentSurchargePercent: DEFAULT_ONLINE_PAYMENT_SURCHARGE_PERCENT,
};

// Clamp any stored/dragged value into the supported range, defaulting to no change.
export function normalizeFareMultiplier(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);

  if (!Number.isFinite(numeric)) {
    return DEFAULT_FARE_MULTIPLIER;
  }

  return Math.min(MAX_FARE_MULTIPLIER, Math.max(MIN_FARE_MULTIPLIER, numeric));
}

export function normalizeMinimumFare(value: unknown, fallback: number): number {
  const numeric = typeof value === "number" ? value : Number(value);

  if (!Number.isFinite(numeric)) {
    return fallback;
  }

  return (
    Math.round(Math.min(MAX_MINIMUM_FARE, Math.max(MIN_MINIMUM_FARE, numeric)) * 100) /
    100
  );
}

export function normalizeEveningSurchargePercent(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);

  if (!Number.isFinite(numeric)) {
    return DEFAULT_EVENING_SURCHARGE_PERCENT;
  }

  return Math.round(
    Math.min(
      MAX_EVENING_SURCHARGE_PERCENT,
      Math.max(MIN_EVENING_SURCHARGE_PERCENT, numeric),
    ),
  );
}

export function normalizeAirportPickupToll(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);

  if (!Number.isFinite(numeric)) {
    return DEFAULT_AIRPORT_PICKUP_TOLL;
  }

  return Math.round(
    Math.min(MAX_AIRPORT_PICKUP_TOLL, Math.max(MIN_AIRPORT_PICKUP_TOLL, numeric)) * 100,
  ) / 100;
}

export function normalizeOnlinePaymentSurchargePercent(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_ONLINE_PAYMENT_SURCHARGE_PERCENT;

  return Math.round(
    Math.min(
      MAX_ONLINE_PAYMENT_SURCHARGE_PERCENT,
      Math.max(MIN_ONLINE_PAYMENT_SURCHARGE_PERCENT, numeric),
    ) * 10,
  ) / 10;
}

export function isValidFareTime(value: unknown): value is string {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function normalizeFareTime(value: unknown, fallback: string): string {
  return isValidFareTime(value) ? value : fallback;
}

export function normalizeFareConfig(value: Record<string, unknown> | undefined): FareConfig {
  const legacyFareMultiplier = normalizeFareMultiplier(value?.fareMultiplier);
  const eveningPricingEnabled =
    typeof value?.eveningPricingEnabled === "boolean"
      ? value.eveningPricingEnabled
      : DEFAULT_EVENING_PRICING_ENABLED;
  let eveningStartTime = normalizeFareTime(
    value?.eveningStartTime,
    DEFAULT_EVENING_START_TIME,
  );
  let eveningEndTime = normalizeFareTime(value?.eveningEndTime, DEFAULT_EVENING_END_TIME);

  // An enabled zero-length window is invalid. Treat legacy/corrupt data as the safe default.
  if (eveningPricingEnabled && eveningStartTime === eveningEndTime) {
    eveningStartTime = DEFAULT_EVENING_START_TIME;
    eveningEndTime = DEFAULT_EVENING_END_TIME;
  }

  return {
    // The new short-trip band defaults independently to no adjustment.
    under12FareMultiplier: normalizeFareMultiplier(value?.under12FareMultiplier),
    // Each missing new band independently inherits the legacy global multiplier.
    over20FareMultiplier: normalizeFareMultiplier(
      value?.over20FareMultiplier ?? legacyFareMultiplier,
    ),
    over35FareMultiplier: normalizeFareMultiplier(
      value?.over35FareMultiplier ?? legacyFareMultiplier,
    ),
    over60FareMultiplier: normalizeFareMultiplier(
      value?.over60FareMultiplier ?? legacyFareMultiplier,
    ),
    standardMinimumFare: normalizeMinimumFare(
      value?.standardMinimumFare,
      DEFAULT_STANDARD_MINIMUM_FARE,
    ),
    airportPickupMinimumFare: normalizeMinimumFare(
      value?.airportPickupMinimumFare,
      DEFAULT_AIRPORT_PICKUP_MINIMUM_FARE,
    ),
    airportDropoffMinimumFare: normalizeMinimumFare(
      value?.airportDropoffMinimumFare,
      DEFAULT_AIRPORT_DROPOFF_MINIMUM_FARE,
    ),
    eveningPricingEnabled,
    eveningSurchargePercent: normalizeEveningSurchargePercent(
      value?.eveningSurchargePercent,
    ),
    eveningStartTime,
    eveningEndTime,
    airportPickupToll: normalizeAirportPickupToll(value?.airportPickupToll),
    onlinePaymentSurchargeEnabled:
      typeof value?.onlinePaymentSurchargeEnabled === "boolean"
        ? value.onlinePaymentSurchargeEnabled
        : DEFAULT_ONLINE_PAYMENT_SURCHARGE_ENABLED,
    onlinePaymentSurchargePercent: normalizeOnlinePaymentSurchargePercent(
      value?.onlinePaymentSurchargePercent,
    ),
  };
}

export function fareTimeToMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

export function isMinuteInFareWindow(
  minuteOfDay: number,
  startTime: string,
  endTime: string,
): boolean {
  const start = fareTimeToMinutes(startTime);
  const end = fareTimeToMinutes(endTime);

  if (start < end) {
    return minuteOfDay >= start && minuteOfDay < end;
  }

  return minuteOfDay >= start || minuteOfDay < end;
}

export function getSydneyMinuteOfDay(date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: PRICING_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hours = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minutes = Number(parts.find((part) => part.type === "minute")?.value ?? 0);

  return hours * 60 + minutes;
}

export function getScheduledMinuteOfDay(scheduledAt: string): number | null {
  const match = scheduledAt.match(/T([01]\d|2[0-3]):([0-5]\d)/);

  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function getSydneyDateTimeParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: PRICING_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

export function toSydneyDateTimeLocalValue(date: Date): string {
  const parts = getSydneyDateTimeParts(date);
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

// Converts a timezone-less datetime-local value into the matching Sydney instant.
// Iteration through Intl's DST-aware wall clock also rejects skipped DST times.
export function parseSydneyDateTimeLocal(value: string): Date | null {
  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)$/,
  );

  if (!match) {
    return null;
  }

  const [, year, month, day, hour, minute] = match;
  const targetWallTime = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
  );
  let instant = targetWallTime;

  for (let iteration = 0; iteration < 3; iteration += 1) {
    const parts = getSydneyDateTimeParts(new Date(instant));
    const currentWallTime = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
    );
    instant += targetWallTime - currentWallTime;
  }

  const result = new Date(instant);
  return toSydneyDateTimeLocalValue(result) === value ? result : null;
}

export function isEveningFareActive(
  config: FareConfig,
  bookingType: "now" | "later",
  scheduledAt: string,
  now = new Date(),
): boolean {
  if (!config.eveningPricingEnabled) {
    return false;
  }

  const minuteOfDay =
    bookingType === "later" ? getScheduledMinuteOfDay(scheduledAt) : getSydneyMinuteOfDay(now);

  return (
    minuteOfDay !== null &&
    isMinuteInFareWindow(minuteOfDay, config.eveningStartTime, config.eveningEndTime)
  );
}
