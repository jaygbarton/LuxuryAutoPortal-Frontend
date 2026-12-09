/** One open trip, as it appears in the featured row and in the trips list. */
import { Link } from "wouter";
import { ArrowRight, CalendarDays, Fuel, Gauge } from "lucide-react";
import { card, smallOutline } from "@/components/one-way-rentals/layout";
import { cn } from "@/lib/utils";
import { OWR, tripImage, tripTitle, type Trip } from "@/lib/oneWayRentals/api";
import { money, shortDate } from "@/lib/oneWayRentals/pricing";

export function TripCard({ trip }: { trip: Trip }) {
  return (
    <article className={cn(card, "group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:border-[#C9B27C]")} data-testid={`owr-trip-card-${trip.id}`}>
      <div className="relative aspect-[3/2] overflow-hidden bg-[#EFEAE0]">
        <img src={tripImage(trip)} alt={tripTitle(trip)} loading="lazy" width={1200} height={800} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
        <div className="absolute left-3 top-3 rounded-full bg-[#141414]/85 px-3 py-1 text-xs font-bold text-[#E0C791] backdrop-blur">
          {money(trip.pricePerDay)}/day
        </div>
        {Number(trip.fuelReimbursement) > 0 && (
          <div className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-[#D3BC8D] px-3 py-1 text-xs font-bold text-[#201B12]">
            <Fuel aria-hidden="true" className="h-3 w-3" /> {money(trip.fuelReimbursement)} fuel
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        {trip.isPromo && <span className="w-fit rounded-full border border-[#E8DDC8] bg-[#F8F3E8] px-3 py-1 text-xs font-semibold text-[#795B26]">Special / promo · Non-refundable</span>}
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
          <span>{trip.originCity}, {trip.originState}</span>
          <ArrowRight aria-hidden="true" className="h-4 w-4 text-[#96712D]" /><span className="sr-only">to</span>
          <span>{trip.destCity}, {trip.destState}</span>
        </div>
        <h3 className="font-serif text-2xl font-light leading-tight">{tripTitle(trip)}</h3>
        <div className="mt-auto grid grid-cols-3 gap-2 border-t border-[#E3DACA] pt-3 text-xs text-[#625C50]">
          <span className="flex items-center gap-1"><CalendarDays aria-hidden="true" className="h-3.5 w-3.5" /> {shortDate(trip.earliestPickup)}</span>
          <span><b className="text-[#242019]">{trip.daysAllowed}</b> days{trip.extraDaysAvailable > 0 ? ` +${trip.extraDaysAvailable}` : ""}</span>
          <span className="flex items-center gap-1"><Gauge aria-hidden="true" className="h-3.5 w-3.5" /> {trip.milesAllowed.toLocaleString()} mi</span>
        </div>
        <Link href={OWR.trip(trip.id)} className={cn(smallOutline, "mt-2 w-full")} data-testid={`owr-trip-link-${trip.id}`}>View trip <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
      </div>
    </article>
  );
}
