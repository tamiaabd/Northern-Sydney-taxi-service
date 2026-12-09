import Image from "next/image";
import { SiteImage } from "@/components/marketing/site-image";
import type { SiteImageName } from "@/content/images";
import type { GuidePhoto } from "@/content/seo/guide-photos";

interface ImageHeroProps {
  image: SiteImageName;
  eyebrow: string;
  title: string;
  description: string;
  /** Call / book buttons. Pass a client component — the hero itself stays server-rendered. */
  actions?: React.ReactNode;
  /** Short factual support points shown under the actions. */
  points?: string[];
  photo?: GuidePhoto;
}

/** Licensed guide photography is shown beside the copy with its attribution. */
export function ImageHero({
  image,
  eyebrow,
  title,
  description,
  actions,
  points,
  photo,
}: ImageHeroProps) {
  const copy = (
    <div className="max-w-2xl">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-gold">{eyebrow}</p>
      <h1 className="mt-3 text-3xl font-bold leading-tight text-white sm:text-4xl lg:text-5xl">
        {title}
      </h1>
      <p className="mt-4 text-base leading-7 text-white/80 sm:text-lg">{description}</p>

      {actions && <div className="mt-8">{actions}</div>}

      {points && points.length > 0 && (
        <ul className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-white/75">
          {points.map((point) => (
            <li key={point} className="flex items-center gap-2">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-gold" />
              {point}
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  if (photo) {
    return (
      <section className="bg-navy text-white">
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-[1.05fr_1fr] lg:gap-12 lg:px-8 lg:py-16">
          {copy}
          <figure className="min-w-0">
            <div className="relative aspect-[5/3] overflow-hidden rounded-2xl bg-white/10">
              <Image
                src={photo.src}
                alt={photo.alt}
                fill
                preload
                sizes="(min-width: 1024px) 520px, 100vw"
                className="object-cover"
              />
            </div>
            <figcaption className="mt-2 text-xs leading-5 text-white/75">
              {photo.alt} · <a href={photo.source} title={photo.fileTitle} className="underline underline-offset-2">{photo.author}</a> · {photo.licenseUrl ? (
                <a href={photo.licenseUrl} className="underline underline-offset-2">{photo.license}</a>
              ) : photo.license} · Resized and cropped for display
            </figcaption>
          </figure>
        </div>
      </section>
    );
  }

  return (
    <section className="relative isolate overflow-hidden bg-navy">
      <SiteImage name={image} fill priority sizes="100vw" className="opacity-60" />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-navy via-navy/85 to-navy/50" />
      <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">{copy}</div>
    </section>
  );
}
