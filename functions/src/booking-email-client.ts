/** Keep each sender on the credential authorized for its domain. */
export function createBookingEmailClientResolver<T extends object>(options: {
  readSharedKey: () => string;
  readAirportTaxiKey: () => string;
  createClient: (apiKey: string) => T;
}) {
  let sharedClient: T | undefined;
  let airportTaxiClient: T | undefined;

  return (websiteId: unknown): T => {
    const airportTaxi = websiteId === "airport_taxi";
    const cached = airportTaxi ? airportTaxiClient : sharedClient;
    if (cached) return cached;

    const apiKey = (airportTaxi ? options.readAirportTaxiKey() : options.readSharedKey()).trim();
    if (!apiKey) {
      throw new Error(`${airportTaxi ? "Airport Taxi" : "Shared"} Resend API key is not configured.`);
    }

    const client = options.createClient(apiKey);
    if (airportTaxi) airportTaxiClient = client;
    else sharedClient = client;
    return client;
  };
}
