import { getWebsiteConfig, type WebsiteId } from "./websites.js";

/** Resolve trusted server configuration; never accept a customer-supplied URL. */
export function getWebsiteBaseUrl(websiteId: WebsiteId, urls: {
  defaultUrl: string; silverCabUrl: string; airportTaxiUrl: string;
}) {
  const override = websiteId === "airport_taxi"
    ? urls.airportTaxiUrl.trim() || `https://${getWebsiteConfig(websiteId).domain}`
    : websiteId === "silver_cab" ? urls.silverCabUrl.trim() : "";
  return (override || urls.defaultUrl).replace(/\/+$/, "");
}
