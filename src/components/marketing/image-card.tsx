import Link from "next/link";
import { SiteImage } from "@/components/marketing/site-image";
import type { SiteImageName } from "@/content/images";
import { cn } from "@/lib/utils";

interface ImageCardProps {
  image: SiteImageName;
  eyebrow?: string;
  title: string;
  description: string;
  /** Small factual chip under the copy (capacity, terminals covered, …). */
  metric?: string;
  href?: string;
  linkLabel?: string;
  className?: string;
}

/** Card with a 4:3 image above the copy. Matches the existing service-card styling. */
export function ImageCard({
  image,
  eyebrow,
  title,
  description,
  metric,
  href,
  linkLabel = "Read more",
  className,
}: ImageCardProps) {
  const body = (
    <>
      <div className="overflow-hidden border-b border-slate-200">
        <SiteImage
          name={image}
          sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
          className="transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
      <div className="p-5">
        {eyebrow && (
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">{eyebrow}</p>
        )}
        <h3 className="mt-2 text-lg font-bold text-navy">{title}</h3>
        <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
        {metric && (
          <p className="mt-4 rounded-md bg-slate-50 px-3 py-2 text-sm font-bold text-navy">
            {metric}
          </p>
        )}
        {href && (
          <span className="mt-4 inline-block text-sm font-semibold text-navy underline underline-offset-4 group-hover:text-[#073B70]">
            {linkLabel}
          </span>
        )}
      </div>
    </>
  );

  const shared = cn(
    "group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm",
    className,
  );

  if (href) {
    return (
      <Link
        href={href}
        className={cn(
          shared,
          "transition-colors hover:border-navy/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2",
        )}
      >
        {body}
      </Link>
    );
  }

  return <article className={shared}>{body}</article>;
}
