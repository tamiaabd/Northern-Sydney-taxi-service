import { describe, expect, it } from "vitest";
import { CABCHARGE_TTSS_PAYMENT_LABEL } from "@/features/booking/lib/payment-labels";
import { businessInfo } from "@/features/company-content/business-info";
import { defaultCompanyContent } from "@/features/company-content/content";

describe("public business and payment copy", () => {
  it("keeps the operator private and masks the BSP licence", () => {
    expect(businessInfo.operator).toBe("");
    expect(businessInfo.bspLicenceNumber).toBe("BSP-....9254");

    const publicContent = JSON.stringify({ businessInfo, defaultCompanyContent });
    const removedOperatorToken = ["as", "ad"].join("");
    const unmaskedBspDigits = ["449", "254"].join("");

    expect(publicContent.toLowerCase()).not.toContain(removedOperatorToken);
    expect(publicContent).not.toContain(unmaskedBspDigits);
    expect(publicContent).not.toContain("Operated by");
    expect(publicContent).toContain("BSP-....9254");
  });

  it("uses the approved customer Cabcharge and TTSS spelling", () => {
    expect(CABCHARGE_TTSS_PAYMENT_LABEL).toBe("Pay with Cabcharge/TTSS");
  });
});
