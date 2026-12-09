/**
 * A city field for the trip search: type two letters and pick a US city.
 * Cities with open trips come first and show how many trips they have. When
 * no trip matches, it offers a deal alert for that route instead.
 */
import { useId, useState } from "react";
import { MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { OWR } from "@/lib/oneWayRentals/api";
import { alertCities, cityGroups, type CityRoute } from "@/lib/oneWayRentals/citySearch";
import { citySuggestions } from "@/lib/oneWayRentals/cityAutocomplete";

/** The deal-alert form on the section's home page, filled in with a route. */
export function dealAlertHref(route: { alertFrom: string; alertTo: string }) {
  const params = new URLSearchParams();
  if (route.alertFrom) params.set("alertFrom", route.alertFrom);
  if (route.alertTo) params.set("alertTo", route.alertTo);
  const query = params.toString();
  return query ? OWR.dealAlerts.replace("#", `?${query}#`) : OWR.dealAlerts;
}

export function CityCombobox({ direction, value, linkedCity, routes, loading, error, onChange }: {
  direction: "from" | "to";
  value: string;
  /** The city chosen in the other field, so suggestions only count trips on that route. */
  linkedCity: string;
  routes: CityRoute[];
  loading: boolean;
  error: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const id = useId();
  const suggestions = citySuggestions(routes, direction, linkedCity, value);
  const visible = open && value.trim().length >= 2;
  const hasTrips = cityGroups(routes, direction, linkedCity, value).length > 0;
  const pick = (city: string) => { onChange(city); setOpen(false); setActive(-1); };
  return (
    <div className="relative min-w-0" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }} data-testid={`owr-city-${direction}`}>
      <label className="flex min-h-14 items-center gap-2 rounded-lg px-3 py-3 text-[#242019] focus-within:ring-2 focus-within:ring-[#B08A45] sm:px-4 md:py-2">
        <MapPin aria-hidden="true" className="h-4 w-4 shrink-0 text-[#96712D]" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#625C50]">{direction}</span>
          <input role="combobox" aria-label={`${direction === "from" ? "From" : "To"} city`} aria-autocomplete="list"
            aria-expanded={visible} aria-controls={visible ? id : undefined} aria-activedescendant={visible && active >= 0 ? `${id}-${active}` : undefined}
            autoComplete="off" placeholder="City, ST" value={value}
            className="w-full min-w-0 bg-transparent text-base font-medium outline-none placeholder:font-normal placeholder:text-[#8A8375] md:text-sm"
            data-testid={`owr-city-${direction}-input`}
            onFocus={() => setOpen(true)} onChange={event => { onChange(event.target.value); setActive(-1); setOpen(true); }}
            onKeyDown={event => {
              if (event.key === "Escape") { event.preventDefault(); setOpen(false); setActive(-1); }
              if ((event.key === "ArrowDown" || event.key === "ArrowUp") && value.trim().length >= 2 && suggestions.length) {
                event.preventDefault(); setOpen(true);
                setActive(index => event.key === "ArrowDown" ? (index + 1) % suggestions.length : (index <= 0 ? suggestions.length - 1 : index - 1));
              }
              if (event.key === "Enter" && visible && active >= 0) {
                const selected = suggestions[active];
                if (selected) { event.preventDefault(); pick(selected.label); }
              }
            }} />
        </span>
      </label>
      {visible && <div className={cn("absolute top-full z-50 mt-1 w-72 max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-xl border border-[#E3DACA] bg-white text-left text-[#242019] shadow-[0_18px_40px_rgba(36,32,25,0.18)]", direction === "to" ? "right-0" : "left-0")}>
        <div id={id} role="listbox" aria-label={`${direction} city suggestions`} className="max-h-[min(360px,45dvh)] overflow-y-auto overscroll-contain">
          {suggestions.map((city, index) => <button key={city.label} id={`${id}-${index}`} type="button" role="option" aria-selected={active === index}
            onMouseDown={event => event.preventDefault()} onClick={() => pick(city.label)}
            className={cn("flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-[#F8F3E8] focus-visible:bg-[#F8F3E8] focus-visible:outline-none", active === index && "bg-[#F8F3E8]")}>
            <span className="min-w-0 whitespace-normal">{city.label}</span>
            {city.count > 0 && <span className="shrink-0 rounded bg-[#EFE4CC] px-1.5 py-0.5 text-[10px] font-semibold text-[#795B26]">{city.count} {city.count === 1 ? "trip" : "trips"}</span>}
          </button>)}
        </div>
        {!suggestions.length && <p className="px-3 py-3 text-sm text-[#625C50]">No matching cities</p>}
        {loading && <p role="status" className="px-3 py-2 text-xs text-[#625C50]">Checking available trips…</p>}
        {error && <p role="status" className="px-3 py-2 text-xs text-[#625C50]">Trip availability couldn't load.</p>}
        {!loading && !error && !hasTrips && <div className="border-t border-[#E3DACA] p-3 text-sm text-[#625C50]">
          {routes.length === 0 && <p className="mb-1">No trips listed yet.</p>}
          <span>No trips {direction} that city yet — </span>
          {/* A plain link: it goes to a part of the home page (#deal-alerts). */}
          <a href={dealAlertHref(alertCities(direction, value, linkedCity))} onClick={() => setOpen(false)}
            className="font-medium text-[#795B26] underline underline-offset-4" data-testid={`owr-city-${direction}-alert`}>get a deal alert</a>
        </div>}
      </div>}
    </div>
  );
}
