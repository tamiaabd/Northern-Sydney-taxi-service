import { WEBSITES, type WebsiteConfig, type WebsiteId } from "@/features/websites/websites";

// Which website this build is. This is the ONE file that differs between the two
// website repositories, so the rest of the shared code can stay identical.
//
// Deliberately a constant rather than an environment variable: the value decides
// which fares are shown and which brand a booking is attributed to, and a static
// export gives no opportunity to notice a misconfigured env var at runtime.
export const CURRENT_WEBSITE_ID: WebsiteId = "northern_silver_taxi";

export const currentWebsite: WebsiteConfig = WEBSITES[CURRENT_WEBSITE_ID];
