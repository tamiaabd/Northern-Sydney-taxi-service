type KeyReader = () => string | Promise<string>;

/**
 * Keep each sender on the credential authorized for its domain.
 * Airport Taxi and Velora send from domains verified in their own Resend
 * accounts; every other (and legacy) website uses the shared key.
 */
export function createBookingEmailClientResolver<T extends object>(options: {
  readSharedKey: KeyReader;
  readAirportTaxiKey: KeyReader;
  readVeloraKey: KeyReader;
  createClient: (apiKey: string) => T;
}) {
  const senders = {
    airport_taxi: { label: "Airport Taxi", readKey: options.readAirportTaxiKey },
    velora: { label: "Velora", readKey: options.readVeloraKey },
    shared: { label: "Shared", readKey: options.readSharedKey },
  } as const;
  const clients = new Map<keyof typeof senders, Promise<T>>();

  async function createSenderClient(senderId: keyof typeof senders) {
    const sender = senders[senderId];
    const apiKey = (await sender.readKey()).trim();
    if (!apiKey) {
      throw new Error(`${sender.label} Resend API key is not configured.`);
    }
    return options.createClient(apiKey);
  }

  return (websiteId: unknown): Promise<T> => {
    const senderId = websiteId === "airport_taxi" || websiteId === "velora" ? websiteId : "shared";
    const cached = clients.get(senderId);
    if (cached) return cached;

    const pending = createSenderClient(senderId);
    clients.set(senderId, pending);
    // A failed key read must not stick: let the next email try again.
    pending.catch(() => clients.delete(senderId));
    return pending;
  };
}
