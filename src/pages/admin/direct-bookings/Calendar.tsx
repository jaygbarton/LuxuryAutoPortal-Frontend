import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, ExternalLink, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays, fromDay, money, rentalApi, toDay, wallLabel } from "@/lib/directRental";
import { CarPhoto, Failed, Loading, PageHead, STATUS, type Status } from "./model";
import { ROOT, SELECT, when } from "./shared";

interface CalendarCar { id: number; name: string; year: number | null; plate: string | null; photo: string | null; cents: number[]; /** Already taken off the prices, in percent. */ priceDiscountPercent?: number; sources: string; turoReadAt: string | null; baseCents: number; offered: boolean }
interface CalendarBar { carId: number; kind: "direct" | "turo" | "block" | "maintenance"; start: string; end: string | null; ref: string; label: string; status: string }
interface CalendarData { from: string; to: string; today: string; turoPrices: boolean; cars: CalendarCar[]; bars: CalendarBar[] }
type Picked = { type: "price"; car: CalendarCar; index: number } | { type: "bar"; car: CalendarCar; bar: CalendarBar };

/** One day is this wide, one car this tall. */
const CELL = 56, ROW = 60, HEAD = 60, BUFFER = 10;
/** A little over 13 months in one go, so the grid scrolls a year ahead without loading again. */
const SPAN_DAYS = 419;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const BAR: Record<CalendarBar["kind"], { tone: string; name: string }> = {
  direct: { tone: "bg-primary text-primary-foreground border-primary", name: "Direct booking" },
  turo: { tone: "bg-sky-600 text-white border-sky-700", name: "Turo trip" },
  block: { tone: "bg-zinc-400 text-zinc-950 border-zinc-500 dark:bg-zinc-600 dark:text-zinc-50", name: "Blocked off" },
  maintenance: { tone: "bg-zinc-400 text-zinc-950 border-zinc-500 dark:bg-zinc-600 dark:text-zinc-50", name: "Maintenance" },
};
const monthStart = (day: string, shift = 0) => { const d = fromDay(`${day.slice(0, 7)}-01`); d.setMonth(d.getMonth() + shift); return toDay(d); };
const dayNumber = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / 86_400_000;
/** Where a moment sits on the grid, in days from the first column. */
const position = (wall: string, from: string) => dayNumber(wall.slice(0, 10)) - dayNumber(from) + (Number(wall.slice(11, 13)) * 60 + Number(wall.slice(14, 16) || 0)) / 1440;
const carTitle = (car: Pick<CalendarCar, "name" | "year">) => [car.name, car.year].filter(Boolean).join(" ");

function sourceText(car: CalendarCar, index: number, turoOn: boolean): string {
  const text = plainSourceText(car, index, turoOn);
  return car.priceDiscountPercent && car.cents[index] ? `${text} Shown after the ${car.priceDiscountPercent}% price discount.` : text;
}
function plainSourceText(car: CalendarCar, index: number, turoOn: boolean): string {
  switch (car.sources[index]) {
    case "t": return `Turo's price for this day${car.turoReadAt ? `, brought in ${when(car.turoReadAt)}` : ""}. It is the price on the booking page.`;
    case "d": return "A price typed for this day on the car's rental listing. It is the price on the booking page.";
    case "b": return `The car's typed daily price (${money(car.baseCents)}).${turoOn ? " There is no fresh Turo price for this day." : ""}`;
    default: return "No price. Renters cannot book this car for this day until it has a typed price or Turo prices.";
  }
}

/**
 * The calendar, laid out like a host's: a row for each car offered for direct booking, a column for each day
 * with that day's direct price, and a bar across the days of everything that holds the car.
 */
export function CalendarView({ onOpenBooking }: { onOpenBooking: (id: number) => void }) {
  const [from, setFrom] = useState(() => monthStart(toDay(new Date()), -1));
  const to = addDays(from, SPAN_DAYS);
  const data = useQuery({ queryKey: [ROOT, "calendar", from], staleTime: 30_000, refetchInterval: 120_000, placeholderData: previous => previous,
    queryFn: () => rentalApi<CalendarData>(`${ROOT}/host/calendar?from=${from}&to=${to}`) });
  const view = data.data?.from === from ? data.data : undefined;
  const today = view?.today ?? toDay(new Date());
  const [search, setSearch] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [show, setShow] = useState<"" | "direct" | "turo" | "blocked">("");
  const [status, setStatus] = useState("");
  const [picked, setPicked] = useState<Picked | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [first, setFirst] = useState(0);
  const [width, setWidth] = useState(1200);
  /** The day to bring to the left edge once the grid is on screen. */
  const [target, setTarget] = useState<string | null>(null);

  const days = useMemo(() => Array.from({ length: SPAN_DAYS + 1 }, (_, i) => {
    const day = addDays(from, i), date = fromDay(day);
    return { day, weekday: WEEKDAYS[date.getDay()], number: date.getDate(), month: MONTHS[date.getMonth()], year: date.getFullYear(), weekend: date.getDay() === 0 || date.getDay() === 6 };
  }), [from]);
  const cars = useMemo(() => (view?.cars ?? []).filter(car => (!vehicle || String(car.id) === vehicle)
    && (!search.trim() || `${car.year ?? ""} ${car.name} ${car.plate ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()))), [view, vehicle, search]);
  const barsOf = useMemo(() => {
    const map = new Map<number, CalendarBar[]>();
    for (const bar of view?.bars ?? []) {
      if (show && (show === "blocked" ? bar.kind !== "block" && bar.kind !== "maintenance" : bar.kind !== show)) continue;
      if (status && bar.kind === "direct" && bar.status !== status) continue;
      map.set(bar.carId, [...(map.get(bar.carId) ?? []), bar]);
    }
    return map;
  }, [view, show, status]);

  const goTo = (day: string) => {
    // Outside what is loaded: load the months around it, then bring it into view.
    if (day < from || day > addDays(to, -31)) setFrom(monthStart(day, -1));
    setTarget(day);
  };
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box || !view) return;
    const day = target ?? (first === 0 ? today : null);
    if (!day) return;
    const index = Math.max(0, Math.round(dayNumber(day) - dayNumber(from)));
    box.scrollLeft = index * CELL;
    setFirst(index); setTarget(null);
    // Runs when the grid arrives and when a day is asked for, not on every scroll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.from, target]);
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const measure = () => setWidth(box.clientWidth);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [view?.from]);
  const onScroll = () => { const box = scroller.current; if (box) { const index = Math.floor(box.scrollLeft / CELL); if (index !== first) setFirst(index); } };

  const a = Math.max(0, first - BUFFER), b = Math.min(days.length, first + Math.ceil(width / CELL) + BUFFER);
  const shown = days.slice(a, b);
  const visibleMonth = days[Math.min(days.length - 1, Math.max(0, first))]?.day.slice(0, 7) ?? today.slice(0, 7);
  const todayIndex = Math.round(dayNumber(today) - dayNumber(from));
  const trackWidth = days.length * CELL;

  const pickCell = (event: React.MouseEvent<HTMLDivElement>) => {
    const cell = (event.target as HTMLElement).closest<HTMLElement>("[data-cell]");
    if (!cell) return;
    const car = cars.find(c => c.id === Number(cell.dataset.car));
    if (car) setPicked({ type: "price", car, index: Number(cell.dataset.cell) });
  };

  return (
    <div className="space-y-4" data-host-calendar>
      <PageHead title="Calendar">Each day's direct price for every car on the booking page, and what holds the car: direct bookings, Turo trips, block-offs and maintenance.</PageHead>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => goTo(monthStart(`${visibleMonth}-01`, -1))}><ChevronLeft className="h-4 w-4" /></Button>
          <input type="month" aria-label="Month" value={visibleMonth} onChange={e => { if (/^\d{4}-\d{2}$/.test(e.target.value)) goTo(`${e.target.value}-01`); }} className={`${SELECT} w-[11.25rem]`} />
          <Button variant="outline" size="icon" aria-label="Next month" onClick={() => goTo(monthStart(`${visibleMonth}-01`, 1))}><ChevronRight className="h-4 w-4" /></Button>
          <Button variant="outline" className="ml-1" onClick={() => goTo(today)}>Today</Button>
        </div>
        <div className="relative min-w-[11rem] flex-1 basis-full sm:basis-0"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search the calendar" placeholder="Search make, model or plate" className="pl-9" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <select aria-label="Vehicle" className={`${SELECT} min-w-[9.5rem] max-w-full flex-1 sm:flex-none`} value={vehicle} onChange={e => setVehicle(e.target.value)}>
          <option value="">All vehicles</option>{(view?.cars ?? []).map(car => <option key={car.id} value={car.id}>{carTitle(car)}{car.plate ? ` · ${car.plate}` : ""}</option>)}
        </select>
        <select aria-label="Show" className={`${SELECT} min-w-[9.5rem] flex-1 sm:flex-none`} value={show} onChange={e => setShow(e.target.value as typeof show)}>
          <option value="">All trips and blocks</option><option value="direct">Direct bookings</option><option value="turo">Turo trips</option><option value="blocked">Block-offs and maintenance</option>
        </select>
        <select aria-label="Booking status" className={`${SELECT} min-w-[9.5rem] flex-1 sm:flex-none`} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">Any booking status</option>{(["pending", "requested", "confirmed", "active"] as Status[]).map(s => <option key={s} value={s}>{STATUS[s].label}</option>)}
        </select>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="What the colors mean">
        {(["direct", "turo", "block"] as const).map(kind => <li key={kind} className="flex items-center gap-1.5"><span className={`inline-block h-3 w-6 rounded-sm border ${BAR[kind].tone}`} />{kind === "block" ? "Block-off or maintenance" : BAR[kind].name}</li>)}
        <li className="flex items-center gap-1.5"><span className="inline-block h-3 w-6 rounded-sm bg-primary/25" />Today</li>
        {view && <li>{view.turoPrices ? "Prices: Turo's where they are fresh, the typed price otherwise." : "Prices: the typed prices (Turo's prices are not in use)."}</li>}
        {view?.cars.some(car => car.priceDiscountPercent) && <li data-calendar-discount>Price discounts are already taken off.</li>}
      </ul>

      {data.isLoading || (!view && data.isFetching) ? <Loading what="the calendar" /> : data.isError && !view ? <Failed error={data.error} retry={() => void data.refetch()} />
        : cars.length === 0 ? <p className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">{view?.cars.length ? "No cars match." : "No cars are ticked for direct booking yet. Tick them under Vehicles > Listings."}</p> : (
        <div ref={scroller} onScroll={onScroll} data-calendar-grid className="max-h-[70vh] overflow-auto rounded-lg border bg-card overscroll-x-contain" tabIndex={0} aria-label="Calendar. One row for each car, one column for each day. Scrolls sideways.">
          <div style={{ width: `calc(var(--car-col) + ${trackWidth}px)` }} className="[--car-col:7.75rem] sm:[--car-col:14rem]">
            <div className="sticky top-0 z-30 flex border-b bg-card" style={{ height: HEAD }}>
              <div className="sticky left-0 z-40 flex w-[var(--car-col)] shrink-0 items-end border-r bg-card px-2 pb-1 text-xs font-medium text-muted-foreground">{cars.length} {cars.length === 1 ? "car" : "cars"}</div>
              <div className="relative" style={{ width: trackWidth }}>
                {shown.map((d, i) => {
                  const index = a + i, isToday = index === todayIndex;
                  return (
                    <div key={d.day} data-day-head={d.day} {...(isToday ? { "data-today": "" } : {})} style={{ left: index * CELL, width: CELL, height: HEAD }}
                      className={`absolute top-0 flex flex-col items-center justify-end border-r pb-1 text-xs ${isToday ? "bg-primary font-semibold text-primary-foreground" : d.weekend ? "bg-muted/70 text-muted-foreground" : "text-muted-foreground"}`}>
                      {(d.number === 1 || index === first) && <span className="absolute left-1 top-0.5 whitespace-nowrap text-[10px] font-semibold uppercase tracking-wide">{d.month}{d.month === "Jan" || index === first ? ` ${d.year}` : ""}</span>}
                      <span>{d.weekday}</span><span className={`text-sm ${isToday ? "" : "text-foreground"}`}>{d.number}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            <div onClick={pickCell}>
              {cars.map(car => (
                <div key={car.id} data-calendar-car={car.id} className="flex border-b last:border-b-0" style={{ height: ROW }}>
                  <div className="sticky left-0 z-20 flex w-[var(--car-col)] shrink-0 items-center gap-2 border-r bg-card px-2">
                    <CarPhoto url={car.photo} className="hidden h-10 w-14 sm:block" />
                    <span className="min-w-0"><span className="block truncate text-xs font-medium sm:text-sm" title={carTitle(car)}>{carTitle(car)}</span>
                      <span className="block truncate text-xs text-muted-foreground">{car.plate ?? "No plate"}{car.offered ? "" : " · not offered"}</span></span>
                  </div>
                  <div className="relative" style={{ width: trackWidth }}>
                    {shown.map((d, i) => {
                      const index = a + i, cents = car.cents[index] ?? 0;
                      return (
                        <button type="button" tabIndex={-1} key={d.day} data-cell={index} data-car={car.id} style={{ left: index * CELL, width: CELL, height: ROW }}
                          aria-label={`${carTitle(car)}, ${d.weekday} ${d.month} ${d.number}: ${cents ? money(cents, 0) : "no price"}`}
                          className={`absolute top-0 flex items-start justify-center border-r pt-1.5 text-xs hover:bg-primary/20 ${index === todayIndex ? "bg-primary/15" : d.weekend ? "bg-muted/60" : ""} ${cents ? "" : "text-muted-foreground"}`}>
                          {cents ? money(cents, 0) : "—"}
                        </button>
                      );
                    })}
                    {(barsOf.get(car.id) ?? []).map((bar, i) => {
                      const s = Math.max(0, position(bar.start, from)), e = Math.min(days.length, bar.end ? position(bar.end, from) : days.length);
                      if (e <= s || e < a || s > b) return null;
                      const label = bar.kind === "turo" ? `${bar.label} · Turo` : bar.label || BAR[bar.kind].name;
                      return (
                        <button type="button" key={`${bar.kind}-${bar.ref}-${bar.start}-${i}`} data-bar={bar.kind} data-bar-ref={bar.ref} title={`${BAR[bar.kind].name}: ${label}`}
                          style={{ left: s * CELL + 1, width: Math.max(14, (e - s) * CELL - 2), top: ROW - 30 }}
                          onClick={event => { event.stopPropagation(); if (bar.kind === "direct" && Number(bar.ref)) onOpenBooking(Number(bar.ref)); else setPicked({ type: "bar", car, bar }); }}
                          className={`absolute z-10 h-6 overflow-hidden whitespace-nowrap rounded-md border px-2 text-left text-xs font-medium leading-6 shadow-sm ${BAR[bar.kind].tone}`}>
                          <span className="sticky left-[calc(var(--car-col)+0.5rem)]">{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {picked && (
        <div role="status" data-calendar-detail className="fixed inset-x-3 bottom-20 z-50 mx-auto max-w-md md:bottom-4 rounded-lg border bg-popover p-4 text-sm text-popover-foreground shadow-lg">
          <Button variant="ghost" size="icon" aria-label="Close" className="absolute right-1 top-1" onClick={() => setPicked(null)}><X className="h-4 w-4" /></Button>
          {picked.type === "price" ? (
            <>
              <p className="pr-8 font-medium">{carTitle(picked.car)}{picked.car.plate ? ` · ${picked.car.plate}` : ""}</p>
              <p className="mt-1">{fromDay(days[picked.index].day).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}:{" "}
                <strong>{picked.car.cents[picked.index] ? money(picked.car.cents[picked.index]) : "no price"}</strong></p>
              <p className="mt-1 text-muted-foreground" data-price-source>{sourceText(picked.car, picked.index, view?.turoPrices === true)}</p>
            </>
          ) : (
            <>
              <p className="pr-8 font-medium">{BAR[picked.bar.kind].name}{picked.bar.label && picked.bar.kind === "turo" ? `: ${picked.bar.label}` : ""}</p>
              <p className="mt-1">{carTitle(picked.car)}{picked.car.plate ? ` · ${picked.car.plate}` : ""}</p>
              <p className="mt-1 text-muted-foreground">{wallLabel(picked.bar.start)} to {picked.bar.end ? wallLabel(picked.bar.end) : "no end date set"}</p>
              {picked.bar.kind === "turo" && picked.bar.ref && <a className="mt-2 inline-flex items-center underline" href={`https://turo.com/reservation/${encodeURIComponent(picked.bar.ref)}/details`} target="_blank" rel="noreferrer">Open Turo trip {picked.bar.ref}<ExternalLink className="ml-1 h-3.5 w-3.5" /></a>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
