/** Vehicles (listings, locations, extras) and Settings (agreement terms, booking page) of Direct Bookings. */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { BOOKING_PAGE, money, rentalApi } from "@/lib/directRental";
import { Failed, Loading, PageHead, toCents } from "./model";
import { ROOT, SELECT } from "./shared";

interface Terms { terms: string; isDefault: boolean; defaultTerms: string; version?: string; changes?: { version: string; changes: string[] }[]; discountClause?: string; hasDiscountClause?: boolean }
/** Settings > Agreement terms: the wording printed on every agreement signed from now on. */
export function TermsView() {
  const { toast } = useToast();
  const client = useQueryClient();
  const terms = useQuery({ queryKey: [ROOT, "terms"], queryFn: () => rentalApi<Terms>(`${ROOT}/terms`) });
  const [text, setText] = useState<string | null>(null);
  const value = text ?? terms.data?.terms ?? "";
  const clause = terms.data?.discountClause;
  /** Puts the length-of-trip clause at the end of the Charges section, or at the end when the terms have no such section. */
  const addClause = () => {
    const sections = value.split(/\n(?=## )/), at = sections.findIndex(s => /^## .*charges/i.test(s));
    if (at < 0) return setText(`${value.trimEnd()}\n\n${clause}\n`);
    sections[at] = `${sections[at].trimEnd()}\n\n${clause}\n`;
    setText(sections.join("\n"));
  };
  const save = useMutation({
    mutationFn: () => rentalApi(`${ROOT}/terms`, "PUT", { terms: value }),
    onSuccess: async () => { toast({ title: "Agreement terms saved" }); await client.invalidateQueries({ queryKey: [ROOT, "terms"] }); setText(null); },
    onError: (error: Error) => toast({ title: "Terms not saved", description: error.message, variant: "destructive" }),
  });
  return (
    <div className="space-y-4" data-terms>
      <PageHead title="Agreement terms">These terms print on every agreement signed from now on. Agreements already signed keep the terms they were signed with. Start each section with a line beginning "## " followed by its title; separate paragraphs with a blank line.</PageHead>
      {terms.isLoading ? <Loading what="terms" /> : terms.isError ? <Failed error={terms.error} retry={() => void terms.refetch()} /> : (
        <>
          {terms.data?.changes?.length ? (
            <details data-terms-changes className="rounded-md border bg-card p-3 text-sm" open>
              <summary className="cursor-pointer font-medium">Standard terms {terms.data.version}: what changed</summary>
              {terms.data.changes.map(entry => <div key={entry.version} className="mt-2"><p className="text-xs font-semibold text-muted-foreground">{entry.version}</p>
                <ul className="list-disc space-y-1 pl-5">{entry.changes.map(line => <li key={line}>{line}</li>)}</ul></div>)}
            </details>
          ) : null}
          {clause && !value.includes(clause) && (
            <div role="alert" data-terms-missing-clause className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
              <p className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" /><span>These terms were edited and do not have the new paragraph on length-of-trip discounts, so agreements signed now do not carry it: "{clause}"</span></p>
              <Button size="sm" variant="outline" className="mt-2 min-h-10" onClick={addClause}>Add the paragraph to the Charges section</Button>
            </div>
          )}
          <Textarea aria-label="Agreement terms" value={value} onChange={e => setText(e.target.value)} className="min-h-[55vh] font-mono text-xs leading-5" />
          <div className="flex flex-wrap justify-between gap-2">
            <Button variant="outline" onClick={() => setText(terms.data?.defaultTerms ?? "")} disabled={value === terms.data?.defaultTerms}><RotateCcw className="mr-2 h-4 w-4" />Restore standard terms</Button>
            <div className="flex gap-2"><Button variant="ghost" onClick={() => setText(null)} disabled={text === null}>Discard changes</Button>
              <Button onClick={() => save.mutate()} disabled={save.isPending || !value.trim() || text === null || value === terms.data?.terms}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save terms</Button></div>
          </div>
        </>
      )}
    </div>
  );
}

interface FleetCar { id: number; name: string; year: number | null; plate: string | null; locationTag: string | null; listed: boolean; dailyCents: number;
  threeDayPercent: number; oneWeekPercent: number; oneMonthPercent: number; eligible: boolean; offered: boolean;
  /** The car's own price discount; the one in force (the bigger of its own and the one on every vehicle); its typed daily price after that. */
  priceDiscountPercent?: number; priceDiscountInForce?: number; discountedDailyCents?: number;
  /** Why a ticked car cannot be booked, or what is missing on its record. */
  problems?: { text: string; blocks: boolean }[];
  /** The car's prices as last read from Turo; inUse when the booking page is using them. */
  turo?: { todayCents: number | null; minCents: number | null; maxCents: number | null; days: number; syncedAt: string | null; stale: boolean; hasListing: boolean; inUse: boolean } | null }
interface Fleet { turoPrices?: boolean; priceDiscounts?: { allPercent: number; maxPercent: number }; vehicles: FleetCar[] }
const wholePercent = (value: string, max = 90) => Math.min(max, Math.max(0, Math.round(Number(value) || 0)));
/** "25% off now: $75.00 a day instead of $100.00." Nothing when no price discount is in force on the car. */
function discountLine(car: FleetCar): string | null {
  const off = car.priceDiscountInForce ?? 0;
  if (!off) return null;
  const from = (car.priceDiscountPercent ?? 0) < off ? ", from the discount on every vehicle" : "";
  if (car.turo?.inUse) return `${off}% off Turo's daily prices now${from}`;
  return car.dailyCents && car.discountedDailyCents ? `${off}% off now${from}: ${money(car.discountedDailyCents)} a day instead of ${money(car.dailyCents)}` : `${off}% off now${from}`;
}
function turoLine(car: FleetCar, turoPrices: boolean): string | null {
  const t = car.turo;
  if (!t || !t.days) return turoPrices && car.eligible ? (t && !t.hasListing ? "No Turo link, so the typed price is used" : "Turo prices not read yet") : null;
  const range = t.minCents && t.maxCents ? (t.minCents === t.maxCents ? money(t.minCents, 0) : `${money(t.minCents, 0)} to ${money(t.maxCents, 0)}`) : "";
  if (t.stale) return `Turo prices are too old to use (${range})`;
  return `Turo: ${t.todayCents ? `${money(t.todayCents, 0)} today, ` : ""}${range} over ${t.days} days${t.inUse ? "" : " (not in use)"}`;
}
function VehicleRow({ car, turoPrices }: { car: FleetCar; turoPrices: boolean }) {
  const { toast } = useToast();
  const client = useQueryClient();
  const [listed, setListed] = useState(car.listed);
  const [price, setPrice] = useState(car.dailyCents ? (car.dailyCents / 100).toFixed(2) : "");
  const [discounts, setDiscounts] = useState({ threeDayPercent: car.threeDayPercent, oneWeekPercent: car.oneWeekPercent, oneMonthPercent: car.oneMonthPercent });
  const [priceOff, setPriceOff] = useState(car.priceDiscountPercent ?? 0);
  const cents = price.trim() ? toCents(price) : 0;
  const dirty = priceOff !== (car.priceDiscountPercent ?? 0) || listed !== car.listed || cents !== car.dailyCents || discounts.threeDayPercent !== car.threeDayPercent || discounts.oneWeekPercent !== car.oneWeekPercent || discounts.oneMonthPercent !== car.oneMonthPercent;
  // With Turo's prices in use and read for this car, it can be offered without a typed price.
  const problem = cents == null ? "Enter a price such as 165 or 165.00." : listed && !cents && !car.turo?.inUse ? "Enter a daily price to switch this vehicle on." : null;
  const turo = turoLine(car, turoPrices), discounted = discountLine(car);
  // A ticked car outside Utah can be unticked, and nothing else.
  const locked = !car.eligible, canSave = car.eligible || (car.listed && !listed);
  const save = useMutation({
    mutationFn: () => rentalApi<{ vehicle: FleetCar }>(`${ROOT}/vehicles/${car.id}`, "PUT", { listed, dailyCents: cents ?? 0, ...discounts, priceDiscountPercent: priceOff }),
    onSuccess: ({ vehicle }) => {
      client.setQueryData<Fleet>([ROOT, "vehicles"], current => (current ? { ...current, vehicles: current.vehicles.map(v => (v.id === vehicle.id ? vehicle : v)) } : current));
      void client.invalidateQueries({ queryKey: [ROOT, "calendar"] });
      toast({ title: vehicle.offered ? `${vehicle.name} is now bookable` : `${vehicle.name} saved`, description: vehicle.offered ? (vehicle.turo?.inUse ? `At Turo's daily prices${vehicle.priceDiscountInForce ? `, less ${vehicle.priceDiscountInForce}%` : ""}.`
        : vehicle.priceDiscountInForce && vehicle.discountedDailyCents ? `${money(vehicle.discountedDailyCents)} a day, after ${vehicle.priceDiscountInForce}% off ${money(vehicle.dailyCents)}.` : `${money(vehicle.dailyCents)} a day.`) : "It is not offered for direct rental." });
    },
    onError: (error: Error) => toast({ title: "Not saved", description: error.message, variant: "destructive" }),
  });
  const pct = (key: keyof typeof discounts, label: string) => (
    <label className="text-xs text-muted-foreground">{label}
      <Input aria-label={`${car.name} ${label}`} type="number" min={0} max={90} value={discounts[key] || ""} placeholder="0" disabled={locked}
        onChange={e => setDiscounts(d => ({ ...d, [key]: Math.min(90, Math.max(0, Math.round(Number(e.target.value) || 0))) }))} className="mt-1 text-foreground" /></label>
  );
  const flags = car.problems ?? [];
  return (
    <li data-fleet-car={car.id} className={`grid grid-cols-2 gap-3 rounded-md border bg-card p-3 md:grid-cols-[repeat(5,minmax(0,1fr))_auto] md:items-end 2xl:grid-cols-[minmax(0,2fr)_7rem_6.5rem_5.5rem_5.5rem_5.5rem_auto] ${flags.some(f => f.blocks) ? "border-red-400/70" : flags.length ? "border-amber-500/60" : ""}`}>
      <label className="col-span-2 flex min-h-11 cursor-pointer items-center gap-3 md:col-span-6 2xl:col-span-1">
        <input type="checkbox" aria-label={`Offer ${car.name} for direct rental`} checked={listed} disabled={locked && !car.listed} onChange={e => setListed(e.target.checked)} className="h-5 w-5 shrink-0" />
        <span className="min-w-0"><span className="block truncate text-sm font-medium">{[car.year, car.name].filter(Boolean).join(" ")}</span>
          <span className="block text-xs text-muted-foreground">{[car.plate, car.eligible ? (car.offered ? "Bookable now" : "Not offered") : "Outside Utah: not available for direct rental"].filter(Boolean).join(" · ")}</span>
          {turo && <span className="block text-xs text-muted-foreground" data-fleet-turo>{turo}</span>}
          {discounted && <span className="block text-xs font-medium text-emerald-700 dark:text-emerald-400" data-fleet-discount>{discounted}</span>}</span>
      </label>
      <label className="text-xs text-muted-foreground">{car.turo?.inUse ? "Fallback price ($)" : "Daily price ($)"}<Input aria-label={`${car.name} daily price`} inputMode="decimal" value={price} placeholder="0.00" disabled={locked} onChange={e => setPrice(e.target.value)} className="mt-1 text-foreground" /></label>
      <label className="text-xs text-muted-foreground">Price discount %
        <Input aria-label={`${car.name} price discount`} type="number" min={0} max={90} value={priceOff || ""} placeholder="0" disabled={locked} onChange={e => setPriceOff(wholePercent(e.target.value))} className="mt-1 text-foreground" /></label>
      {pct("threeDayPercent", "3+ days off %")}{pct("oneWeekPercent", "7+ days off %")}{pct("oneMonthPercent", "30+ days off %")}
      <Button variant={dirty ? "default" : "outline"} disabled={!dirty || !!problem || save.isPending || !canSave} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button>
      {flags.length > 0 && (
        <ul className="col-span-2 space-y-1 md:col-span-6 2xl:col-span-7" data-fleet-flags>
          {flags.map(flag => <li key={flag.text} className={`flex gap-2 text-xs ${flag.blocks ? "text-red-600 dark:text-red-400" : "text-amber-700 dark:text-amber-400"}`}>
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span><span className="font-semibold">{flag.blocks ? "Cannot be offered: " : "To fix: "}</span>{flag.text}</span></li>)}
        </ul>
      )}
      {dirty && problem && <p role="alert" className="col-span-2 text-xs text-destructive md:col-span-6 2xl:col-span-7">{problem}</p>}
    </li>
  );
}
/** The price discount on every vehicle: one percent off every daily price on the booking page. */
function EveryVehicleDiscount({ saved, max }: { saved: number; max: number }) {
  const { toast } = useToast();
  const client = useQueryClient();
  const [percent, setPercent] = useState(saved);
  const save = useMutation({
    mutationFn: (allPercent: number) => rentalApi<Fleet>(`${ROOT}/price-discount`, "PUT", { allPercent }),
    onSuccess: fleet => {
      client.setQueryData<Fleet>([ROOT, "vehicles"], fleet);
      void client.invalidateQueries({ queryKey: [ROOT, "calendar"] });
      const now = fleet.priceDiscounts?.allPercent ?? 0;
      toast({ title: now ? `Every vehicle is now ${now}% off` : "The discount on every vehicle is off", description: now ? "A vehicle with a bigger discount of its own keeps the bigger one." : "Vehicles with their own price discount keep it." });
    },
    onError: (error: Error) => toast({ title: "Not saved", description: error.message, variant: "destructive" }),
  });
  return (
    <section data-every-vehicle-discount aria-labelledby="every-vehicle-discount" className="rounded-md border bg-card p-3">
      <h3 id="every-vehicle-discount" className="text-sm font-medium">Discount on every vehicle</h3>
      <p className="mt-1 text-xs text-muted-foreground">Takes this percent off every vehicle's daily price on the booking page. To discount one vehicle, use its "Price discount %" box below.
        A vehicle gets the bigger of the two, never both added together. It comes off before the discounts for longer trips. Bookings already made keep their price.</p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-xs text-muted-foreground">Percent off (0 to {max})
          <Input aria-label="Discount on every vehicle, percent" type="number" min={0} max={max} value={percent || ""} placeholder="0" onChange={e => setPercent(wholePercent(e.target.value, max))} className="mt-1 w-28 text-foreground" /></label>
        <Button variant={percent !== saved ? "default" : "outline"} disabled={percent === saved || save.isPending} onClick={() => save.mutate(percent)}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button>
        {saved > 0 && <Button variant="ghost" disabled={save.isPending} onClick={() => { setPercent(0); save.mutate(0); }}>Remove</Button>}
        <p role="status" data-every-vehicle-discount-now className={`w-full text-sm sm:w-auto sm:min-w-0 sm:flex-1 ${saved ? "font-medium text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}>{saved ? `Every vehicle is ${saved}% off now.` : "No discount on every vehicle now."}</p>
      </div>
    </section>
  );
}
/** Vehicles > Listings: which cars are offered for direct rental, their prices and discounts. */
export function ListingsView() {
  const fleet = useQuery({ queryKey: [ROOT, "vehicles"], queryFn: () => rentalApi<Fleet>(`${ROOT}/vehicles`) });
  const turoPrices = fleet.data?.turoPrices === true;
  const [search, setSearch] = useState("");
  const [only, setOnly] = useState("");
  const all = fleet.data?.vehicles ?? [];
  const flagged = all.filter(car => (car.problems ?? []).length > 0);
  const cars = all.filter(car => (!search.trim() || `${car.year ?? ""} ${car.name} ${car.plate ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()))
    && (only === "flagged" ? (car.problems ?? []).length > 0 : only === "offered" ? car.offered : only === "ticked" ? car.listed : true));
  const offered = all.filter(car => car.offered).length, blocked = flagged.filter(car => car.problems!.some(p => p.blocks)).length;
  return (
    <div className="space-y-4" data-listings>
      <PageHead title="Listings">{turoPrices
        ? "Turo's prices are in use: a ticked vehicle is on the booking page at the price Turo charges each day. The price typed here is used for days Turo has not been read for."
        : "A vehicle appears on the booking page once it is ticked and has a daily price."} A new Utah vehicle arrives ticked; untick it to keep it off the booking page. {fleet.data ? `${offered} of ${all.length} vehicles are bookable now.` : ""}</PageHead>
      {fleet.isLoading ? <Loading what="vehicles" /> : fleet.isError ? <Failed error={fleet.error} retry={() => void fleet.refetch()} /> : (
        <>
          {flagged.length > 0 && (
            <p role="status" data-listings-flagged className="flex gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <span>{flagged.length} ticked {flagged.length === 1 ? "vehicle has" : "vehicles have"} something to fix{blocked ? `; ${blocked} cannot be offered until it is fixed` : ""}. The reason is under each one.{" "}
                <button type="button" className="underline" onClick={() => setOnly(only === "flagged" ? "" : "flagged")}>{only === "flagged" ? "Show all vehicles" : "Show only these"}</button></span></p>
          )}
          <EveryVehicleDiscount key={fleet.data?.priceDiscounts?.allPercent ?? 0} saved={fleet.data?.priceDiscounts?.allPercent ?? 0} max={fleet.data?.priceDiscounts?.maxPercent ?? 90} />
          <div className="flex flex-wrap gap-2">
            <Input aria-label="Search vehicles" placeholder="Search by vehicle or plate" className="min-w-[12rem] flex-1" value={search} onChange={e => setSearch(e.target.value)} />
            <select aria-label="Which vehicles" className={SELECT} value={only} onChange={e => setOnly(e.target.value)}>
              <option value="">All vehicles</option><option value="ticked">Ticked</option><option value="offered">Bookable now</option><option value="flagged">Something to fix</option>
            </select>
          </div>
          <ul className="space-y-2" data-fleet-list>{cars.map(car => <VehicleRow key={car.id} car={car} turoPrices={turoPrices} />)}</ul>
          {cars.length === 0 && <p className="text-sm text-muted-foreground">No vehicles match.</p>}
        </>
      )}
    </div>
  );
}

interface ExtraRow { id?: number; label: string; description: string; price: string; perDay: boolean; maxQuantity: number; unlimitedMiles?: boolean }
type Extra = { id: number; label: string; description: string; unitCents: number; perDay: boolean; maxQuantity: number; unlimitedMiles?: boolean };
const toRows = (list: Extra[]): ExtraRow[] => list.map(e => ({ id: e.id, label: e.label, description: e.description, price: (e.unitCents / 100).toFixed(2), perDay: e.perDay, maxQuantity: e.maxQuantity, unlimitedMiles: e.unlimitedMiles }));
/** Vehicles > Extras: the add-ons offered on every direct rental, and their prices. */
export function ExtrasView() {
  const { toast } = useToast();
  const client = useQueryClient();
  const saved = useQuery({ queryKey: [ROOT, "extras"], queryFn: () => rentalApi<{ extras: Extra[]; isDefault: boolean; defaults: Extra[]; unlimitedMilesOffCarIds: number[]; vehicles: { id: number; name: string; year: number | null }[] }>(`${ROOT}/extras`) });
  const [milesOff, setMilesOff] = useState<number[] | null>(null);
  const off = milesOff ?? saved.data?.unlimitedMilesOffCarIds ?? [];
  const vehicles = saved.data?.vehicles ?? [];
  const [rows, setRows] = useState<ExtraRow[] | null>(null);
  const list = rows ?? (saved.data ? toRows(saved.data.extras) : []);
  const set = (index: number, patch: Partial<ExtraRow>) => setRows(list.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const problem = list.find(row => row.label.trim().length < 2) ? "Every extra needs a name." : list.find(row => toCents(row.price) == null) ? "Every extra needs a price, such as 20 or 20.00." : null;
  const untouched = rows === null && milesOff === null;
  const save = useMutation({
    mutationFn: () => rentalApi(`${ROOT}/extras`, "PUT", { extras: list.map(row => ({ ...(row.id ? { id: row.id } : {}), label: row.label.trim(), description: row.description.trim(), unitCents: toCents(row.price)!, perDay: row.perDay, maxQuantity: row.maxQuantity, ...(row.unlimitedMiles ? { unlimitedMiles: true } : {}) })), unlimitedMilesOffCarIds: off }),
    onSuccess: async () => {
      toast({ title: "Extras saved", description: "New bookings use these prices. Bookings already started keep the price they were quoted." });
      await client.invalidateQueries({ queryKey: [ROOT, "extras"] }); setRows(null); setMilesOff(null);
    },
    onError: (error: Error) => toast({ title: "Extras not saved", description: error.message, variant: "destructive" }),
  });
  return (
    <div className="space-y-4" data-extras>
      <PageHead title="Extras">The add-ons offered on every direct rental. They start from the prices on the website's Extras page; keep them in line with the website and the Turo listings.</PageHead>
      {saved.isLoading ? <Loading what="extras" /> : saved.isError ? <Failed error={saved.error} retry={() => void saved.refetch()} /> : (
        <>
          <ul className="space-y-3" data-extras-editor>
            {list.map((row, index) => (
              <li key={row.id ?? `new-${index}`} className="grid grid-cols-2 gap-2 rounded-md border bg-card p-3 sm:grid-cols-[minmax(0,2fr)_6.5rem_7.5rem_5rem_2.5rem] sm:items-end">
                <label className="col-span-2 text-xs text-muted-foreground sm:col-span-1">Name<Input aria-label={`Extra ${index + 1} name`} value={row.label} onChange={e => set(index, { label: e.target.value })} className="mt-1 text-foreground" /></label>
                <label className="text-xs text-muted-foreground">Price ($)<Input aria-label={`Extra ${index + 1} price`} inputMode="decimal" value={row.price} onChange={e => set(index, { price: e.target.value })} className="mt-1 text-foreground" /></label>
                <label className="text-xs text-muted-foreground">Charged<select aria-label={`Extra ${index + 1} charged`} className={`${SELECT} mt-1 block w-full text-foreground`} value={row.perDay ? "day" : "trip"} onChange={e => set(index, { perDay: e.target.value === "day" })}><option value="day">Per day</option><option value="trip">Per trip</option></select></label>
                <label className="text-xs text-muted-foreground">Max<Input aria-label={`Extra ${index + 1} maximum quantity`} type="number" min={1} max={20} value={row.maxQuantity} onChange={e => set(index, { maxQuantity: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })} className="mt-1 text-foreground" /></label>
                <Button variant="ghost" size="icon" aria-label={`Remove ${row.label || "this extra"}`} onClick={() => setRows(list.filter((_, i) => i !== index))}><Trash2 className="h-4 w-4" /></Button>
                <label className="col-span-2 flex items-center gap-2 text-xs text-muted-foreground sm:col-span-5"><input type="checkbox" aria-label={`Extra ${index + 1} removes the mileage limit`} checked={!!row.unlimitedMiles} onChange={e => set(index, { unlimitedMiles: e.target.checked, ...(e.target.checked ? { maxQuantity: 1 } : {}) })} />Removes the mileage limit (Unlimited Miles)</label>
                <label className="col-span-2 text-xs text-muted-foreground sm:col-span-5">Description shown to renters<Input aria-label={`Extra ${index + 1} description`} value={row.description} onChange={e => set(index, { description: e.target.value })} className="mt-1 text-foreground" /></label>
              </li>
            ))}
          </ul>
          {list.some(row => row.unlimitedMiles) && vehicles.length > 0 && (
            <fieldset data-unlimited-miles-vehicles className="rounded-md border bg-card p-3">
              <legend className="px-1 text-sm font-semibold">Unlimited Miles by vehicle</legend>
              <p className="mb-2 text-xs text-muted-foreground">Every vehicle offers Unlimited Miles unless you untick it here. Unticked vehicles keep the normal mileage limit and extra-mile charge.</p>
              <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                {vehicles.map(v => (
                  <label key={v.id} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" checked={!off.includes(v.id)} onChange={e => setMilesOff(e.target.checked ? off.filter(id => id !== v.id) : [...off, v.id])} />
                    {[v.year, v.name].filter(Boolean).join(" ")}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          <div className="flex flex-wrap justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setRows([...list, { label: "", description: "", price: "", perDay: true, maxQuantity: 1 }])}><Plus className="mr-2 h-4 w-4" />Add extra</Button>
              <Button variant="outline" onClick={() => setRows(toRows(saved.data?.defaults ?? []))}><RotateCcw className="mr-2 h-4 w-4" />Website prices</Button>
            </div>
            <div className="flex gap-2"><Button variant="ghost" disabled={untouched} onClick={() => { setRows(null); setMilesOff(null); }}>Discard changes</Button>
              <Button onClick={() => save.mutate()} disabled={save.isPending || !!problem || untouched}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save extras</Button></div>
          </div>
        </>
      )}
    </div>
  );
}

interface Distance { status: "measured" | "not_found" | "unavailable"; miles?: number; limitMiles: number; within: boolean | null }

/** For a renter who calls: how far an address is from a car's home, and whether custom delivery reaches it. */
function DeliveryDistance({ cars }: { cars: { carId: number; car: string; plate: string | null }[] }) {
  const [carId, setCarId] = useState<number | null>(null);
  const [address, setAddress] = useState("");
  const car = carId ?? cars[0]?.carId;
  const check = useMutation({ mutationFn: () => rentalApi<{ distance: Distance }>(`${ROOT}/host/delivery-distance?carId=${car}&address=${encodeURIComponent(address.trim())}`) });
  const d = check.data?.distance;
  return (
    <form data-delivery-distance className="rounded-lg border bg-card p-3" onSubmit={e => { e.preventDefault(); if (car && address.trim().length >= 8) check.mutate(); }}>
      <p className="text-sm font-medium">Check a custom delivery address</p>
      <p className="mt-1 text-xs text-muted-foreground">The booking page measures this itself and turns away an address farther than the limit. Use this when a renter asks by phone. The distance is a straight line from the car's home location.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto]">
        <select aria-label="Vehicle to deliver" className={SELECT} value={car ?? ""} onChange={e => { setCarId(Number(e.target.value)); check.reset(); }}>
          {cars.map(c => <option key={c.carId} value={c.carId}>{c.car}{c.plate ? ` (${c.plate})` : ""}</option>)}
        </select>
        <Input aria-label="Delivery address to check" placeholder="Street, city, state, ZIP" value={address} onChange={e => { setAddress(e.target.value); check.reset(); }} />
        <Button type="submit" variant="outline" disabled={!car || address.trim().length < 8 || check.isPending}>{check.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Measure</Button>
      </div>
      {check.isError && <p role="alert" className="mt-2 text-sm text-red-600">{(check.error as Error).message}</p>}
      {d && <p role="status" data-distance-result className="mt-2 text-sm">
        {d.status === "measured" ? <>{d.miles!.toFixed(1)} miles. {d.within ? `Within the ${d.limitMiles} miles custom delivery covers.` : `More than the ${d.limitMiles} miles custom delivery covers: quote a price by hand.`}</>
          : d.status === "not_found" ? "That address was not found. Check the street, city, state and ZIP."
          : "The address lookup did not answer. Try again in a minute."}</p>}
    </form>
  );
}

interface LocationRow { id: number; carId: number; car: string; plate: string | null; name: string; address: string; feeCents: number; isHome: boolean; flag: string | null }
/** Vehicles > Locations: where each offered car can be picked up, and what delivery costs there. */
export function LocationsView() {
  const data = useQuery({ queryKey: [ROOT, "locations"], staleTime: 30_000, queryFn: () => rentalApi<{ locations: LocationRow[] }>(`${ROOT}/host/locations`) });
  const [search, setSearch] = useState("");
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const all = data.data?.locations ?? [], flagged = all.filter(row => row.flag);
  const text = search.trim().toLowerCase();
  const rows = all.filter(row => (!flaggedOnly || row.flag) && (!text || `${row.car} ${row.plate ?? ""} ${row.name} ${row.address}`.toLowerCase().includes(text)));
  const cars = [...new Map(rows.map(row => [row.carId, row])).values()];
  return (
    <div className="space-y-4" data-locations>
      <PageHead title="Locations" actions={<Button variant="outline" asChild><a href="/admin/rental-listings">Edit locations<ExternalLink className="ml-2 h-4 w-4" /></a></Button>}>
        Where each ticked vehicle can be picked up, and the delivery fee at each place. A car's home location is free. Locations are changed on the Rental listings page.</PageHead>
      {data.isLoading ? <Loading what="locations" /> : data.isError ? <Failed error={data.error} retry={() => void data.refetch()} /> : (
        <>
          {flagged.length > 0 ? (
            <p role="status" data-locations-flagged className="flex gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <span>{flagged.length} delivery {flagged.length === 1 ? "location charges" : "locations charge"} a fee for a place renters see as the car's free home location. Nothing was changed; the reason is under each one.{" "}
                <button type="button" className="underline" onClick={() => setFlaggedOnly(!flaggedOnly)}>{flaggedOnly ? "Show all locations" : "Show only these"}</button></span></p>
          ) : all.length > 0 && <p className="flex items-center gap-2 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-emerald-500" />No delivery location charges a fee for a car's own home address.</p>}
          {all.length > 0 && <DeliveryDistance cars={[...new Map(all.map(row => [row.carId, row])).values()]} />}
          <Input aria-label="Search locations" placeholder="Search by vehicle, plate, place or address" value={search} onChange={e => setSearch(e.target.value)} />
          {rows.length === 0 ? <p className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">{all.length ? "No locations match." : "No ticked vehicle has a pick-up location yet."}</p> : (
            <ul className="space-y-3" data-location-list>
              {cars.map(car => (
                <li key={car.carId} className="rounded-lg border bg-card p-3" data-location-car={car.carId}>
                  <p className="text-sm font-medium">{car.car}{car.plate && <span className="ml-2 rounded border px-1.5 text-xs font-medium tracking-wide text-muted-foreground">{car.plate}</span>}</p>
                  <ul className="mt-2 divide-y">
                    {rows.filter(row => row.carId === car.carId).map(row => (
                      <li key={row.id} data-location={row.id} className="grid gap-x-4 gap-y-1 py-2 text-sm sm:grid-cols-[minmax(0,1fr)_auto]">
                        <span className="min-w-0"><span className="block">{row.name}{row.isHome && <span className="ml-2 rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary">Home</span>}</span>
                          <span className="block break-words text-xs text-muted-foreground">{row.address || "No address"}</span></span>
                        <span className="tabular-nums sm:text-right">{row.feeCents > 0 ? money(row.feeCents) : "Free"}</span>
                        {row.flag && <span data-location-flag className="flex gap-2 text-xs text-amber-700 dark:text-amber-400 sm:col-span-2"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{row.flag}</span>}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

interface Setup { bookingPagePublic: boolean; payment: { online: boolean; testMode: boolean; confirmedWithoutRenter: boolean }; licence: { photoCheckOnline: boolean };
  insurance: { proofUploads: boolean; ownPolicyCheckedOnline: boolean; bonzahSoldInCheckout: boolean }; turoAgent: { claude: boolean; readsTuroCodeEmails: boolean } }
/** Settings > Booking page: whether renters can book, and what each step of checkout runs on. */
export function BookingPageView() {
  const data = useQuery({ queryKey: [ROOT, "setup"], staleTime: 30_000, queryFn: () => rentalApi<{ setup: Setup }>(`${ROOT}/setup`) });
  const s = data.data?.setup;
  const line = (ok: boolean | "warn", title: string, text: string) => (
    <li className="flex gap-3 rounded-md border bg-card p-3 text-sm" data-setup-line={ok === true ? "ok" : ok === "warn" ? "warn" : "off"}>
      {ok === true ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> : <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${ok === "warn" ? "text-amber-500" : "text-zinc-400"}`} />}
      <span><span className="block font-medium">{title}</span><span className="block text-muted-foreground">{text}</span></span>
    </li>
  );
  return (
    <div className="space-y-4" data-booking-page>
      <PageHead title="Booking page" actions={<Button variant="outline" asChild><a href={BOOKING_PAGE} target="_blank" rel="noreferrer">Open the booking page<ExternalLink className="ml-2 h-4 w-4" /></a></Button>}>
        The page on our website where renters choose a car and dates and check out. This shows whether it is open and what each step runs on. These switches are set by the developer, not on this screen.</PageHead>
      {data.isLoading ? <Loading what="the booking page status" /> : data.isError || !s ? <Failed error={data.error} retry={() => void data.refetch()} /> : (
        <ul className="space-y-2">
          {line(s.bookingPagePublic, s.bookingPagePublic ? "Open to the public" : "Not open to the public", s.bookingPagePublic ? "Anyone can book a ticked vehicle on the website." : "Only signed-in staff can see the booking page. Renters cannot book yet.")}
          {line(!s.payment.online ? false : s.payment.testMode ? "warn" : true, !s.payment.online ? "Card payments are off" : s.payment.testMode ? "Card payments are in test mode" : "Card payments are live",
            !s.payment.online ? "Bookings come in as requests and staff take payment outside the website."
              : s.payment.testMode ? "Stripe is using its test key, so no money is taken. Every booking paid now is marked Test and left out of income." : "Renters pay by card through Stripe.")}
          {s.payment.online && line(s.payment.confirmedWithoutRenter, "Payment confirmation", s.payment.confirmedWithoutRenter ? "A paid booking is confirmed even if the renter closes the page straight after paying." : "A paid booking is confirmed only when the renter comes back to our page after paying.")}
          {line(s.licence.photoCheckOnline, "Driver's license check", s.licence.photoCheckOnline ? "The renter's license is photographed and checked online. Anything unclear comes to staff as \"To be checked\"." : "Staff check every license by hand.")}
          {line(s.insurance.proofUploads, "Insurance proofs", s.insurance.proofUploads ? "Renters upload their own insurance card and their Bonzah proof; staff check both." : "Proof uploads are not set up, so renters cannot finish the insurance step.")}
          {line(s.insurance.bonzahSoldInCheckout, "Bonzah trip insurance", s.insurance.bonzahSoldInCheckout ? "Sold inside checkout." : "Renters buy it in their own name on our Bonzah page (goldenluxuryauto.bonzah.com) and upload the proof. Orders also show in the Bonzah partner portal.")}
        </ul>
      )}
    </div>
  );
}
