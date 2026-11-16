import Link from "next/link";
import { ArrowLeft, CarFront } from "lucide-react";
import { businessInfo, legalLinks } from "@/features/company-content/business-info";
import { ContactActions } from "@/features/company-content/components/contact-actions";
import { CookieSettingsButton } from "@/app/cookie-settings-button";

interface LegalPageProps {
  title: string;
  eyebrow: string;
  updated?: string;
  children: React.ReactNode;
}

export function LegalPage({ title, eyebrow, updated, children }: LegalPageProps) {
  return (
    <main className="min-h-screen bg-backgroundLight">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-navy text-gold">
              <CarFront className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block truncate font-bold text-navy">{businessInfo.name}</span>
              <span className="block truncate text-xs font-medium text-slate-500">
                Sydney taxi booking
              </span>
            </span>
          </Link>
          <Link
            href="/"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold text-navy transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Booking
          </Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_260px] lg:px-8">
        <article className="min-w-0 rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-gold">{eyebrow}</p>
          <h1 className="mt-3 text-3xl font-bold leading-tight text-navy sm:text-4xl">{title}</h1>
          {updated && <p className="mt-3 text-sm text-slate-500">Last updated: {updated}</p>}
          <div className="legal-copy mt-7 space-y-7 text-slate-700">{children}</div>
        </article>

        <aside className="min-w-0 space-y-4 break-words">
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="font-bold text-navy">Quick links</h2>
            <nav className="mt-3 grid gap-2" aria-label="Legal pages">
              {legalLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="rounded-md px-3 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-navy"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="font-bold text-navy">Contact</h2>
            <div className="mt-3 space-y-2 text-sm leading-6 text-slate-600">
              <p>{businessInfo.address}</p>
              {businessInfo.abn && <p>ABN {businessInfo.abn}</p>}
              <p>{businessInfo.bspLicenceStatement}</p>
              <p>BSP Licence No: {businessInfo.bspLicenceNumber}</p>
              {businessInfo.operator && <p>Operated by {businessInfo.operator}</p>}
              <p className="text-xs leading-5 text-slate-500">{businessInfo.brandDisclaimer}</p>
              <p>{businessInfo.email}</p>
              <p>{businessInfo.phoneDisplay}</p>
            </div>
            <div className="mt-4">
              <ContactActions />
            </div>
            <CookieSettingsButton className="mt-4 text-sm font-semibold text-navy" />
          </div>
        </aside>
      </div>
    </main>
  );
}
