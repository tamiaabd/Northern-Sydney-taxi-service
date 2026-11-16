import { SiteImage } from "@/components/marketing/site-image";
import type { SiteImageName } from "@/content/images";

interface ImageHeroProps {
  image: SiteImageName;
  eyebrow: string;
  title: string;
  description: string;
  /** Call / book buttons. Pass a client component — the hero itself stays server-rendered. */
  actions?: React.ReactNode;
  /** Short factual support points shown under the actions. */
  points?: string[];
}

/**
 * Full-bleed landing-page hero: image backdrop, navy scrim, white copy.
 *
 * The scrim is deliberately heavy — hero artwork varies in brightness and the H1
 * has to stay readable over all of it.
 */
export function ImageHero({
  image,
  eyebrow,
  title,
  description,
  actions,
  points,
}: ImageHeroProps) {
  return (
    <section className="relative isolate overflow-hidden bg-navy">
      <SiteImage name={image} fill priority sizes="100vw" className="opacity-60" />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-navy via-navy/85 to-navy/50"
      />

      <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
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
      </div>
    </section>
  );
}
