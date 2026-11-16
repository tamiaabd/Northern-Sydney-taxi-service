import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { BookPage } from "@/features/booking/components/book-page";

export const metadata: Metadata = pageMetadata(
  "/book",
  "Book a Sydney Taxi Online | Northern Silver Taxi Sydney",
  "Book a Sydney taxi online in one simple form — airport, local, maxi and wheelchair accessible trips. Pay the driver, pay online by card, or use Cabcharge.",
);

export default function Page() {
  return <BookPage />;
}
