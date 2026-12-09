import { notFound } from "next/navigation";
import { DestinationGuideTemplate } from "@/components/marketing/destination-guide-template";
import { DESTINATION_GUIDES, destinationPath, getDestinationGuide } from "@/content/seo/destinations";
import { getGuidePhoto } from "@/content/seo/guide-photos";
import { pageMetadata } from "@/lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return DESTINATION_GUIDES.map(({ slug }) => ({ slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const guide = getDestinationGuide((await params).slug);
  if (!guide) notFound();

  return pageMetadata(destinationPath(guide.slug), guide.title, guide.description, guide.collection && guide.photoKey ? getGuidePhoto(guide.photoKey) : undefined);
}

export default async function DestinationPage({ params }: Props) {
  const guide = getDestinationGuide((await params).slug);
  if (!guide) notFound();

  return <DestinationGuideTemplate guide={guide} />;
}
