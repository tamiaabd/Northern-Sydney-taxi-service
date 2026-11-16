"use client";

import { ArrowUpRight, Loader2, Phone } from "lucide-react";
import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { SiteImage } from "@/components/marketing/site-image";
import { BookingConfirmation } from "@/features/booking/components/booking-confirmation";
import { Header } from "@/features/booking/components/header";
import { useBookingStore } from "@/features/booking/store/booking-store";
import { useBookingSubmissionStore } from "@/features/booking/store/booking-submission-store";
import { businessInfo } from "@/features/company-content/business-info";
import { CompanyFooter } from "@/features/company-content/components/company-website";
import { ContactConversionLink } from "@/features/company-content/components/contact-conversion-link";

import { RideTracking, useTrackingBookingId } from "./ride-tracking";

const nextSteps = [
  {
    title: "Dispatch reviews your request",
    body: "We check the pickup time, the route and the vehicle you asked for, then arrange a licensed driver.",
  },
  {
    title: "Your booking is confirmed",
    body: `The status on this page updates as dispatch works on your request. Nothing is final until it shows as accepted — call ${businessInfo.phoneDisplay} if your plans change.`,
  },
  {
    title: "Driver details before pickup",
    body: "Closer to the time you receive the taxi details and an estimated arrival time by SMS.",
  },
];

export function BookingThanksPage() {
  const linkedBookingId = useTrackingBookingId();
  const submittedBooking = useBookingStore((state) => state.submittedBooking);
  const clearBookingForm = useBookingStore((state) => state.clearBookingForm);
  const pending = useBookingSubmissionStore((state) => state.pending);
  // The page is prerendered with an empty store; wait for localStorage before
  // deciding whether there is a booking to show.
  const hasHydrated = useSyncExternalStore(
    (onStoreChange) => {
      const stopBooking = useBookingStore.persist.onFinishHydration(onStoreChange);
      const stopSubmission = useBookingSubmissionStore.persist.onFinishHydration(onStoreChange);
      return () => { stopBooking(); stopSubmission(); };
    },
    () => useBookingStore.persist.hasHydrated() && useBookingSubmissionStore.persist.hasHydrated(),
    () => false,
  );
  const showPending = linkedBookingId === null && hasHydrated && pending !== null;
  const showBooking = linkedBookingId === null && hasHydrated && submittedBooking !== null && !showPending;

  useEffect(() => {
    if (showBooking) clearBookingForm();
  }, [showBooking, clearBookingForm]);

  if (linkedBookingId !== null) return <div className="flex min-h-screen flex-col bg-backgroundLight"><Header />
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-12"><p className="text-sm font-semibold">{businessInfo.name}</p>
      <h1 className="mb-6 mt-2 text-3xl font-bold text-navy">Track your ride</h1><RideTracking bookingId={linkedBookingId} />
      <p className="mt-5">For help, call <a className="underline" href={`tel:${businessInfo.phone}`}>{businessInfo.phoneDisplay}</a>.</p>
    </main><CompanyFooter /></div>;

  return (
    <div className="flex min-h-[100svh] flex-col bg-backgroundLight">
      <Header />
      <main className="flex-1">
        <section className="bg-white">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:px-8">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-gold">
                {businessInfo.name}
              </p>
              <h1 className="mt-3 text-3xl font-bold leading-tight text-navy sm:text-4xl lg:text-5xl">
                {showPending ? "Thank you for your booking request." : showBooking ? "Thank you — your booking request is in." : "Your booking request"}
              </h1>
              <p className="mt-5 max-w-xl text-base leading-7 text-slate-600">
                {showPending
                  ? pending.status === "sending"
                    ? "Your request is being sent. Its reference and live status will appear here once it has been saved."
                    : "Your request needs attention. Check the message below before retrying or reviewing your details."
                  : showBooking
                  ? "Your request has been sent to dispatch. Keep the reference handy: quote it if you call us about this trip."
                  : "Thank you for using our online booking service. Once a request is sent, its reference and live status appear here."}
              </p>
              <p className="mt-4 max-w-xl text-base leading-7 text-slate-600">
                To change or cancel a booking, call us on{" "}
                <ContactConversionLink
                  href={`tel:${businessInfo.phone}`}
                  className="font-semibold text-navy underline underline-offset-4 hover:text-[#073B70]"
                >
                  {businessInfo.phoneDisplay}
                </ContactConversionLink>
                .
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <ContactConversionLink
                  href={`tel:${businessInfo.phone}`}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-md bg-navy px-5 text-sm font-semibold text-white transition-colors hover:bg-[#073B70] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
                >
                  <Phone className="h-4 w-4" aria-hidden="true" />
                  {businessInfo.phoneDisplay}
                </ContactConversionLink>
                {!showBooking && !showPending && (
                  <Link
                    href="/book"
                    className="inline-flex h-12 items-center justify-center gap-2 rounded-md border border-navy px-5 text-sm font-semibold text-navy transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
                  >
                    Book a ride
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                )}
              </div>
            </div>

            {showPending && pending ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-panel" aria-live="polite" aria-atomic="true">
                {pending.status === "sending" ? (
                  <div role="status" className="flex items-center gap-3 font-semibold text-navy">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    Still sending your request…
                  </div>
                ) : (
                  <>
                    <h2 className="text-lg font-bold text-navy">Your request needs attention</h2>
                    <p className="mt-3 text-sm leading-6 text-slate-600">{pending.error}</p>
                    {!pending.canReview && <p className="mt-2 text-sm leading-6 text-slate-600">We could not confirm whether your request was saved. Retry to check the same request, or call us for help.</p>}
                    <div className="mt-5 flex flex-wrap gap-3">
                      {!pending.canReview && <button type="button" className="min-h-12 rounded-md bg-navy px-5 text-sm font-semibold text-white" onClick={() => useBookingSubmissionStore.getState().retry()}>Retry sending</button>}
                      {pending.canReview && <Link href="/book" onClick={() => useBookingSubmissionStore.getState().clear()} className="inline-flex min-h-12 items-center rounded-md border border-navy px-5 text-sm font-semibold text-navy">Review booking</Link>}
                      {pending.canReview && !pending.payload.acknowledgedPricingFingerprint && <button type="button" className="min-h-12 rounded-md bg-navy px-5 text-sm font-semibold text-white" onClick={() => useBookingSubmissionStore.getState().retry()}>Retry sending</button>}
                    </div>
                  </>
                )}
              </div>
            ) : showBooking ? (
              <BookingConfirmation />
            ) : (
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-panel">
                <SiteImage name="nst-step-driver-arrives" priority sizes="(min-width: 1024px) 50vw, 100vw" />
              </div>
            )}
          </div>
        </section>

        {!showPending && <section>
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
            <h2 className="text-2xl font-bold text-navy sm:text-3xl">What happens next</h2>
            <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-10">
              {nextSteps.map((step, index) => (
                <li key={step.title}>
                  <span className="block border-b border-slate-200 pb-4 text-4xl font-medium tracking-tight text-navy">
                    {index + 1}
                  </span>
                  <h3 className="mt-5 text-lg font-bold text-navy">{step.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-slate-600">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>}
      </main>
      <CompanyFooter />
    </div>
  );
}
