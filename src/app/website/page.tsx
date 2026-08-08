"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function WebsiteRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/");
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-backgroundLight px-4 text-center">
      <p className="text-sm font-semibold text-slate-600">Taking you to the booking page…</p>
    </main>
  );
}
