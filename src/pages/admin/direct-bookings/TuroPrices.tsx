import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DollarSign, Loader2, RefreshCw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { money, rentalApi } from "@/lib/directRental";
import { ROOT, SELECT, turoKey, when, type AgentStatus, type TuroPriceCar, type TuroPriceOverview } from "./shared";
import { PriceImportDialog } from "./PriceImport";

const HOURS = Array.from({ length: 24 }, (_, hour) => ({ hour, label: `${hour % 12 === 0 ? 12 : hour % 12}:00 ${hour < 12 ? "AM" : "PM"}` }));
const dayLabel = (day: string | null) => (day ? new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Prices that staff imported, not read by the agent. */
const imported = (car: TuroPriceCar) => car.days > 0 && car.lastStatus === "done" && car.lastNote === "Imported";

function carState(car: TuroPriceCar): { label: string; tone: string } {
  if (car.job === "working") return { label: "Being read now", tone: "border-sky-500 text-sky-600" };
  // Imported prices count exactly as read ones: a read still waiting for an agent, or a missing Turo link, does not hide them.
  if (imported(car) && !car.stale) return { label: "Imported", tone: "border-emerald-500 text-emerald-600" };
  if (car.job === "pending") return { label: "Waiting to be read", tone: "border-amber-500 text-amber-600" };
  if (car.days > 0 && car.stale) return { label: "Too old to use", tone: "border-red-400 text-red-500" };
  if (!car.hasListing) return { label: "No Turo link", tone: "border-zinc-400 text-zinc-500" };
  if (car.lastStatus === "failed") return { label: car.days > 0 ? "Last read failed" : "Could not be read", tone: "border-red-400 text-red-500" };
  if (car.days > 0) return { label: "Read", tone: "border-emerald-500 text-emerald-600" };
  return { label: "Not read yet", tone: "border-zinc-400 text-zinc-500" };
}

/** Prices from Turo: whether the booking page follows them, when they are read, and what was read for each car. */
export function TuroPricesPanel({ prices, agent }: { prices: TuroPriceOverview; agent: AgentStatus }) {
  const { toast } = useToast();
  const client = useQueryClient();
  const refresh = () => { void client.invalidateQueries({ queryKey: turoKey }); void client.invalidateQueries({ queryKey: [ROOT, "vehicles"] }); };
  const act = useMutation({
    mutationFn: (args: { path: string; method?: "POST" | "PUT"; body?: unknown; done: string | ((result: any) => string) }) => rentalApi<any>(`${ROOT}${args.path}`, args.method ?? "POST", args.body ?? {}),
    onSuccess: (result, args) => { toast({ title: typeof args.done === "function" ? args.done(result) : args.done }); refresh(); },
    onError: (error: Error) => { toast({ title: "Not saved", description: error.message, variant: "destructive" }); refresh(); },
  });
  const { settings, counts } = prices;
  const [days, setDays] = useState(String(settings.days));
  const [scope, setScope] = useState(settings.scope);
  const [hour, setHour] = useState(settings.hour);
  const [notes, setNotes] = useState(settings.notes);
  useEffect(() => { setDays(String(settings.days)); setScope(settings.scope); setHour(settings.hour); }, [settings.days, settings.scope, settings.hour]);
  useEffect(() => setNotes(settings.notes), [settings.notes]);
  const daysNumber = Math.round(Number(days));
  const daysProblem = !(daysNumber >= 14 && daysNumber <= 180) ? "Choose between 14 and 180 days." : null;
  const dirty = daysNumber !== settings.days || scope !== settings.scope || hour !== settings.hour;
  const online = agent.runners.some(r => r.online);
  const cannotRead = !agent.enabled ? "The Turo agent is switched off, so it is not reading prices. Import prices instead, or switch the agent on above."
    : !online ? "No office computer is connected, so the agent cannot read prices right now. Reads wait in line until one is running. Prices can be imported in the meantime." : null;
  const [importing, setImporting] = useState(false);
  // Cars that can have Turo prices: a Turo link for the agent to read, or prices already in (imported ones need no link).
  const priceable = prices.cars.filter(c => c.hasListing || c.days > 0).length;
  const queued = (result: { queued: number; alreadyWaiting: number; noListing: string[] }) =>
    result.queued ? `${plural(result.queued, "car")} lined up to be read` : result.alreadyWaiting ? "Those cars are already waiting to be read" : "No car with a Turo link to read";

  return (
    <Card data-turo-prices><CardContent className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-semibold"><DollarSign className="h-5 w-5" />Prices from Turo
            <Badge variant="outline" className={settings.enabled ? "border-emerald-500 text-emerald-600" : "border-zinc-400 text-zinc-500"}>{settings.enabled ? "In use" : "Not in use"}</Badge></h3>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Each car's Turo price for every day is kept here, so a renter pays the same daily price on our website as on Turo. The agent reads them from each car's Turo calendar, or you can import them from a list. Nothing on Turo is changed.</p>
        </div>
        <Button variant={settings.enabled ? "outline" : "default"} className="min-h-10" disabled={act.isPending}
          onClick={() => act.mutate({ path: "/turo-sync/prices", method: "PUT", body: { enabled: !settings.enabled }, done: settings.enabled ? "Back to the prices typed for each car" : "The booking page now follows Turo's prices" })}>
          {settings.enabled ? "Stop using Turo prices" : "Use Turo prices"}</Button>
      </div>

      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>{settings.enabled ? "A day Turo has been read for costs what Turo charges that day. Turo's discounts for longer trips are used too." : "While this is off, prices can still be read here so you can check them first. The booking page keeps using the price typed for each car."}</li>
        <li>A day that has not been read uses the price typed under Vehicles &gt; Listings. With no typed price, that day cannot be booked.</li>
        <li>A price that has not been re-read for {prices.maxAgeDays} days stops being used, so an old price never stays on the site.</li>
        {settings.enabled && agent.enabled && <li>Every night at {HOURS[settings.hour].label} every car is read again. Staff are emailed if any car could not be read.</li>}
        {settings.enabled && !agent.enabled && <li>The agent is switched off, so prices are not re-read at night. Import them again at least every {prices.maxAgeDays} days to keep them in use.</li>}
      </ul>

      <dl className="grid gap-3 text-sm sm:grid-cols-4" data-price-counts>
        <div><dt className="text-xs text-muted-foreground">Cars with Turo prices</dt><dd className="font-medium">{counts.read} of {priceable}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Last read</dt><dd>{prices.lastReadAt ? when(prices.lastReadAt) : "Never"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">In line</dt><dd>{counts.working ? `${counts.working} being read, ` : ""}{counts.waiting} waiting</dd></div>
        <div><dt className="text-xs text-muted-foreground">Need a look</dt><dd>{[counts.failed ? `${counts.failed} could not be read` : "", counts.stale ? `${counts.stale} too old` : "", counts.noListing ? `${counts.noListing} with no Turo link` : ""].filter(Boolean).join(", ") || "None"}</dd></div>
      </dl>
      {cannotRead && <p role="alert" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">{cannotRead}</p>}

      <div className="flex flex-wrap gap-2">
        <Button className="min-h-10" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ path: "/turo-sync/prices/read", done: queued })}>
          {act.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}Read prices now</Button>
        <Button className="min-h-10" variant="outline" onClick={() => setImporting(true)}><Upload className="mr-2 h-4 w-4" />Import prices</Button>
        {counts.waiting > 0 && <Button className="min-h-10" variant="ghost" disabled={act.isPending} onClick={() => act.mutate({ path: "/turo-sync/prices/cancel", done: (r: { cancelled: number }) => `${plural(r.cancelled, "waiting read")} cancelled` })}>Cancel the {plural(counts.waiting, "waiting read")}</Button>}
      </div>

      <div className="grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)_10rem_auto] sm:items-end">
        <label className="text-xs text-muted-foreground">Days ahead to read<Input aria-label="Days ahead to read" type="number" min={14} max={180} value={days} onChange={e => setDays(e.target.value)} className="mt-1 text-foreground" /></label>
        <label className="text-xs text-muted-foreground">Which cars<select aria-label="Which cars to read" value={scope} onChange={e => setScope(e.target.value as "all" | "listed")} className={`${SELECT} mt-1 block w-full text-foreground`}>
          <option value="all">Every car that has a Turo link</option><option value="listed">Only cars offered for direct booking</option></select></label>
        <label className="text-xs text-muted-foreground">Nightly read starts at<select aria-label="Nightly read starts at" value={hour} onChange={e => setHour(Number(e.target.value))} className={`${SELECT} mt-1 block w-full text-foreground`}>
          {HOURS.map(h => <option key={h.hour} value={h.hour}>{h.label}</option>)}</select></label>
        <Button variant={dirty ? "default" : "outline"} className="min-h-10" disabled={!dirty || !!daysProblem || act.isPending} onClick={() => act.mutate({ path: "/turo-sync/prices", method: "PUT", body: { days: daysNumber, scope, hour }, done: "Saved" })}>Save</Button>
        {dirty && daysProblem && <p role="alert" className="text-xs text-destructive sm:col-span-4">{daysProblem}</p>}
      </div>

      <div>
        <label className="text-sm font-medium" htmlFor="turo-price-notes">Where prices are on our Turo</label>
        <p className="text-xs text-muted-foreground">The agent reads this before every price read. Say where a day's price shows on the calendar and where the discounts for longer trips are, in your own words.</p>
        <Textarea id="turo-price-notes" value={notes} maxLength={4000} onChange={e => setNotes(e.target.value)} className="mt-2 min-h-20" />
        <Button variant="outline" className="mt-2 min-h-10" disabled={act.isPending || notes === settings.notes} onClick={() => act.mutate({ path: "/turo-sync/prices", method: "PUT", body: { notes }, done: "Notes saved" })}>Save notes</Button>
      </div>

      <details open={counts.read > 0 || counts.failed > 0}>
        <summary className="cursor-pointer text-sm font-medium">Each car's Turo prices ({prices.cars.length})</summary>
        {/* A list, not a table: on a phone each car's figures sit under its name instead of running off the side. */}
        <ul className="mt-3 divide-y rounded-md border" data-price-cars>
          {prices.cars.map(car => {
            const state = carState(car), d = car.discounts;
            const fact = (label: string, value: string) => <div><dt className="text-xs text-muted-foreground">{label}</dt><dd>{value}</dd></div>;
            return (
              <li key={car.carId} data-price-car={car.carId} className="grid gap-x-4 gap-y-2 p-3 text-sm xl:grid-cols-[minmax(0,1.2fr)_minmax(0,3.2fr)_auto] xl:items-start">
                <div className="min-w-0"><span className="block font-medium">{[car.year, car.name].filter(Boolean).join(" ")}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span>{[car.plate, `ID ${car.carId}`, car.listed ? "offered for direct booking" : ""].filter(Boolean).join(" · ")}</span><Badge variant="outline" className={state.tone}>{state.label}</Badge></span>
                  {car.lastStatus === "failed" && car.lastNote && <span className="mt-1 block break-words text-xs text-red-500">{car.lastNote}</span>}</div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-5">
                  {fact("Today", car.todayCents ? money(car.todayCents, 0) : "—")}
                  {fact("Range", car.minCents && car.maxCents ? (car.minCents === car.maxCents ? money(car.minCents, 0) : `${money(car.minCents, 0)} to ${money(car.maxCents, 0)}`) : "—")}
                  {fact("Read through", car.days > 0 ? `${dayLabel(car.through)} (${plural(car.days, "day")})` : "—")}
                  {fact("Discounts", d ? [d.threeDay ? `3+ days ${d.threeDay}%` : "", d.oneWeek ? `7+ days ${d.oneWeek}%` : "", d.oneMonth ? `30+ days ${d.oneMonth}%` : ""].filter(Boolean).join(", ") || "None" : "Not read")}
                  {fact(imported(car) ? "Imported" : "Last read", car.syncedAt ? when(car.syncedAt) : "—")}
                </dl>
                <div className="xl:text-right">{car.hasListing && !car.job && <Button variant="outline" size="sm" className="min-h-10" aria-label={`Read ${car.name} prices now`} disabled={act.isPending} onClick={() => act.mutate({ path: "/turo-sync/prices/read", body: { carIds: [car.carId] }, done: queued })}>Read now</Button>}</div>
              </li>
            );
          })}
        </ul>
        {counts.noListing > 0 && <p className="mt-2 text-xs text-muted-foreground">A car with no Turo link cannot be read by the agent. Add its Turo listing link on the car's record and it joins the next read. Its prices can be imported either way.</p>}
      </details>
      {importing && <PriceImportDialog maxAgeDays={prices.maxAgeDays} onClose={() => setImporting(false)} onSaved={refresh} />}
    </CardContent></Card>
  );
}
