import { Clock3, MapPin, Plane, ShieldCheck } from "lucide-react";
import { LandingCtaRow } from "@/components/marketing/landing-cta-row";
import { SiteImage } from "@/components/marketing/site-image";

const benefits = [
  { icon: Clock3, lines: ["Scheduled", "Pickup"] },
  { icon: Plane, lines: ["Flight", "Details"] },
  { icon: ShieldCheck, lines: ["Licensed", "Drivers"] },
  { icon: MapPin, lines: ["Pickup", "Notes"] },
];

/** Illustrative terminal artwork; each page keeps its own airport booking preset. */
export function AirportTransferHero({ airportName }: { airportName: "Sydney Airport" | "Western Sydney Airport" }) {
  return (
    <section className="isolate overflow-hidden bg-navy text-white">
      <div className="relative z-10 mx-auto max-w-6xl px-4 pt-5 text-center sm:px-6 sm:pt-8 lg:px-8">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-gold">
          {airportName} Taxi
        </p>
        <h1 className="mx-auto mt-2 max-w-[20ch] text-[30px] font-bold leading-[1.1] tracking-tight sm:text-[42px] lg:text-[50px]">
          {airportName} Taxi Transfers
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-[15px] leading-[1.45] text-white/95 sm:text-lg">
          Taxi transfers to and from {airportName}. Book online or by phone and travel with licensed, professional drivers.
        </p>
      </div>

      <div className="relative mx-auto aspect-[3/2] w-full max-w-6xl sm:aspect-[12/5]">
        <SiteImage
          name="nst-hero-airport-kerbside-dawn"
          mobileName="nst-hero-airport-kerbside-mobile"
          fill
          priority
          sizes="(max-width: 1152px) 100vw, 1152px"
          className="object-[center_80%] sm:object-[center_75%]"
        />
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-navy to-transparent sm:h-20" />
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-navy to-transparent sm:h-12" />
      </div>

      <div className="relative mx-auto max-w-6xl px-4 pb-6 sm:px-6 sm:pb-8 lg:px-8">
        <LandingCtaRow tone="onDark" className="sm:justify-center" />

        <ul className="mx-auto mt-6 grid max-w-3xl grid-cols-4 divide-x divide-white/20 text-center">
          {benefits.map(({ icon: Icon, lines }) => (
            <li key={lines.join(" ")} className="flex flex-col items-center gap-2 px-1 sm:px-4">
              <Icon className="h-7 w-7 stroke-[1.5] sm:h-8 sm:w-8" aria-hidden="true" />
              <span className="text-xs font-medium leading-4 text-white/90 sm:text-sm sm:leading-5">
                {lines[0]}<br />{lines[1]}
              </span>
            </li>
          ))}
        </ul>

        <div className="mx-auto mt-6 flex max-w-3xl items-center gap-3 rounded-xl bg-white/10 p-4 sm:gap-5 sm:p-5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#3476aa] sm:h-16 sm:w-16">
            <Plane className="h-7 w-7 stroke-[1.5] sm:h-9 sm:w-9" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-bold leading-tight sm:text-xl">Add Your Flight Details</h2>
            <p className="mt-1 text-sm leading-5 text-white/90 sm:text-base sm:leading-6">
              Include your flight number and pickup notes with your booking. If your plans change, call us to update your pickup details.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
