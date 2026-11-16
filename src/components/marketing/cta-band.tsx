import { LandingCtaRow } from "@/components/marketing/landing-cta-row";
import { SiteImage } from "@/components/marketing/site-image";
import type { SiteImageName } from "@/content/images";

interface CtaBandProps {
  title: string;
  description: string;
  image?: SiteImageName;
}

/** Closing conversion band. Every landing page ends with one of these. */
export function CtaBand({
  title,
  description,
  image = "nst-home-cta-harbour-night",
}: CtaBandProps) {
  return (
    <section className="relative isolate overflow-hidden bg-navy">
      <SiteImage name={image} fill sizes="100vw" className="opacity-40" />
      <div aria-hidden="true" className="absolute inset-0 bg-navy/75" />

      <div className="relative mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16 lg:px-8">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <h2 className="text-2xl font-bold text-white sm:text-3xl">{title}</h2>
            <p className="mt-3 text-base leading-7 text-white/80">{description}</p>
          </div>
          <LandingCtaRow tone="onDark" className="shrink-0" />
        </div>
      </div>
    </section>
  );
}
