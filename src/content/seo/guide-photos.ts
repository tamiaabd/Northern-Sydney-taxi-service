import photos from "@/content/seo/guide-photos.json";

interface PhotoCredit {
  alt: string;
  fileTitle: string;
  author: string;
  source: string;
  license: string;
  licenseUrl: string;
}

export interface GuidePhoto extends PhotoCredit {
  src: string;
}

export function getGuidePhoto(key: string): GuidePhoto | undefined {
  const photo = (photos as Record<string, PhotoCredit>)[key];
  return photo && { ...photo, src: `/images/guides/${key}.webp` };
}
