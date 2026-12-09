import Link from "next/link";
import { notFound } from "next/navigation";
import type { Crumb } from "@/components/marketing/breadcrumbs";
import { ImageHero } from "@/components/marketing/image-hero";
import { breadcrumbJsonLd, JsonLd } from "@/components/marketing/json-ld";
import { LandingLayout } from "@/components/marketing/landing-layout";
import { DESTINATION_COLLECTIONS, getDestinationCollectionSlug } from "@/content/seo/destination-collections";
import { getGuidePhoto } from "@/content/seo/guide-photos";
import {
  DESTINATION_CATEGORIES,
  DESTINATION_CATEGORY_SLUGS,
  DESTINATION_GUIDES,
  DESTINATIONS_PATH,
  destinationCategoryPath,
  destinationPath,
  getDestinationCategory,
} from "@/content/seo/destinations";
import { pageMetadata, SITE_URL } from "@/lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return DESTINATION_CATEGORY_SLUGS.map((slug) => ({ slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const slug = getDestinationCategory((await params).slug);
  if (!slug) notFound();

  const { name, description } = DESTINATION_CATEGORIES[slug];
  const collectionSlug = getDestinationCollectionSlug(slug);
  if (collectionSlug && slug !== "day-trips" && slug !== "events") {
    const collection = DESTINATION_COLLECTIONS[collectionSlug];
    const title = `${collection.title} | Northern Silver Taxi`;
    return pageMetadata(destinationCategoryPath(slug), title.length <= 65 ? title : collection.title, collection.description, getGuidePhoto(collection.photoKey));
  }
  return pageMetadata(destinationCategoryPath(slug), `${name} Taxi Guides | Northern Silver Taxi`, description);
}

export default async function DestinationCategoryPage({ params }: Props) {
  const slug = getDestinationCategory((await params).slug);
  if (!slug) notFound();

  const { name, description } = DESTINATION_CATEGORIES[slug];
  const collectionSlug = getDestinationCollectionSlug(slug);
  const collection = collectionSlug ? DESTINATION_COLLECTIONS[collectionSlug] : undefined;
  const legacy = slug === "events" || slug === "day-trips";
  const listed = collection?.entries.filter((entry) => !("notice" in entry));
  const notices = collection?.entries.filter((entry) => "notice" in entry);
  const otherGuides = DESTINATION_GUIDES.filter((guide) => guide.category === slug && !listed?.some((entry) => entry.slug === guide.slug));
  const trail: Crumb[] = [
    { label: "Home", href: "/" },
    { label: "Destinations", href: DESTINATIONS_PATH },
    { label: name },
  ];

  return (
    <LandingLayout
      hero={
        <ImageHero
          image="nst-areas-sydney-map-aerial"
          photo={collection && getGuidePhoto(collection.photoKey)}
          eyebrow="Sydney destinations"
          title={collection && !legacy ? collection.heading : `Taxi Pickup Guides for ${name}`}
          description={description}
        />
      }
      trail={trail}
    >
      <JsonLd data={breadcrumbJsonLd(trail, destinationCategoryPath(slug))} />
      {collection && listed && (
        <section aria-labelledby="collection-guides" className="space-y-5">
          <JsonLd data={{
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: collection.name,
            itemListElement: listed.map((entry, index) => ({
              "@type": "ListItem", position: index + 1, name: entry.name, url: SITE_URL + destinationPath(entry.slug),
            })),
          }} />
          <p className="max-w-3xl border-l-4 border-gold bg-white px-5 py-4 leading-7 text-slate-700">{collection.tip}</p>
          <h2 id="collection-guides" className="text-2xl font-bold text-navy">{collection.guideHeading}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {listed.map((entry) => (
              <li key={entry.slug}>
                <Link className="block h-full rounded-xl border border-slate-200 bg-white p-5 hover:border-navy focus-visible:outline-navy" href={destinationPath(entry.slug)}>
                  <span className="block font-bold text-navy underline underline-offset-4">{entry.name}</span>
                  <span className="mt-1 block text-sm leading-6 text-slate-700">{entry.locality}</span>
                  {"meetingPoint" in entry && <span className="mt-2 block text-sm leading-6 text-slate-600">{entry.meetingPoint}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {Boolean(notices?.length) && (
        <section aria-labelledby="destination-updates" className="rounded-2xl bg-slate-100 p-5 sm:p-8">
          <h2 id="destination-updates" className="text-2xl font-bold text-navy">Closures and location updates</h2>
          <ul className="mt-2 divide-y divide-slate-200">
            {notices?.map((entry) => (
              <li key={entry.slug} id={entry.slug} className="scroll-mt-24 space-y-2 py-4">
                <h3 className="font-bold text-navy">{entry.name}</h3>
                <p className="leading-7 text-slate-700">{entry.notice}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
                  {entry.related.map((related) => (
                    <Link key={related} href={destinationPath(related)} className="font-semibold text-navy underline underline-offset-4">
                      {DESTINATION_GUIDES.find((guide) => guide.slug === related)?.name}
                    </Link>
                  ))}
                  <a href={entry.sourceUrl} className="font-semibold text-navy underline underline-offset-4">Source for {entry.name}</a>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {otherGuides.length > 0 && (
      <section aria-label={collection ? "More pickup guides" : name} className="space-y-4">
      {collection && <h2 className="text-2xl font-bold text-navy">More pickup guides</h2>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {otherGuides.map((guide) => (
          <li key={guide.slug} className="rounded-xl border border-slate-200 bg-white p-4">
            <Link href={destinationPath(guide.slug)} className="font-semibold text-navy underline underline-offset-4">
              {guide.name}
            </Link>
            <p className="mt-1 text-sm text-slate-600">{guide.locality}</p>
          </li>
        ))}
      </ul>
      </section>
      )}
    </LandingLayout>
  );
}
