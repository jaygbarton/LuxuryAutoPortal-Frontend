/**
 * One trip: photos, the route, what's included, who may drive it and the
 * relocation fine print, with the button to request it.
 */
import { useState } from "react";
import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Fuel, Gauge, MapPin, ShieldCheck, Users } from "lucide-react";
import { Eyebrow, Loading, OneWayPage, StatusBadge, TripLoadState, goldButton, outlineButton } from "@/components/one-way-rentals/layout";
import { cn } from "@/lib/utils";
import { BRAND, OWR, OwrError, fileUrl, owr, owrKeys, signInHref, tripImage, tripPageTitle, tripTitle, useOwrMe, type Trip } from "@/lib/oneWayRentals/api";
import { money, shortDate } from "@/lib/oneWayRentals/pricing";
import { POLICY_SECTIONS, TRIP_CARE, minimumDriverAge } from "@/lib/oneWayRentals/policies";

type TripAnswer = { trip: Trip; mine: { requestId: number; status: string } | null };

export default function TripDetail() {
  const { id } = useParams<{ id: string }>();
  const { data: me } = useOwrMe();
  const [shown, setShown] = useState(0);
  const { data, isLoading, isError, refetch } = useQuery({
    // Kept apart from other pages' copy of this trip: this one also holds the visitor's own request.
    queryKey: [...owrKeys.trip(id), "detail"],
    retry: false,
    queryFn: async () => {
      try { return await owr<TripAnswer>(`/trips/${encodeURIComponent(id)}`); }
      // Not offered any more (and not this visitor's own): say so instead of "couldn't load".
      catch (error) { if (error instanceof OwrError && error.status === 404) return null; throw error; }
    },
  });
  const trip = data?.trip;

  const title = trip ? tripPageTitle(trip) : `Relocation deal — ${BRAND.name}`;
  const description = trip
    ? `${tripTitle(trip)} from ${trip.originCity} to ${trip.destCity}, ${money(trip.pricePerDay)}/day. See dates, mileage and booking rules.`
    : "One-way vehicle relocation: dates, days allowed, miles, fuel reimbursement and deposit.";

  if (isLoading) return <OneWayPage title={title} description={description} testId="page-owr-trip"><Loading /></OneWayPage>;
  if (isError || !data || !trip) return <OneWayPage title={title} description={description} testId="page-owr-trip"><TripLoadState error={isError} retry={() => { void refetch(); }} /></OneWayPage>;

  const images = trip.images.length ? trip.images.map(fileUrl) : [tripImage(trip)];
  const current = Math.min(shown, images.length - 1);
  const canRequest = trip.status === "open" && !data.mine;
  const specs = [
    { k: "Earliest pickup", v: shortDate(trip.earliestPickup) },
    { k: "Latest drop-off", v: shortDate(trip.latestDropoff) },
    { k: "Days allowed", v: `${trip.daysAllowed} days` },
    { k: "Extra days", v: trip.extraDaysAvailable ? `Up to ${trip.extraDaysAvailable} · ${money(trip.extraDayPrice)}/day` : "Not available" },
    { k: "Miles allowed", v: `${trip.milesAllowed.toLocaleString()} mi` },
    { k: "Fuel / expenses", v: Number(trip.fuelReimbursement) > 0 ? `${money(trip.fuelReimbursement)} reimbursed` : "Not included" },
    { k: "Refundable deposit", v: money(trip.deposit) },
    { k: "Price", v: `${money(trip.pricePerDay)}/day` },
  ];
  const finePrint = "font-semibold text-[#242019] underline decoration-[#B08A45] underline-offset-4";

  return (
    <OneWayPage title={title} description={description} testId="page-owr-trip">
      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-12">
        <Link href={OWR.trips} className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm text-[#625C50] hover:text-[#242019]" data-testid="owr-trip-back"><ArrowLeft aria-hidden="true" className="h-4 w-4" /> All deals</Link>
        <div className="grid gap-10 lg:grid-cols-[1.5fr_1fr] lg:gap-x-10 lg:gap-y-0">
          <div className="min-w-0 lg:col-start-1 lg:row-start-1">
            <div className="overflow-hidden rounded-2xl bg-[#EFEAE0]">
              <img src={images[current]} alt={tripTitle(trip)} width={1200} height={800} className="aspect-[3/2] w-full object-cover" data-testid="owr-trip-photo" />
            </div>
            {images.length > 1 && (
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Photos">
                {images.map((src, i) => (
                  <button type="button" key={src} onClick={() => setShown(i)} aria-label={`Photo ${i + 1} of ${images.length}`} aria-pressed={i === current}
                    className={cn("h-16 w-24 shrink-0 overflow-hidden rounded-md border-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B08A45]", i === current ? "border-[#B08A45]" : "border-transparent")}
                    data-testid={`owr-trip-thumb-${i}`}>
                    <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" />
                  </button>
                ))}
              </div>
            )}

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <StatusBadge status={trip.status} />
              <span className="text-sm uppercase tracking-widest text-[#625C50]">{trip.vehicleType} · {trip.transmission} · <Users aria-hidden="true" className="inline h-3.5 w-3.5" /> {trip.seats}<span className="sr-only"> seats</span></span>
            </div>
            <h1 className="mt-3 font-serif text-4xl font-light leading-[1.1] sm:text-5xl">{tripTitle(trip)}</h1>
            <p className="mt-2 text-[#625C50]">Listed by {trip.ownerName}</p>
            {trip.isPromo && <p className="mt-3 w-fit rounded-full border border-[#E8DDC8] bg-[#F8F3E8] px-3 py-1 text-sm font-semibold text-[#795B26]">Special / promo · Non-refundable</p>}
            {trip.description && <p className="mt-6 text-lg leading-relaxed text-[#3D382F]">{trip.description}</p>}
          </div>

          {/* On a phone the price and the request button come before the long detail. */}
          <aside className="lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start" aria-label="Price and request">
            <div className="rounded-2xl border border-[#E3DACA] bg-white p-6 shadow-[0_14px_40px_rgba(36,32,25,0.07)]" data-testid="owr-trip-summary">
              <p className="font-serif text-4xl font-light">{money(trip.pricePerDay)}<span className="font-sans text-base text-[#625C50]">/day</span></p>
              <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
                {Number(trip.fuelReimbursement) > 0 && <span className="flex items-center gap-1 rounded-full border border-[#E8DDC8] bg-[#F8F3E8] px-2.5 py-1 text-[#6B501F]"><Fuel aria-hidden="true" className="h-3 w-3" /> {money(trip.fuelReimbursement)} fuel</span>}
                <span className="flex items-center gap-1 rounded-full bg-[#F1EDE4] px-2.5 py-1"><Gauge aria-hidden="true" className="h-3 w-3" /> {trip.milesAllowed.toLocaleString()} mi</span>
              </div>
              <dl className="mt-6 divide-y divide-[#E3DACA] text-sm">
                {specs.map(s => (
                  <div key={s.k} className="flex justify-between gap-4 py-2.5"><dt className="text-[#625C50]">{s.k}</dt><dd className="text-right font-semibold">{s.v}</dd></div>
                ))}
              </dl>
              {canRequest ? (
                me === null
                  // The site's own sign-in page, which comes back to the request form.
                  ? <a href={signInHref(OWR.book(trip.id))} className={cn(goldButton, "mt-6 w-full")} data-testid="owr-trip-sign-in">Sign in to request this trip</a>
                  : <Link href={OWR.book(trip.id)} className={cn(goldButton, "mt-6 w-full")} data-testid="owr-trip-request">Request this trip</Link>
              ) : (
                <>
                  <button type="button" disabled className={cn(outlineButton, "mt-6 w-full")} data-testid="owr-trip-booked">Already booked</button>
                  {data.mine && <Link href={OWR.myTrips} className="mt-3 flex min-h-11 items-center justify-center text-sm font-semibold text-[#795B26] underline underline-offset-4" data-testid="owr-trip-my-trips">My trips</Link>}
                </>
              )}
              <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-[#625C50]"><ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#96712D]" /> Once the owner confirms, cancellation makes the fee, holding deposit and extra days non-refundable. If you might cancel, don't book. See the relocation fine print before requesting.</p>
            </div>
          </aside>

          <div className="min-w-0 lg:col-start-1 lg:row-start-2">
            {/* Route summary */}
            <div className="rounded-2xl border border-[#E3DACA] bg-[#F8F3E8] p-6 lg:mt-10" data-testid="owr-trip-route">
              <Eyebrow>Route</Eyebrow>
              <div className="relative grid grid-cols-[auto_1fr] gap-x-4 gap-y-8">
                <div aria-hidden="true" className="absolute left-[11px] top-6 h-[calc(100%-3rem)] border-l-2 border-dashed border-[#B08A45]" />
                <MapPin aria-hidden="true" className="relative z-10 h-6 w-6 rounded-full bg-[#F8F3E8] text-[#96712D]" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-[#625C50]">Pickup · from {shortDate(trip.earliestPickup)}</p>
                  <p className="text-xl font-semibold">{trip.originCity}, {trip.originState}</p>
                  {trip.originArea && <p className="text-sm text-[#625C50]">{trip.originArea}</p>}
                </div>
                <span aria-hidden="true" className="relative z-10 flex h-6 w-6 items-center justify-center rounded-full bg-[#141414] text-[10px] text-[#E0C791]">{trip.distanceMiles ? "≈" : "→"}</span>
                <p className="self-center text-sm text-[#625C50]">
                  {trip.distanceMiles ? `About ${trip.distanceMiles.toLocaleString()} miles · ` : ""}{trip.milesAllowed.toLocaleString()} miles allowed · {trip.daysAllowed} days
                </p>
                <MapPin aria-hidden="true" className="relative z-10 h-6 w-6 rounded-full bg-[#F8F3E8] text-[#242019]" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-[#625C50]">Drop-off · by {shortDate(trip.latestDropoff)}</p>
                  <p className="text-xl font-semibold">{trip.destCity}, {trip.destState}</p>
                  {trip.destArea && <p className="text-sm text-[#625C50]">{trip.destArea}</p>}
                </div>
              </div>
            </div>

            <div className="mt-8">
              <Eyebrow>Driver requirements</Eyebrow>
              <ul className="grid gap-2 sm:grid-cols-3" data-testid="owr-trip-requirements">
                {[`${minimumDriverAge(trip.vehicleType, trip.minAge)}+ years old`, "Valid full driver's license", "Clean driving record"].map(r => (
                  <li key={r} className="flex items-center gap-2 rounded-lg bg-[#F1EDE4] p-3 text-sm font-medium"><Check aria-hidden="true" className="h-4 w-4 shrink-0 text-[#96712D]" /> {r}</li>
                ))}
              </ul>
            </div>

            <section className="mt-8 space-y-4 text-sm leading-6 text-[#625C50]" aria-labelledby="trip-fine-print" data-testid="owr-trip-fine-print">
              <h2 id="trip-fine-print" className="font-serif text-2xl font-light text-[#242019]">Relocation fine print</h2>
              {POLICY_SECTIONS.map(section => <p key={section.title}><b className="text-[#242019]">{section.title}.</b> {section.text}</p>)}
              {TRIP_CARE.slice(1).map(section => <p key={section.title}><b className="text-[#242019]">{section.title}.</b> {section.text}</p>)}
              {trip.ownerTerms && <p><b className="text-[#242019]">Listing owner's terms.</b> {trip.ownerTerms}</p>}
              <div className="flex flex-col gap-x-6 sm:flex-row sm:flex-wrap">
                <Link href={OWR.contact} className={cn(finePrint, "inline-flex min-h-11 items-center")}>Need help? Contact our team</Link>
                <Link href={OWR.terms} className={cn(finePrint, "inline-flex min-h-11 items-center")}>Read the full booking terms</Link>
              </div>
            </section>
          </div>
        </div>
      </div>
    </OneWayPage>
  );
}
