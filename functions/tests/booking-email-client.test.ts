import { describe, expect, it, vi } from "vitest";
import { createBookingEmailClientResolver } from "../src/booking-email-client.js";

function setup(veloraKey: () => string | Promise<string> = async () => "velora-key") {
  const readVeloraKey = vi.fn(veloraKey);
  const resolve = createBookingEmailClientResolver({
    readSharedKey: () => "shared-key",
    readAirportTaxiKey: () => "airport-key",
    readVeloraKey,
    createClient: (apiKey) => ({ apiKey }),
  });
  return { resolve, readVeloraKey };
}

describe("booking email client resolver", () => {
  it("keeps each website on its own Resend key", async () => {
    const { resolve } = setup();

    await expect(resolve("velora")).resolves.toEqual({ apiKey: "velora-key" });
    await expect(resolve("airport_taxi")).resolves.toEqual({ apiKey: "airport-key" });
    await expect(resolve("northern_silver_taxi")).resolves.toEqual({ apiKey: "shared-key" });
    await expect(resolve(undefined)).resolves.toEqual({ apiKey: "shared-key" });
  });

  it("reads the Velora key once and reuses the client", async () => {
    const { resolve, readVeloraKey } = setup();

    const [first, second] = await Promise.all([resolve("velora"), resolve("velora")]);
    expect(first).toBe(second);
    expect(readVeloraKey).toHaveBeenCalledTimes(1);
  });

  it("retries a failed key read on the next email", async () => {
    const { resolve, readVeloraKey } = setup();
    readVeloraKey.mockRejectedValueOnce(new Error("permission denied"));

    await expect(resolve("velora")).rejects.toThrow("permission denied");
    await expect(resolve("velora")).resolves.toEqual({ apiKey: "velora-key" });
    expect(readVeloraKey).toHaveBeenCalledTimes(2);
  });

  it("rejects an empty key", async () => {
    const { resolve } = setup(() => "  ");

    await expect(resolve("velora")).rejects.toThrow("Velora Resend API key is not configured.");
  });
});
