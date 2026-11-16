import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { notFound } from "next/navigation";
import {
  RegionPageTemplate,
  SuburbPageTemplate,
} from "@/components/marketing/location-page-template";
import {
  LOCATION_PAGES,
  getLocationPage,
  locationPath,
  suburbMetaTitle,
} from "@/content/seo/locations";

// Static export: every area page is prerendered and unknown slugs 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return LOCATION_PAGES.map((page) => ({ slug: page.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = getLocationPage((await params).slug);
  if (!page) return {};

  const title = page.kind === "suburb" ? suburbMetaTitle(page) : page.metaTitle;
  const path = locationPath(page.slug);

  return pageMetadata(path, title, page.metaDescription);
}

export default async function LocationPage({ params }: Props) {
  const page = getLocationPage((await params).slug);
  if (!page) notFound();

  return page.kind === "suburb" ? (
    <SuburbPageTemplate page={page} />
  ) : (
    <RegionPageTemplate page={page} />
  );
}
