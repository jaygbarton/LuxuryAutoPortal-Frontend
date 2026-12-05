import { useMemo, useState } from "react";
import { AlertTriangle, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { money, shortDay, toDay, wallLabel } from "@/lib/directRental";
import { CarPhoto, CHECK, dayLabel, Failed, Loading, openItems, PageHead, StatusBadge, TestBadge, tripEvents, useBookings, type CarCard, type Row, type TripEvent } from "./model";
import { SELECT } from "./shared";

const TONE: Record<TripEvent["tone"], string> = { go: "text-emerald-600 dark:text-emerald-400", warn: "text-amber-600 dark:text-amber-400", calm: "text-sky-600 dark:text-sky-400" };
/** "GMC Yukon XL 2023" from the list's "2023 GMC Yukon XL": make and model first, then the year, as hosts are used to. */
export const carFirst = (car: string) => { const match = /^(\d{4})\s+(.*)$/.exec(car.trim()); return match ? `${match[2]} ${match[1]}` : car; };
const matches = (row: Row, text: string) => !text || `${row.customer} ${row.reference} ${row.car} ${row.email} ${row.phone}`.toLowerCase().includes(text);

function VehicleFilter({ rows, value, onChange }: { rows: Row[]; value: string; onChange: (car: string) => void }) {
  const cars = useMemo(() => [...new Set(rows.map(row => row.car))].sort((a, b) => carFirst(a).localeCompare(carFirst(b))), [rows]);
  return (
    <select aria-label="Vehicle" className={`${SELECT} max-w-full`} value={value} onChange={e => onChange(e.target.value)}>
      <option value="">All vehicles</option>{cars.map(car => <option key={car} value={car}>{carFirst(car)}</option>)}
    </select>
  );
}
function TestsToggle({ tests, setTests }: { tests: boolean; setTests: (on: boolean) => void }) {
  return <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={tests} onChange={e => setTests(e.target.checked)} />Show test bookings</label>;
}

function TripCard({ event, card, onOpen }: { event: TripEvent; card?: CarCard; onOpen: (id: number) => void }) {
  const { row } = event, items = openItems(row);
  return (
    <li>
      <button type="button" data-trip-card={row.id} onClick={() => onOpen(row.id)} className="flex w-full items-stretch justify-between gap-3 rounded-lg border bg-card p-4 text-left hover:border-primary">
        <span className="min-w-0 flex-1">
          <span className={`flex flex-wrap items-center gap-2 text-sm font-semibold ${TONE[event.tone]}`} data-trip-line>{event.line}{row.isTest && <TestBadge />}
            {row.needsAttention && <AlertTriangle className="h-4 w-4 text-amber-500" aria-label="Needs attention" />}</span>
          {event.sub && <span className="block text-xs text-muted-foreground">{event.sub}</span>}
          <span className="mt-1 block truncate font-medium">{carFirst(row.car)}</span>
          <span className="block truncate text-sm text-muted-foreground">{row.locationName || "Pick-up location not set"}</span>
          <span className="block truncate text-sm">{row.customer || "No name yet"} <span className="text-muted-foreground">· {row.reference}</span></span>
          {items.length > 0 && <span className="mt-2 flex flex-wrap gap-1.5">{items.map(item => <span key={item} className="rounded-full border border-amber-500/60 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400">{item}</span>)}</span>}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <CarPhoto url={card?.photo} className="h-16 w-24 sm:h-20 sm:w-32" />
          {card?.plate && <span className="rounded border px-1.5 text-xs font-medium tracking-wide text-muted-foreground">{card.plate}</span>}
        </span>
      </button>
    </li>
  );
}

/** Trips > Booked: what happens next on every booked trip, a card for each, grouped by the day it happens. */
export function BookedView({ tests, setTests, onOpen }: { tests: boolean; setTests: (on: boolean) => void; onOpen: (id: number) => void }) {
  const list = useBookings(tests);
  const [vehicle, setVehicle] = useState("");
  const today = toDay(new Date());
  const all = list.data?.bookings ?? [];
  const live = all.filter(row => ["requested", "confirmed", "active"].includes(row.status));
  const events = useMemo(() => tripEvents(live.filter(row => !vehicle || row.car === vehicle), today), [live, vehicle, today]);
  const groups = useMemo(() => { const map = new Map<string, TripEvent[]>(); for (const event of events) map.set(event.day, [...(map.get(event.day) ?? []), event]); return [...map]; }, [events]);
  // Renters who started a checkout and have not finished it. Their dates are held for a short while.
  const started = all.filter(row => row.status === "pending" && (!vehicle || row.car === vehicle));
  return (
    <div className="space-y-5" data-booked>
      <PageHead title="Booked">Trips that are booked or under way, by the day something happens.</PageHead>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><VehicleFilter rows={[...live, ...started]} value={vehicle} onChange={setVehicle} /><TestsToggle tests={tests} setTests={setTests} /></div>
      {list.isLoading ? <Loading what="trips" /> : list.isError ? <Failed error={list.error} retry={() => void list.refetch()} />
        : groups.length === 0 && started.length === 0 ? <p className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">{vehicle ? "No booked trips for this vehicle." : "No booked trips. A booking appears here as soon as a renter makes one."}</p> : (
          <>
            {groups.map(([day, cards]) => (
              <section key={day} data-trip-day={day}>
                <h4 className="mb-2 text-base font-semibold">{dayLabel(day, today)}{dayLabel(day, today) !== shortDay(day) && <span className="ml-2 text-sm font-normal text-muted-foreground">{shortDay(day)}</span>}</h4>
                <ul className="space-y-2">{cards.map(event => <TripCard key={`${event.row.id}-${event.line}`} event={event} card={list.data?.cars?.[String(event.row.carId)]} onOpen={onOpen} />)}</ul>
              </section>
            ))}
            {started.length > 0 && (
              <section data-trips-started>
                <h4 className="mb-1 text-base font-semibold">Checkouts not finished</h4>
                <p className="mb-2 text-sm text-muted-foreground">Renters who started booking and have not paid yet. The dates are held for them for a short time, then released.</p>
                <ul className="space-y-2">{started.map(row => (
                  <li key={row.id}><button type="button" onClick={() => onOpen(row.id)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3 text-left text-sm hover:border-primary">
                    <span className="min-w-0"><span className="block truncate font-medium">{carFirst(row.car)}</span><span className="block truncate text-muted-foreground">{row.customer || "No name yet"} · {row.reference} · {wallLabel(row.start)}</span></span>
                    <span className="flex items-center gap-2">{row.isTest && <TestBadge />}<StatusBadge status={row.status} /></span></button></li>
                ))}</ul>
              </section>
            )}
          </>
        )}
    </div>
  );
}

/** Trips > History: trips that are over, and bookings that were cancelled or ran out, newest first. */
export function HistoryView({ tests, setTests, onOpen }: { tests: boolean; setTests: (on: boolean) => void; onOpen: (id: number) => void }) {
  const list = useBookings(tests);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [vehicle, setVehicle] = useState("");
  const past = (list.data?.bookings ?? []).filter(row => ["completed", "cancelled", "expired"].includes(row.status));
  const rows = past.filter(row => (!status || row.status === status) && (!vehicle || row.car === vehicle) && matches(row, search.trim().toLowerCase()))
    .sort((a, b) => b.end.localeCompare(a.end) || b.id - a.id);
  return (
    <div className="space-y-4" data-history>
      <PageHead title="History">Returned trips, and bookings that were cancelled or never finished. Newest first.</PageHead>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search history" placeholder="Search by name, email, phone, reference or car" className="pl-9" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <select aria-label="Status" className={SELECT} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">Returned, cancelled and expired</option><option value="completed">Returned</option><option value="cancelled">Cancelled</option><option value="expired">Expired</option>
        </select>
        <VehicleFilter rows={past} value={vehicle} onChange={setVehicle} /><TestsToggle tests={tests} setTests={setTests} />
      </div>
      {list.isLoading ? <Loading what="trips" /> : list.isError ? <Failed error={list.error} retry={() => void list.refetch()} />
        : rows.length === 0 ? <p className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">{past.length ? "No trips match." : "No past trips yet."}</p> : (
          <ul className="space-y-2" data-rental-list>
            {rows.map(row => {
              const items = openItems(row), card = list.data?.cars?.[String(row.carId)];
              return (
                <li key={row.id}>
                  <button type="button" onClick={() => onOpen(row.id)} className="grid w-full gap-x-5 gap-y-2 rounded-lg border bg-card p-4 text-left hover:border-primary md:grid-cols-[auto_1.3fr_1.2fr_1.4fr_auto] md:items-center">
                    <CarPhoto url={card?.photo} className="hidden h-12 w-[4.5rem] md:block" />
                    <span className="min-w-0"><span className="block truncate font-medium">{carFirst(row.car)}</span>
                      <span className="block text-xs text-muted-foreground">{wallLabel(row.start)} → {wallLabel(row.end)}</span></span>
                    <span className="min-w-0"><span className="block truncate text-sm">{row.customer || "No name yet"}</span><span className="block truncate text-xs text-muted-foreground">{row.reference}{row.phone ? ` · ${row.phone}` : ""}</span></span>
                    {items.length > 0
                      ? <span className="flex flex-wrap gap-1.5">{items.map(item => <span key={item} className="rounded-full border border-amber-500/60 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400">{item}</span>)}</span>
                      : <span className="text-xs text-muted-foreground">{row.paidCents > 0 ? `Paid ${money(row.paidCents)}` : "Nothing paid"}{(row.depositRefundedCents ?? 0) > 0 ? ` · ${money(row.depositRefundedCents ?? 0)} refunded` : ""}
                        <span className="block">License: {CHECK[row.licenseStatus]} · Insurance: {CHECK[row.insuranceStatus]}</span></span>}
                    <span className="flex items-center gap-2">{row.isTest && <TestBadge />}<StatusBadge status={row.status} /></span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
    </div>
  );
}
