import { getWebsiteLabel, resolveWebsiteId } from "@/features/websites/websites";
import { cn } from "@/lib/utils";

export function WebsiteBadge({ websiteId: storedWebsiteId, size = "sm" }: {
  websiteId: unknown;
  size?: "sm" | "md";
}) {
  const websiteId = resolveWebsiteId(storedWebsiteId, null);
  if (!websiteId || websiteId === "northern_silver_taxi") return null;
  const label = getWebsiteLabel(websiteId);
  const tone = websiteId === "airport_taxi"
    ? "border-teal-200 bg-teal-50 text-teal-800"
    : "border-sky-200 bg-sky-50 text-sky-800";
  return (
    <span className={cn("shrink-0 rounded-md border font-bold", tone,
      size === "md" ? "px-3 py-2 text-sm" : "px-2 py-0.5 text-[11px]")}
      title={`Booked on ${label}`}>
      {label}
    </span>
  );
}
