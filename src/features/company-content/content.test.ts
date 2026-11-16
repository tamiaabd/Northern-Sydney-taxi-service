import { describe, expect, it } from "vitest";
import {
  defaultCompanyContent,
  normalizeCompanyContent,
} from "@/features/company-content/content";

describe("pricing policy content", () => {
  it("uses the current publication date on every pricing-related policy page", () => {
    // Revised for the single-step booking form and the independent-brand statement.
    for (const pageKey of ["privacy", "terms", "fare", "payment"] as const) {
      expect(defaultCompanyContent.pages[pageKey].updated).toBe("21 September 2026");
    }
    // Refund text did not change in that revision.
    expect(defaultCompanyContent.pages.refund.updated).toBe("28 August 2026");
  });

  it("describes a configured surcharge instead of promising that 5% always applies", () => {
    const publicCopy = JSON.stringify(defaultCompanyContent);

    expect(publicCopy).toContain("any configured online card surcharge");
    expect(publicCopy).toContain("cannot exceed the current 5% inclusive-of-GST NSW cap");
    expect(publicCopy).not.toContain("the exact 5% online card surcharge");
    expect(publicCopy).not.toContain("currently 5% inclusive of GST");
  });

  it("replaces legacy managed fare copy while preserving unrelated custom content", () => {
    const normalized = normalizeCompanyContent({
      website: {
        articles: [
          {
            id: "using-fixed-fare",
            title: "Using a fixed fare",
            category: "Fare",
            date: "2026-05-20",
            readTime: "2 min read",
            excerpt: "Fixed fares apply.",
            body: "The server-confirmed fixed fare is final.",
            published: true,
          },
          {
            id: "custom-article",
            title: "Custom article",
            category: "Local",
            date: "2026-08-01",
            readTime: "1 min read",
            excerpt: "Custom excerpt",
            body: "Custom body",
            published: true,
          },
        ],
      },
      pages: {
        fare: {
          updated: "1 January 2020",
          sections: [
            {
              id: "fare-status",
              heading: "Estimate and confirmed fare",
              body: "The server-confirmed amount is authoritative.",
            },
            {
              id: "custom-fare-section",
              heading: "Custom fare note",
              body: "Custom fare body",
            },
          ],
        },
        payment: { updated: "1 January 2020" },
        refund: { updated: "1 January 2020" },
      },
    });

    const managedArticle = normalized.website.articles.find(
      (article) => article.id === "using-fixed-fare",
    );
    expect(managedArticle?.title).toBe("Using a pre-calculated fare estimate");
    expect(managedArticle?.body).toContain("any configured website online-payment surcharge");
    expect(normalized.website.articles.some((article) => article.id === "custom-article")).toBe(
      true,
    );

    const fareStatus = normalized.pages.fare.sections.find(
      (section) => section.id === "fare-status",
    );
    expect(fareStatus?.heading).toBe("Formula-based fare estimate");
    expect(
      normalized.pages.fare.sections.some((section) => section.id === "custom-fare-section"),
    ).toBe(true);
    expect(normalized.pages.fare.updated).toBe("21 September 2026");
    expect(normalized.pages.payment.updated).toBe("21 September 2026");
    expect(normalized.pages.refund.updated).toBe("28 August 2026");
  });
});
