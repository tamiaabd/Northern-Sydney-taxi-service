import { Check } from "lucide-react";
import { SectionHeading } from "@/components/marketing/section-heading";
import { SiteImage } from "@/components/marketing/site-image";
import type { SiteImageName } from "@/content/images";
import { cn } from "@/lib/utils";

interface FeatureRowProps {
  id?: string;
  image: SiteImageName;
  eyebrow: string;
  title: string;
  /** One paragraph per entry. */
  body: string[];
  bullets?: string[];
  /** Puts the image on the left instead of the right. Alternate down the page. */
  reverse?: boolean;
  as?: "h2" | "h3";
}

/** The workhorse section: one idea, explained in prose, paired with one image. */
export function FeatureRow({
  id,
  image,
  eyebrow,
  title,
  body,
  bullets,
  reverse = false,
  as = "h2",
}: FeatureRowProps) {
  return (
    <section id={id} className={cn(id && "scroll-mt-24")}>
      <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-12">
        <div className={cn(reverse && "lg:order-2")}>
          <SectionHeading eyebrow={eyebrow} title={title} as={as} />
          <div className="mt-4 space-y-4">
            {body.map((paragraph) => (
              <p key={paragraph} className="text-base leading-7 text-slate-600">
                {paragraph}
              </p>
            ))}
          </div>

          {bullets && bullets.length > 0 && (
            <ul className="mt-6 grid gap-3">
              {bullets.map((bullet) => (
                <li key={bullet} className="flex gap-3 text-sm leading-6 text-slate-700">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div
          className={cn(
            "overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-panel",
            reverse && "lg:order-1",
          )}
        >
          <SiteImage name={image} sizes="(min-width: 1024px) 50vw, 100vw" />
        </div>
      </div>
    </section>
  );
}
