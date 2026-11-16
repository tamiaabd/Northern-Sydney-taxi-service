import { BookingApp } from "@/features/booking";
import { SydneyTaxiGuide } from "@/components/marketing/sydney-taxi-guide";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(
  "/",
  "Sydney Taxi Booking & Airport Transfers | Northern Silver Taxi",
  "Book a Sydney taxi online or call 1300 046 956. Airport transfers, local trips, maxi cabs and accessible vehicle requests with Northern Silver Taxi Sydney.",
);

export default function Home() {
  return <BookingApp><SydneyTaxiGuide /></BookingApp>;
}
