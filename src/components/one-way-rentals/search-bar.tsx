/**
 * The trip search: from, to and a pickup window. Searching opens the trips
 * list with the choice in the address bar, so a search can be shared.
 */
import { useState, type FormEvent } from "react";
import { useLocation, useSearch } from "wouter";
import { ArrowLeftRight, CalendarDays, Search } from "lucide-react";
import { CityCombobox } from "@/components/one-way-rentals/city-combobox";
import { goldButton } from "@/components/one-way-rentals/layout";
import { cn } from "@/lib/utils";
import { OWR, useOpenTrips } from "@/lib/oneWayRentals/api";
import { swapCities } from "@/lib/oneWayRentals/citySearch";

export type TripSearch = { from?: string; to?: string; start?: string; end?: string };

export function SearchBar({ initial, className }: { initial?: TripSearch; className?: string }) {
  const [location, navigate] = useLocation();
  const currentSearch = useSearch();
  const [from, setFrom] = useState(initial?.from ?? "");
  const [to, setTo] = useState(initial?.to ?? "");
  const [start, setStart] = useState(initial?.start ?? "");
  const [end, setEnd] = useState(initial?.end ?? "");
  const { data: routes = [], isLoading, isError } = useOpenTrips();

  function submit(event: FormEvent) {
    event.preventDefault();
    // On the trips list the filters already chosen (vehicle type, price, fuel, sort) stay as they are.
    const params = new URLSearchParams(location === OWR.trips ? currentSearch : "");
    for (const [key, value] of Object.entries({ from, to, start, end })) {
      if (value) params.set(key, value); else params.delete(key);
    }
    const query = params.toString();
    navigate(query ? `${OWR.trips}?${query}` : OWR.trips);
  }

  const dateInput = "min-h-11 w-full min-w-0 bg-transparent text-base font-medium text-[#242019] outline-none focus-visible:underline md:min-h-0 md:text-sm";
  return (
    <form onSubmit={submit} role="search" aria-label="Find a trip" data-testid="owr-search"
      className={cn("relative z-20 grid w-full grid-cols-1 gap-1 rounded-2xl border border-[#E3DACA] bg-white p-2 text-left shadow-[0_18px_50px_rgba(0,0,0,0.18)] md:grid-cols-[1fr_1fr_1.4fr_auto] md:divide-x md:divide-[#E3DACA]", className)}>
      <div className="col-span-1 grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center md:col-span-2">
        <CityCombobox direction="from" value={from} linkedCity={to} routes={routes} loading={isLoading} error={isError} onChange={setFrom} />
        <button type="button" aria-label="Swap origin and destination" title="Swap origin and destination" data-testid="owr-search-swap"
          className="flex h-11 w-11 items-center justify-center rounded-md text-[#795B26] transition-colors hover:bg-[#F8F3E8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#B08A45]"
          onClick={() => { const swapped = swapCities(from, to); setFrom(swapped.from); setTo(swapped.to); }}><ArrowLeftRight aria-hidden="true" className="h-4 w-4" /></button>
        <CityCombobox direction="to" value={to} linkedCity={from} routes={routes} loading={isLoading} error={isError} onChange={setTo} />
      </div>
      <div className="flex min-w-0 items-center gap-2 rounded-lg px-3 py-3 focus-within:ring-2 focus-within:ring-[#B08A45] sm:px-4 md:py-2">
        <CalendarDays aria-hidden="true" className="hidden h-4 w-4 shrink-0 text-[#96712D] sm:block" />
        <span className="flex w-full min-w-0 flex-col">
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#625C50]">Pickup between</span>
          <span className="flex gap-2">
            <input type="date" aria-label="Pickup from" className={dateInput} value={start} onChange={event => setStart(event.target.value)} data-testid="owr-search-start" />
            <input type="date" aria-label="Pickup until" className={dateInput} value={end} onChange={event => setEnd(event.target.value)} data-testid="owr-search-end" />
          </span>
        </span>
      </div>
      <button type="submit" className={cn(goldButton, "md:ml-1")} data-testid="owr-search-submit"><Search aria-hidden="true" className="h-4 w-4" /> Search deals</button>
    </form>
  );
}
