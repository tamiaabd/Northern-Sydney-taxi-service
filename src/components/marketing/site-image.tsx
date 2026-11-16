import Image from "next/image";
import { getSiteImage, type SiteImageName } from "@/content/images";
import { cn } from "@/lib/utils";

interface SiteImageProps {
  name: SiteImageName;
  /** Override the manifest alt when the same artwork is reused in a different context. */
  alt?: string;
  className?: string;
  /** Hero images only — emits a preload link so the LCP image is not lazy. */
  priority?: boolean;
  /** Absolutely fill the nearest positioned ancestor (full-bleed hero backdrops). */
  fill?: boolean;
  sizes?: string;
  /**
   * Art-directed portrait crop for narrow screens. Requires `fill`.
   *
   * `next/image` cannot express art direction, so this path renders a plain
   * `<picture>` — with `images.unoptimized`, Next only adds a preload hint anyway.
   */
  mobileName?: SiteImageName;
}

/**
 * Renders a manifest image, or a labelled placeholder while the artwork is pending.
 *
 * The placeholder reserves the exact aspect ratio from the manifest, so dropping the
 * real file in later never shifts the layout.
 */
export function SiteImage({
  name,
  alt,
  className,
  priority = false,
  fill = false,
  sizes,
  mobileName,
}: SiteImageProps) {
  const meta = getSiteImage(name);
  const mobileMeta = mobileName ? getSiteImage(mobileName) : null;

  // Both crops must exist before art direction can kick in; otherwise fall back
  // to the single placeholder so the layout is still reserved.
  if (!meta.ready || (mobileMeta && !mobileMeta.ready)) {
    return <SiteImagePlaceholder name={name} fill={fill} className={className} />;
  }

  if (mobileMeta && fill) {
    return (
      <picture>
        <source media="(max-width: 639px)" srcSet={`/images/${mobileMeta.name}.webp`} />
        {/* Art direction needs <source>, which next/image cannot emit. */}
        <img
          src={`/images/${meta.name}.webp`}
          alt={alt ?? meta.alt}
          width={meta.w}
          height={meta.h}
          fetchPriority={priority ? "high" : undefined}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          className={cn("absolute inset-0 h-full w-full object-cover", className)}
        />
      </picture>
    );
  }

  if (fill) {
    return (
      <Image
        src={`/images/${meta.name}.webp`}
        alt={alt ?? meta.alt}
        fill
        priority={priority}
        sizes={sizes ?? "100vw"}
        className={cn("object-cover", className)}
      />
    );
  }

  return (
    <Image
      src={`/images/${meta.name}.webp`}
      alt={alt ?? meta.alt}
      width={meta.w}
      height={meta.h}
      priority={priority}
      sizes={sizes}
      className={cn("h-auto w-full object-cover", className)}
    />
  );
}

function SiteImagePlaceholder({
  name,
  fill,
  className,
}: {
  name: SiteImageName;
  fill: boolean;
  className?: string;
}) {
  const meta = getSiteImage(name);

  return (
    <div
      role="img"
      aria-label={`Placeholder: ${meta.subject}`}
      style={fill ? undefined : { aspectRatio: `${meta.w} / ${meta.h}` }}
      className={cn(
        "flex flex-col items-center justify-center gap-1 overflow-hidden bg-gradient-to-br from-navy via-[#073B70] to-gold/70 p-4 text-center",
        fill ? "absolute inset-0 h-full w-full" : "w-full",
        className,
      )}
    >
      <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-gold/90">
        Image pending
      </span>
      <span className="max-w-[28ch] text-sm font-semibold leading-snug text-white">
        {meta.subject}
      </span>
      <span className="break-all font-mono text-[10px] leading-tight text-white/60">
        {meta.name}.webp · {meta.w}×{meta.h}
      </span>
    </div>
  );
}
