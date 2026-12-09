import data from "./destination-collections.json";

export type DestinationCollectionSlug = keyof typeof data;

type EntryLabel = { slug: string; name: string; locality: string };
type DestinationListing = EntryLabel & {
  meetingPoint: string;
  pickup: string;
  sourceUrl: string;
  regional?: boolean;
  photoKey?: string;
  searchName?: string;
};
type DestinationNotice = EntryLabel & { notice: string; sourceUrl: string; related: string[] };
type DestinationReference = EntryLabel & { fromCategory: string };

type DestinationCollection = {
  name: string;
  title: string;
  heading: string;
  description: string;
  tip: string;
  photoKey: string;
  guideHeading: string;
  entries: (DestinationListing | DestinationNotice | DestinationReference)[];
};

export const DESTINATION_COLLECTIONS: Record<DestinationCollectionSlug, DestinationCollection> = data;
export const DESTINATION_COLLECTION_SLUGS = Object.keys(data) as DestinationCollectionSlug[];

export function getDestinationCollectionSlug(slug: string) {
  return DESTINATION_COLLECTION_SLUGS.find((candidate) => candidate === slug);
}

export const COLLECTION_GUIDES = DESTINATION_COLLECTION_SLUGS.flatMap((category) => {
  const collection = DESTINATION_COLLECTIONS[category];
  const entries = collection.entries.filter((entry): entry is DestinationListing => "pickup" in entry);
  return entries.map((entry) => ({
    ...entry,
    category,
    regional: entry.regional ?? (category === "day-trips" && entry.slug !== "royal-national-park"),
    photoKey: entry.photoKey ?? collection.photoKey,
    related: collection.entries
      .filter((other) => !("notice" in other) && other.slug !== entry.slug && other.locality === entry.locality)
      .slice(0, 3)
      .map((other) => other.slug),
  }));
});
