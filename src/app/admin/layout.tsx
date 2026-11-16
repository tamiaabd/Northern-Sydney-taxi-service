import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = { robots: { index: false, follow: false } };

// The dashboard reads the booking date filter from the URL (useSearchParams),
// which a static export only allows beneath a Suspense boundary.
function AdminLoading() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
      <div className="rounded-md border border-slate-200 bg-white px-5 py-4 text-sm font-semibold text-navy">
        Loading admin workspace...
      </div>
    </main>
  );
}

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <Suspense fallback={<AdminLoading />}>{children}</Suspense>;
}
