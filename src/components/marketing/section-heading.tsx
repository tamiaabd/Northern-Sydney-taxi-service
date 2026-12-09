import { cn } from "@/lib/utils";

export interface SectionHeadingProps {
  eyebrow?: string;
  title: string;
  description?: string;
  className?: string;
  /** Renders the title as an h3 — for nested sections that already sit under an h2. */
  as?: "h2" | "h3";
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  className,
  as: Title = "h2",
}: SectionHeadingProps) {
  return (
    <div className={cn("max-w-2xl", className)}>
      {eyebrow && <p className="text-xs font-bold uppercase tracking-[0.18em] text-gold">{eyebrow}</p>}
      <Title className={cn(eyebrow && "mt-2", "text-2xl font-bold text-navy sm:text-3xl")}>
        {title}
      </Title>
      {description && <p className="mt-3 text-base leading-7 text-slate-600">{description}</p>}
    </div>
  );
}
