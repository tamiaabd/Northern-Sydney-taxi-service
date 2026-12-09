import type { Metadata } from "next";
import { businessInfo } from "@/features/company-content/business-info";

export const SITE_URL = `https://${businessInfo.domain}`;

/** Set a canonical on each page, never on the shared layout where it is inherited. */
export function pageMetadata(path: string, title: string, description: string, photo?: { src: string; alt: string }): Metadata {
  const url = new URL(path, `${SITE_URL}/`).href;
  const images = photo ? [{ url: SITE_URL + photo.src, alt: photo.alt }]
    : [{ url: `${SITE_URL}/images/nst-og-share-card.webp`, width: 1200, height: 630, alt: businessInfo.name }];
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: businessInfo.name, type: "website", locale: "en_AU", images },
    twitter: { card: "summary_large_image", title, description, images: images.map((image) => image.url) },
  };
}
