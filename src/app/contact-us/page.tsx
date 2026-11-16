import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { ContactForm } from "@/features/company-content/components/contact-form";
import { ContactActions } from "@/features/company-content/components/contact-actions";
import { LegalPage } from "@/features/company-content/components/legal-page";
import { businessInfo } from "@/features/company-content/business-info";

export const metadata: Metadata = pageMetadata(
  "/contact-us",
  "Sydney Taxi Phone Number | Northern Silver Taxi Sydney",
  "Call Northern Silver Taxi Sydney on 1300 046 956 for taxi booking requests, airport transfers and booking changes, or send an enquiry online.",
);

export default function ContactUsPage() {
  return (
    <LegalPage title="Contact us" eyebrow="Booking and support">
      <section>
        <h2>Sydney taxi phone number and contact details</h2>
        <p>
          Use these details for bookings, changes, cancellations, privacy questions, and general
          support.
        </p>
        <dl>
          <div>
            <dt>Email</dt>
            <dd>{businessInfo.email}</dd>
          </div>
          <div>
            <dt>Phone</dt>
            <dd>{businessInfo.phoneDisplay}</dd>
          </div>
          <div>
            <dt>Address</dt>
            <dd>{businessInfo.address}</dd>
          </div>
          {businessInfo.abn && (
            <div>
              <dt>ABN</dt>
              <dd>{businessInfo.abn}</dd>
            </div>
          )}
          <div>
            <dt>Booking service provider</dt>
            <dd>{businessInfo.bspLicenceStatement}</dd>
          </div>
          <div>
            <dt>BSP licence number</dt>
            <dd>{businessInfo.bspLicenceNumber}</dd>
          </div>
          {businessInfo.operator && (
            <div>
              <dt>Operated by</dt>
              <dd>{businessInfo.operator}</dd>
            </div>
          )}
        </dl>
        <ContactActions />
      </section>

      <section>
        <h2>Send an enquiry</h2>
        <ContactForm />
      </section>

      <section>
        <h2>Booking help</h2>
        <p>
          If your ride is time-sensitive, please call. If you already submitted a booking, include
          your booking reference when contacting us so we can find the request quickly.
        </p>
        <p>
          You can cancel eligible bookings from the booking status screen until the ride is marked
          completed. Online card authorizations are released when an uncaptured authorization can be
          cancelled.
        </p>
      </section>
    </LegalPage>
  );
}
