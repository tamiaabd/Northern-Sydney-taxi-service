"use client";

import type { ReactNode } from "react";
import { trackContactConversion } from "@/lib/google-ads";
import { trackWebsiteCallClick } from "@/features/analytics/client";

interface ContactConversionLinkProps {
  children: ReactNode;
  className?: string;
  href: string;
}

export function ContactConversionLink({
  children,
  className,
  href,
}: ContactConversionLinkProps) {
  function handleContact() {
    trackContactConversion();
    if (href.startsWith("tel:")) trackWebsiteCallClick();
  }

  return (
    <a href={href} onClick={handleContact} className={className}>
      {children}
    </a>
  );
}
