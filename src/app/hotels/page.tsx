import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { HotelsOverviewTemplate } from "@/components/marketing/hotel-page-template";
import { HOTELS_PATH } from "@/content/seo/hotels";

const title = "Sydney Hotel Taxi & Airport Transfers | Northern Silver Taxi";
const description = "Browse Sydney hotel taxi guides for verified addresses, pickup advice and airport transfer bookings in the CBD, Darling Harbour, Mascot, Parramatta and beyond.";

export const metadata: Metadata = pageMetadata(HOTELS_PATH, title, description);

export default function HotelsPage() {
  return <HotelsOverviewTemplate />;
}
