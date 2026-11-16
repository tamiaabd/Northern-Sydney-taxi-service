import Link from "next/link";
import { businessInfo } from "@/features/company-content/business-info";
import { SectionHeading } from "@/components/marketing/section-heading";

const areas = [
  ["north-sydney", "North Sydney", "Office pickups, hotels and airport trips across the harbour."],
  ["northern-beaches", "Northern Beaches", "Local pickup advice from Manly to Mona Vale and beyond."],
  ["manly", "Manly", "Wharf connections, beachfront pickups and Sydney Airport transfers."],
  ["mona-vale", "Mona Vale", "Shopping village, B-Line connections and northern peninsula trips."],
  ["bankstown", "Bankstown", "Shopping centre, hospital and south-west Sydney bookings."],
  ["parramatta-western-sydney", "Parramatta & Western Sydney", "Suburb guides and measured journey times to help plan your trip."],
] as const;

/** Server-rendered local navigation stays available before JavaScript loads. */
export function SydneyTaxiGuide() {
  return (
    <div className="mx-auto max-w-6xl space-y-12 px-4 pb-16 sm:px-6 sm:pb-20">
      <section aria-label="Sydney suburb taxi guides">
        <SectionHeading eyebrow="Sydney suburbs" title="Find taxi pickup advice for your area" />
        <p className="mt-3 max-w-3xl text-base leading-7 text-slate-600">
          Planning a trip near home, work or a hotel? Choose a local guide for pickup points,
          airport journey times and booking information. Northern Silver Taxi Sydney takes
          requests across these areas; dispatch confirms each trip subject to driver availability.
        </p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {areas.map(([slug, name, description]) => (
            <Link key={slug} href={`/locations/${slug}`} className="rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-navy/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
              <h3 className="font-semibold text-navy">{name} taxi bookings</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
            </Link>
          ))}
        </div>
        <Link href="/locations" className="mt-5 inline-block font-semibold text-navy underline underline-offset-4">Browse all Sydney taxi service areas</Link>
      </section>

      <section aria-labelledby="sydney-taxi-questions">
        <h2 id="sydney-taxi-questions" className="text-2xl font-bold text-navy sm:text-3xl">Sydney taxi booking questions</h2>
        <dl className="mt-6 grid gap-5 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <dt className="font-semibold text-navy">What number do I call to book a Sydney taxi?</dt>
            <dd className="mt-2 text-sm leading-6 text-slate-600">Call Northern Silver Taxi Sydney on <a href={`tel:${businessInfo.phone}`} className="font-semibold text-navy underline">{businessInfo.phoneDisplay}</a>. Have your pickup address, destination, time and passenger count ready. For an urgent trip, call to check availability.</dd>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <dt className="font-semibold text-navy">How do I book a taxi near me in Sydney?</dt>
            <dd className="mt-2 text-sm leading-6 text-slate-600">Enter your exact address in the <Link href="/book" className="font-semibold text-navy underline">online taxi booking form</Link>, or use its current-location option. Check the pickup point before sending. A request is confirmed by dispatch; it does not guarantee a nearby driver or arrival time.</dd>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <dt className="font-semibold text-navy">Can I book a maxi taxi to Sydney Airport?</dt>
            <dd className="mt-2 text-sm leading-6 text-slate-600">Yes. Add your terminal, flight number, passengers and bags. Request a Maxi for up to seven passengers, or an 11 seater for a larger group. See the <Link href="/services/maxi-taxi-sydney" className="font-semibold text-navy underline">maxi taxi and airport booking guide</Link> for capacity details.</dd>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <dt className="font-semibold text-navy">How much will my Sydney taxi trip cost?</dt>
            <dd className="mt-2 text-sm leading-6 text-slate-600">The confirmation page shows an estimated fare range after you send the request. The route, vehicle and requested extras affect the estimate; road tolls, airport parking and waiting may be additional. Read <Link href="/fares" className="font-semibold text-navy underline">how Sydney taxi fare estimates work</Link>, or call to discuss your trip.</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
