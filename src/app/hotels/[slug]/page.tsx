import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { notFound } from "next/navigation";
import { HotelPageTemplate } from "@/components/marketing/hotel-page-template";
import { HOTELS, getHotel, hotelMetaDescription, hotelMetaTitle, hotelPath } from "@/content/seo/hotels";

export const dynamicParams = false;

export function generateStaticParams() {
  return HOTELS.map((hotel) => ({ slug: hotel.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const hotel = getHotel((await params).slug);
  if (!hotel) return {};
  const title = hotelMetaTitle(hotel);
  const description = hotelMetaDescription(hotel);
  const path = hotelPath(hotel.slug);
  return pageMetadata(path, title, description);
}

export default async function HotelPage({ params }: Props) {
  const hotel = getHotel((await params).slug);
  if (!hotel) notFound();
  return <HotelPageTemplate hotel={hotel} />;
}
