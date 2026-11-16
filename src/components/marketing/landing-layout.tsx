import { Breadcrumbs, type Crumb } from "@/components/marketing/breadcrumbs";
import { Header } from "@/features/booking/components/header";
import { CompanyFooter } from "@/features/company-content/components/company-website";

interface LandingLayoutProps {
  /** The full-bleed hero, rendered above the breadcrumb trail. */
  hero: React.ReactNode;
  trail: Crumb[];
  children: React.ReactNode;
  /** Full-bleed closing band (CtaBand), rendered outside the content container. */
  cta?: React.ReactNode;
}

/** Shared chrome for the SEO landing pages: site header, hero, breadcrumbs, footer. */
export function LandingLayout({ hero, trail, children, cta }: LandingLayoutProps) {
  return (
    <div className="min-h-screen bg-backgroundLight">
      <Header />
      <main>
        {hero}
        <Breadcrumbs trail={trail} />
        <div className="mx-auto max-w-6xl space-y-16 px-4 py-12 sm:space-y-20 sm:px-6 sm:py-16 lg:px-8">
          {children}
        </div>
        {cta}
      </main>
      <CompanyFooter />
    </div>
  );
}
