import Link from "next/link";
import type { Crumb } from "@/components/marketing/breadcrumbs";
import { ImageHero } from "@/components/marketing/image-hero";
import { breadcrumbJsonLd, JsonLd } from "@/components/marketing/json-ld";
import { LandingLayout } from "@/components/marketing/landing-layout";
import {
  DESTINATION_CATEGORIES,
  DESTINATION_CATEGORY_SLUGS,
  DESTINATIONS_PATH,
  destinationCategoryPath,
} from "@/content/seo/destinations";
import { pageMetadata } from "@/lib/seo";

const heading = "Sydney Taxi Pickup & Transfer Guides";
const description = "Find where to meet your taxi at Sydney beaches, events, shopping centres, hospitals and terminals. Browse pickup guides by destination.";

export const metadata = pageMetadata(DESTINATIONS_PATH, `${heading} | Northern Silver Taxi`, description);

export default function DestinationDirectoryPage() {
  const trail: Crumb[] = [{ label: "Home", href: "/" }, { label: "Destinations" }];

  return (
    <LandingLayout
      hero={
        <ImageHero image="nst-areas-sydney-map-aerial" eyebrow="Sydney destinations" title={heading} description={description} />
      }
      trail={trail}
    >
      <JsonLd data={breadcrumbJsonLd(trail, DESTINATIONS_PATH)} />
      <ul className="grid gap-4 md:grid-cols-2">
        {DESTINATION_CATEGORY_SLUGS.map((slug) => {
          const category = DESTINATION_CATEGORIES[slug];
          return (
            <li key={slug} className="rounded-xl border border-slate-200 bg-white p-5">
              <h2>
                <Link href={destinationCategoryPath(slug)} className="font-semibold text-navy underline underline-offset-4">
                  {category.name}
                </Link>
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">{category.description}</p>
            </li>
          );
        })}
      </ul>
    </LandingLayout>
  );
}
