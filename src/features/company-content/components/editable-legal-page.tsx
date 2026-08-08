"use client";

import { ContactActions } from "@/features/company-content/components/contact-actions";
import { EditableCopy } from "@/features/company-content/components/editable-copy";
import { LegalPage } from "@/features/company-content/components/legal-page";
import type { CompanyLegalPageKey } from "@/features/company-content/content";
import { useCompanyContent } from "@/features/company-content/use-company-content";

interface EditableLegalPageProps {
  pageKey: CompanyLegalPageKey;
}

export function EditableLegalPage({ pageKey }: EditableLegalPageProps) {
  const { content } = useCompanyContent();
  const page = content.pages[pageKey];
  const showImage = pageKey === "about" && page.imageUrl.trim().length > 0;

  return (
    <LegalPage
      title={page.title}
      eyebrow={page.eyebrow}
      updated={page.updated.trim() || undefined}
    >
      {showImage && (
        <figure className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
          {/* Admins can use any external image URL, so this cannot use a static Next image allowlist. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={page.imageUrl}
            alt={page.imageAlt || page.title}
            className="aspect-[16/9] w-full object-cover"
          />
        </figure>
      )}

      {page.sections.map((section) => (
        <section key={section.id} id={section.id} className="scroll-mt-24">
          <h2>{section.heading}</h2>
          <EditableCopy body={section.body} />
          {pageKey === "about" && section.id === "contact" && (
            <div className="mt-4">
              <ContactActions />
            </div>
          )}
        </section>
      ))}
    </LegalPage>
  );
}
