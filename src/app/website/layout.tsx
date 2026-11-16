import type { Metadata } from "next";

// Firebase permanently redirects this legacy URL. Exclude the client fallback too.
export const metadata: Metadata = { robots: { index: false, follow: true } };

export default function LegacyWebsiteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
