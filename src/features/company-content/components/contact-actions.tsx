"use client";

import { Mail, Phone } from "lucide-react";
import { businessInfo } from "@/features/company-content/business-info";
import { trackContactConversion } from "@/lib/google-ads";
import { trackWebsiteCallClick } from "@/features/analytics/client";

export function ContactActions() {
  function handleWebsiteCall() {
    trackContactConversion();
    trackWebsiteCallClick();
  }

  return (
    <div className="flex flex-wrap gap-3">
      <a
        href={`tel:${businessInfo.phone}`}
        onClick={handleWebsiteCall}
        className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-navy px-4 py-2 text-sm font-semibold text-white !no-underline transition-colors hover:bg-[#073B70] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
      >
        <Phone className="h-4 w-4 text-white" aria-hidden="true" />
        <span className="text-white">Call {businessInfo.phone}</span>
      </a>
      <a
        href={`mailto:${businessInfo.email}`}
        onClick={trackContactConversion}
        className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-navy !no-underline transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
      >
        <Mail className="h-4 w-4 text-navy" aria-hidden="true" />
        <span className="text-navy">Email us</span>
      </a>
    </div>
  );
}
