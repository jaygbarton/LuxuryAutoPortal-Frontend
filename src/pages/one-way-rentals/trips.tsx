/**
 * Every open trip, with the search and filters kept in the address bar
 * (from, to, start, end, type, maxPrice, fuel, sort) so a search can be
 * bookmarked or shared.
 */
import { useLocation, useSearch } from "wouter";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Eyebrow, OneWayPage, card } from "@/components/one-way-rentals/layout";
import { SearchBar } from "@/components/one-way-rentals/search-bar";
import { TripCard } from "@/components/one-way-rentals/trip-card";
import { DealAlert } from "@/components/one-way-rentals/deal-alert";
import { cn } from "@/lib/utils";
import { BRAND, OWR, VEHICLE_TYPES, useOpenTrips, type Trip } from "@/lib/oneWayRentals/api";
import { matchesCity } from "@/lib/oneWayRentals/citySearch";

const SORTS = [
  { value: "soonest", label: "Soonest pickup" },
  { value: "cheapest", label: "Cheapest" },
  { value: "days", label: "Most days" },
] as const;
type Sort = (typeof SORTS)[number]["value"];
const MAX_PRICES = [undefined, 1, 5, 10];

const ORDER: Record<Sort, (a: Trip, b: Trip) => number> = {
  soonest: (a, b) => a.earliestPickup.localeCompare(b.earliestPickup),
  cheapest: (a, b) => a.pricePerDay - b.pricePerDay || a.deposit - b.deposit,
  days: (a, b) => b.daysAllowed - a.daysAllowed,
};

/** The search as written in the address bar. Anything unreadable counts as "not set". */
function readSearch(query: string) {
  const params = new URLSearchParams(query);
  const text = (key: string) => params.get(key) ?? "";
  const maxPrice = params.get("maxPrice") === null || params.get("maxPrice") === "" ? undefined : Number(params.get("maxPrice"));
  const sort = SORTS.find(option => option.value === params.get("sort"))?.value;
  return {
    from: text("from"), to: text("to"), start: text("start"), end: text("end"), type: text("type"),
    maxPrice: maxPrice !== undefined && Number.isFinite(maxPrice) ? maxPrice : undefined,
    fuel: params.get("fuel") === "true" || params.get("fuel") === "1",
    sort,
  };
}

const pill = (on: boolean) => cn(
  "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B08A45]",
  on ? "border-[#D3BC8D] bg-[#D3BC8D] text-[#201B12]" : "border-[#CDBE9F] bg-white text-[#242019] hover:border-[#B08A45]",
);

export default function Trips() {
  const query = useSearch();
  const [, navigate] = useLocation();
  const s = readSearch(query);
  const { data: trips, isLoading, isError } = useOpenTrips();

  /** Changes part of the search in the address bar; `undefined` removes that part. */
  const set = (patch: Record<string, string | undefined>) => {
    const params = new URLSearchParams(query);
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) params.delete(key); else params.set(key, value);
    }
    const next = params.toString();
    navigate(next ? `${OWR.trips}?${next}` : OWR.trips, { replace: true });
  };

  const found = (trips ?? [])
    .filter(t => (!s.start || t.latestDropoff >= s.start) && (!s.end || t.earliestPickup <= s.end)
      && (!s.type || t.vehicleType === s.type) && (s.maxPrice === undefined || t.pricePerDay <= s.maxPrice)
      && (!s.fuel || Number(t.fuelReimbursement) > 0) && matchesCity(t, "from", s.from) && matchesCity(t, "to", s.to))
    .sort((a, b) => ORDER[s.sort ?? "soonest"](a, b) || a.id - b.id);

  return (
    <OneWayPage testId="page-owr-trips" title={`Relocation deals | ${BRAND.name}`}
      description="Browse one-way vehicle relocation deals. Filter by city, date, vehicle type, price and fuel included.">
      <div className="relative z-10 border-b border-[#E8DDC8] bg-[#F6F1E6]">
        <div className="mx-auto max-w-7xl px-5 py-12 text-center sm:px-8 sm:py-16">
          <Eyebrow center>Relocation deals</Eyebrow>
          <h1 className="font-serif text-4xl font-light leading-[1.1] text-[#242019] sm:text-5xl">Where do you want to go?</h1>
          <div className="mt-6">
            <SearchBar key={JSON.stringify([s.from, s.to, s.start, s.end])} initial={s} className="shadow-[0_10px_30px_rgba(36,32,25,0.08)]" />
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 sm:px-8 sm:py-12 lg:grid-cols-[260px_1fr]">
        <aside className="space-y-7" aria-label="Filters" data-testid="owr-trip-filters">
          <div role="group" aria-labelledby="owr-filter-type">
            <p id="owr-filter-type" className="mb-3 text-sm font-bold">Vehicle type</p>
            <div className="flex flex-wrap gap-2">
              {[{ value: "", label: "All" }, ...VEHICLE_TYPES].map(t => (
                <button type="button" key={t.value} aria-pressed={s.type === t.value} onClick={() => set({ type: t.value || undefined })}
                  className={pill(s.type === t.value)} data-testid={`owr-filter-type-${t.value || "all"}`}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div role="group" aria-labelledby="owr-filter-price">
            <p id="owr-filter-price" className="mb-3 text-sm font-bold">Max price per day</p>
            <div className="flex flex-wrap gap-2">
              {MAX_PRICES.map(p => (
                <button type="button" key={String(p)} aria-pressed={s.maxPrice === p} onClick={() => set({ maxPrice: p === undefined ? undefined : String(p) })}
                  className={pill(s.maxPrice === p)} data-testid={`owr-filter-price-${p ?? "any"}`}>
                  {p ? `$${p}` : "Any"}
                </button>
              ))}
            </div>
          </div>
          <div className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-[#E3DACA] bg-white p-3">
            <Label htmlFor="owr-filter-fuel" className="flex min-h-8 flex-1 cursor-pointer items-center font-bold">Fuel included</Label>
            <Switch id="owr-filter-fuel" checked={s.fuel} onCheckedChange={on => set({ fuel: on ? "true" : undefined })} data-testid="owr-filter-fuel"
              className="relative after:absolute after:-inset-x-1 after:-inset-y-2.5 after:content-[''] data-[state=checked]:bg-[#B08A45] data-[state=unchecked]:bg-[#D9CEB8] focus-visible:ring-[#B08A45] [&>span]:bg-white" />
          </div>
          <div className={cn(card, "hidden p-4 lg:block")}><DealAlert compact /></div>
        </aside>

        <div>
          <div className="mb-6 flex items-center justify-between gap-4">
            <p className="text-sm text-[#625C50]" role="status" data-testid="owr-trip-count">{isLoading ? "Loading…" : isError ? "Trips unavailable" : `${found.length} deal${found.length === 1 ? "" : "s"} found`}</p>
            <select aria-label="Sort trips" value={s.sort ?? "soonest"} onChange={event => set({ sort: event.target.value })} data-testid="owr-trip-sort"
              className="h-11 w-44 rounded-md border border-[#D9CEB8] bg-white px-3 text-sm text-[#171717] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B08A45]">
              {SORTS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
          {!isLoading && found.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#CDBE9F] bg-white p-6 text-center sm:p-10" data-testid="owr-trips-empty">
              <h2 className="font-serif text-2xl font-light">{isError ? "Trips couldn't load" : "No trips available just yet"}</h2>
              <p className="mt-2 text-[#625C50]">{isError ? "Please try again shortly." : "Check back soon, or save the route you'd love to drive."}</p>
              <div className="mx-auto mt-6 max-w-md text-left"><DealAlert compact key={JSON.stringify([s.from, s.to])} initial={{ from: s.from, to: s.to }} /></div>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3" data-testid="owr-trip-list">
              {found.map(t => <TripCard key={t.id} trip={t} />)}
            </div>
          )}
        </div>
      </div>
    </OneWayPage>
  );
}
