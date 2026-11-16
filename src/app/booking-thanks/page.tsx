import type { Metadata } from "next";
import { BookingThanksPage } from "@/features/booking/components/booking-thanks-page";
import { businessInfo } from "@/features/company-content/business-info";

export const metadata: Metadata = {
  title: `Booking request | ${businessInfo.name}`,
  description: `View your ${businessInfo.name} booking request progress, reference, and live dispatch status.`,
  // A per-customer confirmation screen — nothing here should appear in search.
  robots: { index: false, follow: true },
};

export default function Page() {
  return <BookingThanksPage />;
}
