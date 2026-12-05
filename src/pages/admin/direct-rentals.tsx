import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarCheck, CalendarClock, Copy, ExternalLink, FileText, Loader2, Plus, RotateCcw, Search, Tag, Trash2, X } from "lucide-react";
import { Redirect, useLocation, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { buildApiUrl, getProxiedImageUrl } from "@/lib/queryClient";
import { PriceBreakdown } from "@/components/direct-rental/PriceBreakdown";
import { BOOKING_PAGE, milesLine, money, rentalApi, wallLabel, type AgreementSection, type CheckStatus, type Quote } from "@/lib/directRental";
import { BookingEmails, emailsKey, useBookingEmails } from "./direct-bookings/BookingEmails";
import { ChangeDatesDialog, TripChanges, type TripBalance, type TripChange } from "./direct-bookings/ChangeDates";
import { TuroSyncView, useTuroSync } from "./direct-bookings/TuroSync";
import { ROOT, SELECT, turoKey, waited } from "./direct-bookings/shared";

type Status = "pending" | "requested" | "confirmed" | "active" | "completed" | "cancelled" | "expired";
interface Row {
  id: number; reference: string; status: Status; car: string; start: string; end: string; customer: string; email: string; phone: string;
  licenseStatus: CheckStatus; insuranceStatus: CheckStatus; insuranceChoice: "own" | "bonzah" | null; paymentStatus: string; dueNowCents: number; paidCents: number; signed: boolean; needsAttention: boolean;
  insuranceProvider?: string | null; depositCents?: number; depositRefundedCents?: number;
}
/** What staff still have to do on a booked rental, in the order it matters. */
export function openItems(row: Row): string[] {
  const booked = row.status === "requested" || row.status === "confirmed";
  return [
    booked && row.insuranceStatus === "failed" ? "Insurance rejected, waiting for the renter" : "",
    booked && row.insuranceStatus !== "verified" && row.insuranceStatus !== "failed" ? "Check insurance proofs" : "",
    booked && row.licenseStatus !== "verified" ? (row.licenseStatus === "failed" ? "License rejected" : "Check license") : "",
    booked && row.paymentStatus !== "paid" ? `Take payment ${money(row.dueNowCents)}` : "",
    booked && !row.signed ? "Agreement not signed" : "",
    row.status === "completed" && (row.depositCents ?? 0) > 0 && row.paidCents > 0 && !(row.depositRefundedCents ?? 0) ? `Refund deposit ${money(row.depositCents ?? 0)}` : "",
  ].filter(Boolean);
}
interface Detail {
  id: number; reference: string; status: Status; version: number; createdAt: string; holdExpiresAt: string | null;
  car: { id: number; name: string; year: number | null; plate: string | null }; start: string; end: string; locationName: string; quote: Quote;
  customer: Record<string, any>; licenseStatus: CheckStatus; licenseProvider: string | null; insuranceChoice: "own" | "bonzah" | null; insuranceStatus: CheckStatus; insuranceProvider: string | null;
  protectionLabel: string | null; protectionCents: number; protectionPolicyId: string | null;
  paymentStatus: string; paidCents: number; paidAt: string | null; depositRefundedCents: number; canRefundOnline: boolean;
  agreement: { sections: AgreementSection[]; fields: Record<string, string>; defaults: Record<string, string>; edited: string[]; signed: boolean; signedRevision: number | null; signedAt: string | null; signedName: string | null };
  staffNotes: string | null; customerUrl: string;
  /** Staff can move the trip's dates (not on a cancelled, expired or unfinished booking). */
  canChangeDates?: boolean; tripChanges?: TripChange[]; balance?: TripBalance;
}

const STATUS: Record<Status, { label: string; tone: string }> = {
  pending: { label: "In progress", tone: "border-zinc-400 text-zinc-500" },
  requested: { label: "Needs payment", tone: "border-amber-500 text-amber-600" },
  confirmed: { label: "Confirmed", tone: "border-emerald-500 text-emerald-600" },
  active: { label: "On trip", tone: "border-sky-500 text-sky-600" },
  completed: { label: "Returned", tone: "border-zinc-400 text-zinc-500" },
  cancelled: { label: "Cancelled", tone: "border-red-400 text-red-500" },
  expired: { label: "Expired", tone: "border-zinc-300 text-zinc-400" },
};
const CHECK: Record<CheckStatus, string> = { not_started: "Not started", pending: "In progress", verified: "Verified", needs_review: "Needs review", failed: "Failed" };
const toCents = (text: string) => { const value = Number(text.replace(/[$,\s]/g, "")); return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) : null; };

function StatusBadge({ status }: { status: Status }) { return <Badge variant="outline" className={STATUS[status].tone}>{STATUS[status].label}</Badge>; }
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words text-sm">{children || "—"}</dd></div>;
}

function TermsDialog({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const terms = useQuery({ queryKey: [ROOT, "terms"], queryFn: () => rentalApi<{ terms: string; isDefault: boolean; defaultTerms: string;
    version?: string; changes?: { version: string; changes: string[] }[]; discountClause?: string; hasDiscountClause?: boolean }>(`${ROOT}/terms`) });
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
    onSuccess: () => { toast({ title: "Agreement terms saved" }); onClose(); },
    onError: (error: Error) => toast({ title: "Terms not saved", description: error.message, variant: "destructive" }),
  });
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>Rental agreement terms</DialogTitle>
          <DialogDescription>These terms print on every agreement signed from now on. Agreements already signed keep the terms they were signed with. Start each section with a line beginning "## " followed by its title; separate paragraphs with a blank line.</DialogDescription></DialogHeader>
        {terms.isLoading ? <p className="flex items-center text-sm text-muted-foreground"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading…</p> : (
          <>
            {terms.data?.changes?.length ? (
              <details data-terms-changes className="rounded-md border p-3 text-sm" open>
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
            <Textarea aria-label="Agreement terms" value={value} onChange={e => setText(e.target.value)} className="min-h-[50vh] font-mono text-xs leading-5" />
            <div className="flex flex-wrap justify-between gap-2">
              <Button variant="outline" onClick={() => setText(terms.data?.defaultTerms ?? "")} disabled={value === terms.data?.defaultTerms}><RotateCcw className="mr-2 h-4 w-4" />Restore standard terms</Button>
              <div className="flex gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button>
                <Button onClick={() => save.mutate()} disabled={save.isPending || !value.trim()}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save terms</Button></div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface FleetCar { id: number; name: string; year: number | null; plate: string | null; locationTag: string | null; listed: boolean; dailyCents: number;
  threeDayPercent: number; oneWeekPercent: number; oneMonthPercent: number; eligible: boolean; offered: boolean;
  /** The car's prices as last read from Turo; inUse when the booking page is using them. */
  turo?: { todayCents: number | null; minCents: number | null; maxCents: number | null; days: number; syncedAt: string | null; stale: boolean; hasListing: boolean; inUse: boolean } | null }
interface Fleet { turoPrices?: boolean; vehicles: FleetCar[] }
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
  const cents = price.trim() ? toCents(price) : 0;
  const dirty = listed !== car.listed || cents !== car.dailyCents || discounts.threeDayPercent !== car.threeDayPercent || discounts.oneWeekPercent !== car.oneWeekPercent || discounts.oneMonthPercent !== car.oneMonthPercent;
  // With Turo's prices in use and read for this car, it can be offered without a typed price.
  const problem = cents == null ? "Enter a price such as 165 or 165.00." : listed && !cents && !car.turo?.inUse ? "Enter a daily price to switch this vehicle on." : null;
  const turo = turoLine(car, turoPrices);
  const save = useMutation({
    mutationFn: () => rentalApi<{ vehicle: FleetCar }>(`${ROOT}/vehicles/${car.id}`, "PUT", { listed, dailyCents: cents ?? 0, ...discounts }),
    onSuccess: ({ vehicle }) => {
      client.setQueryData<Fleet>([ROOT, "vehicles"], current => (current ? { ...current, vehicles: current.vehicles.map(v => (v.id === vehicle.id ? vehicle : v)) } : current));
      toast({ title: vehicle.offered ? `${vehicle.name} is now bookable` : `${vehicle.name} saved`, description: vehicle.offered ? (vehicle.turo?.inUse ? "At Turo's daily prices." : `${money(vehicle.dailyCents)} a day.`) : "It is not offered for direct rental." });
    },
    onError: (error: Error) => toast({ title: "Not saved", description: error.message, variant: "destructive" }),
  });
  const pct = (key: keyof typeof discounts, label: string) => (
    <label className="text-xs text-muted-foreground">{label}
      <Input aria-label={`${car.name} ${label}`} type="number" min={0} max={90} value={discounts[key] || ""} placeholder="0" disabled={!car.eligible}
        onChange={e => setDiscounts(d => ({ ...d, [key]: Math.min(90, Math.max(0, Math.round(Number(e.target.value) || 0))) }))} className="mt-1 text-foreground" /></label>
  );
  return (
    <li data-fleet-car={car.id} className="grid grid-cols-2 gap-3 rounded-md border p-3 md:grid-cols-[minmax(0,2fr)_7rem_5.5rem_5.5rem_5.5rem_auto] md:items-end">
      <label className="col-span-2 flex min-h-11 cursor-pointer items-center gap-3 md:col-span-1">
        <input type="checkbox" aria-label={`Offer ${car.name} for direct rental`} checked={listed} disabled={!car.eligible} onChange={e => setListed(e.target.checked)} className="h-5 w-5" />
        <span className="min-w-0"><span className="block truncate text-sm font-medium">{[car.year, car.name].filter(Boolean).join(" ")}</span>
          <span className="block text-xs text-muted-foreground">{[car.plate, car.eligible ? (car.offered ? "Bookable now" : "Not offered") : "Outside Utah: not available for direct rental"].filter(Boolean).join(" · ")}</span>
          {turo && <span className="block text-xs text-muted-foreground" data-fleet-turo>{turo}</span>}</span>
      </label>
      <label className="text-xs text-muted-foreground">{car.turo?.inUse ? "Fallback price ($)" : "Daily price ($)"}<Input aria-label={`${car.name} daily price`} inputMode="decimal" value={price} placeholder="0.00" disabled={!car.eligible} onChange={e => setPrice(e.target.value)} className="mt-1 text-foreground" /></label>
      {pct("threeDayPercent", "3+ days off %")}{pct("oneWeekPercent", "7+ days off %")}{pct("oneMonthPercent", "30+ days off %")}
      <Button variant={dirty ? "default" : "outline"} disabled={!dirty || !!problem || save.isPending || !car.eligible} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button>
      {dirty && problem && <p role="alert" className="col-span-2 text-xs text-destructive md:col-span-6">{problem}</p>}
    </li>
  );
}
function VehiclesDialog({ onClose }: { onClose: () => void }) {
  const fleet = useQuery({ queryKey: [ROOT, "vehicles"], queryFn: () => rentalApi<Fleet>(`${ROOT}/vehicles`) });
  const turoPrices = fleet.data?.turoPrices === true;
  const [search, setSearch] = useState("");
  const cars = (fleet.data?.vehicles ?? []).filter(car => !search.trim() || `${car.year ?? ""} ${car.name} ${car.plate ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  const offered = (fleet.data?.vehicles ?? []).filter(car => car.offered).length;
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
        <DialogHeader><DialogTitle>Vehicles and prices</DialogTitle>
          <DialogDescription>{turoPrices
            ? "Turo's prices are in use: a ticked vehicle is on the booking page at the price Turo charges each day. The price typed here is used for days Turo has not been read for."
            : "A vehicle appears on the booking page once it is ticked and has a daily price."} {fleet.data ? `${offered} of ${fleet.data.vehicles.length} vehicles are bookable now.` : ""}</DialogDescription></DialogHeader>
        {fleet.isLoading ? <p className="flex items-center text-sm text-muted-foreground" role="status"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading vehicles…</p>
          : fleet.isError ? <p role="alert" className="text-sm text-destructive">{(fleet.error as Error).message} <button type="button" className="underline" onClick={() => void fleet.refetch()}>Retry</button></p> : (
          <>
            <Input aria-label="Search vehicles" placeholder="Search by vehicle or plate" value={search} onChange={e => setSearch(e.target.value)} />
            <ul className="space-y-2" data-fleet-list>{cars.map(car => <VehicleRow key={car.id} car={car} turoPrices={turoPrices} />)}</ul>
            {cars.length === 0 && <p className="text-sm text-muted-foreground">No vehicles match.</p>}
            <div className="flex justify-end"><Button variant="outline" onClick={onClose}>Done</Button></div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface ExtraRow { id?: number; label: string; description: string; price: string; perDay: boolean; maxQuantity: number; unlimitedMiles?: boolean }
function ExtrasDialog({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  type Extra = { id: number; label: string; description: string; unitCents: number; perDay: boolean; maxQuantity: number; unlimitedMiles?: boolean };
  const toRows = (list: Extra[]): ExtraRow[] => list.map(e => ({ id: e.id, label: e.label, description: e.description, price: (e.unitCents / 100).toFixed(2), perDay: e.perDay, maxQuantity: e.maxQuantity, unlimitedMiles: e.unlimitedMiles }));
  const saved = useQuery({ queryKey: [ROOT, "extras"], queryFn: () => rentalApi<{ extras: Extra[]; isDefault: boolean; defaults: Extra[]; unlimitedMilesOffCarIds: number[]; vehicles: { id: number; name: string; year: number | null }[] }>(`${ROOT}/extras`) });
  const [milesOff, setMilesOff] = useState<number[] | null>(null);
  const off = milesOff ?? saved.data?.unlimitedMilesOffCarIds ?? [];
  const vehicles = saved.data?.vehicles ?? [];
  const [rows, setRows] = useState<ExtraRow[] | null>(null);
  const list = rows ?? (saved.data ? toRows(saved.data.extras) : []);
  const set = (index: number, patch: Partial<ExtraRow>) => setRows(list.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const problem = list.find(row => row.label.trim().length < 2) ? "Every extra needs a name." : list.find(row => toCents(row.price) == null) ? "Every extra needs a price, such as 20 or 20.00." : null;
  const save = useMutation({
    mutationFn: () => rentalApi(`${ROOT}/extras`, "PUT", { extras: list.map(row => ({ ...(row.id ? { id: row.id } : {}), label: row.label.trim(), description: row.description.trim(), unitCents: toCents(row.price)!, perDay: row.perDay, maxQuantity: row.maxQuantity, ...(row.unlimitedMiles ? { unlimitedMiles: true } : {}) })), unlimitedMilesOffCarIds: off }),
    onSuccess: () => { toast({ title: "Extras saved", description: "New bookings use these prices. Bookings already started keep the price they were quoted." }); onClose(); },
    onError: (error: Error) => toast({ title: "Extras not saved", description: error.message, variant: "destructive" }),
  });
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>Extras and prices</DialogTitle>
          <DialogDescription>The add-ons offered on every direct rental. They start from the prices on the website's Extras page; keep them in line with the website and the Turo listings.</DialogDescription></DialogHeader>
        {saved.isLoading ? <p className="flex items-center text-sm text-muted-foreground"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading…</p> : (
          <>
            <ul className="space-y-3" data-extras-editor>
              {list.map((row, index) => (
                <li key={row.id ?? `new-${index}`} className="grid grid-cols-2 gap-2 rounded-md border p-3 sm:grid-cols-[minmax(0,2fr)_6.5rem_7.5rem_5rem_2.5rem] sm:items-end">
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
              <fieldset data-unlimited-miles-vehicles className="rounded-md border p-3">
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
              <div className="flex gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button>
                <Button onClick={() => save.mutate()} disabled={save.isPending || !!problem || (rows === null && milesOff === null)}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save extras</Button></div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function BookingDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const { toast } = useToast();
  const client = useQueryClient();
  const key = [ROOT, "detail", id];
  const detail = useQuery({ queryKey: key, queryFn: () => rentalApi<{ booking: Detail }>(`${ROOT}/${id}`), retry: false });
  const booking = detail.data?.booking;
  /** The renter's Bonzah proof. Bookings made before both proofs were required kept it in the insurance evidence. */
  const bonzahProof = booking?.customer.bonzahProof?.proofUrl ? booking.customer.bonzahProof : booking?.customer.insuranceEvidence?.provider === "bonzah_proof" ? booking.customer.insuranceEvidence : null;
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [received, setReceived] = useState("");
  const [refund, setRefund] = useState("");
  const [confirming, setConfirming] = useState<"cancel" | "refund" | null>(null);
  const [changingDates, setChangingDates] = useState(false);
  // Rejecting a check emails the renter, so staff say why first.
  const [rejecting, setRejecting] = useState<"license" | "insurance" | null>(null);
  const [reason, setReason] = useState("");
  const emails = useBookingEmails(id);
  const turoJobs = (emails.data?.turo ?? []).filter(job => job.status !== "cancelled");
  useEffect(() => {
    if (!booking) return;
    setDraft(booking.agreement.fields); setNotes(booking.staffNotes ?? ""); setConfirming(null);
    setRefund(((Math.min(booking.quote.depositCents, booking.paidCents - booking.depositRefundedCents)) / 100).toFixed(2));
    // Reload the form only when the saved booking changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking?.id, booking?.version]);

  const change = useMutation({
    mutationFn: (args: { path: string; method: "PATCH" | "PUT" | "POST"; body: Record<string, unknown>; done: string }) =>
      rentalApi<{ booking: Detail }>(`${ROOT}/${id}${args.path}`, args.method, { ...args.body, version: booking!.version }),
    onSuccess: (result, args) => {
      client.setQueryData(key, result); toast({ title: args.done }); setRejecting(null); setReason("");
      // A change can send an email and file a Turo job; show both straight away.
      for (const queryKey of [[ROOT, "list"], emailsKey(id), turoKey]) void client.invalidateQueries({ queryKey });
    },
    onError: (error: Error) => { toast({ title: "Not saved", description: error.message, variant: "destructive" }); void detail.refetch(); },
  });
  const patch = (body: Record<string, unknown>, done: string) => change.mutate({ path: "", method: "PATCH", body, done });
  const turoDone = useMutation({
    mutationFn: (jobId: number) => rentalApi(`${ROOT}/turo-sync/jobs/${jobId}/done`, "POST", {}),
    onSuccess: () => { toast({ title: "Marked as done on Turo" }); for (const queryKey of [emailsKey(id), turoKey]) void client.invalidateQueries({ queryKey }); },
    onError: (error: Error) => toast({ title: "Not saved", description: error.message, variant: "destructive" }),
  });
  const checkChange = (which: "license" | "insurance", value: string) => {
    if (value === "failed") { setRejecting(which); setReason(""); return; }
    patch({ [`${which}Status`]: value }, which === "license" ? "License status saved" : value === "verified" ? "Insurance approved. The renter was emailed." : "Insurance status saved");
  };
  const reject = () => patch({ [`${rejecting}Status`]: "failed", staffNotes: [booking!.staffNotes?.trim(), reason.trim()].filter(Boolean).join("\n") },
    booking!.customer.email ? `${rejecting === "license" ? "License" : "Insurance"} rejected. The renter was emailed.` : `${rejecting === "license" ? "License" : "Insurance"} rejected.`);
  const dirty = useMemo(() => !!booking && Object.keys(draft).some(k => (draft[k] ?? "") !== (booking.agreement.fields[k] ?? "")), [draft, booking]);
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(booking!.customerUrl); toast({ title: "Renter link copied" }); }
    catch { toast({ title: "Copy failed", description: booking!.customerUrl }); }
  };

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[94vh] max-w-4xl overflow-y-auto">
        {changingDates && booking && <ChangeDatesDialog booking={booking} onClose={() => setChangingDates(false)} onSaved={result => {
          setChangingDates(false); client.setQueryData(key, { booking: result.booking });
          toast({ title: "Dates changed", description: result.change.settlement.text });
          for (const queryKey of [[ROOT, "list"], emailsKey(id), turoKey]) void client.invalidateQueries({ queryKey });
        }} />}
        <Button variant="ghost" size="icon" aria-label="Close booking" className="absolute right-2 top-2 z-20" onClick={onClose}><X className="h-4 w-4" /></Button>
        {detail.isLoading ? <><DialogHeader><DialogTitle>Loading booking…</DialogTitle></DialogHeader><Loader2 className="h-5 w-5 animate-spin" /></>
          : !booking ? <DialogHeader><DialogTitle>Booking not found</DialogTitle><DialogDescription>{(detail.error as Error)?.message}</DialogDescription></DialogHeader> : (
          <>
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center gap-3 pr-10">{booking.reference}<StatusBadge status={booking.status} /></DialogTitle>
              <DialogDescription>{[booking.car.year, booking.car.name, booking.car.plate].filter(Boolean).join(" · ")} · {wallLabel(booking.start)} to {wallLabel(booking.end)}</DialogDescription>
            </DialogHeader>
            {booking.staffNotes && booking.status !== "cancelled" && <p className="flex gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" /><span className="whitespace-pre-line">{booking.staffNotes}</span></p>}
            <Tabs defaultValue="overview">
              <TabsList><TabsTrigger value="overview">Booking</TabsTrigger><TabsTrigger value="agreement">Agreement{dirty ? " •" : ""}</TabsTrigger>
                <TabsTrigger value="emails">Emails{emails.data?.emails.length ? ` (${emails.data.emails.length})` : ""}</TabsTrigger></TabsList>

              <TabsContent value="overview" className="space-y-6 pt-2">
                <div className="flex flex-wrap gap-2">
                  {booking.status === "requested" && <Button onClick={() => patch({ status: "confirmed" }, "Booking confirmed")} disabled={change.isPending}>Confirm booking</Button>}
                  {booking.status === "confirmed" && <Button onClick={() => patch({ status: "active" }, "Marked as picked up")} disabled={change.isPending}>Mark picked up</Button>}
                  {booking.status === "active" && <Button onClick={() => patch({ status: "completed" }, "Marked as returned")} disabled={change.isPending}>Mark returned</Button>}
                  {["pending", "requested", "confirmed"].includes(booking.status) && (confirming === "cancel"
                    ? <><Button variant="destructive" onClick={() => patch({ status: "cancelled" }, "Booking cancelled")} disabled={change.isPending}>Yes, cancel this booking</Button><Button variant="ghost" onClick={() => setConfirming(null)}>Keep it</Button></>
                    : <Button variant="outline" onClick={() => setConfirming("cancel")}>Cancel booking</Button>)}
                  {booking.canChangeDates && <Button variant="outline" onClick={() => setChangingDates(true)}><CalendarClock className="mr-2 h-4 w-4" />Change dates</Button>}
                  <Button variant="outline" asChild><a href={buildApiUrl(`${ROOT}/${id}/agreement.pdf`)} target="_blank" rel="noreferrer"><FileText className="mr-2 h-4 w-4" />Agreement PDF</a></Button>
                  <Button variant="outline" onClick={copyLink}><Copy className="mr-2 h-4 w-4" />Copy renter link</Button>
                </div>
                {confirming === "cancel" && booking.paidCents > 0 && <p className="text-sm text-amber-600">Cancelling does not refund the renter. Refund them below first if they are owed money.</p>}
                {confirming === "cancel" && <p className="text-sm text-muted-foreground">The renter is emailed that the booking was cancelled{turoJobs.some(job => job.action === "block" && job.status === "done") ? ", and a job is added to reopen the dates on Turo" : ""}.</p>}
                <TripChanges changes={booking.tripChanges ?? []} balance={booking.balance} busy={change.isPending} act={(path, body, done) => change.mutate({ path, method: "POST", body, done })} />
                {turoJobs.length > 0 && (
                  <section data-booking-turo className="rounded-md border p-3">
                    <h3 className="mb-1 text-sm font-semibold">Turo calendar</h3>
                    <ul className="space-y-2">
                      {turoJobs.map(job => {
                        const open = ["pending", "working", "failed"].includes(job.status);
                        return (
                          <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                            <span>{job.action === "block" ? "Close these dates on Turo" : "Reopen these dates on Turo"}:{" "}
                              {open ? <span className={job.status === "failed" ? "text-red-500" : "text-amber-600"}>{job.status === "working" ? "the agent is on it" : job.status === "failed" ? "needs a person" : `not done yet, waiting ${waited(job.minutesWaiting)}`}</span>
                                : <span className="text-emerald-600">done{job.doneBy ? ` by ${job.doneBy}` : ""}</span>}
                              {job.note && <span className="block text-xs text-muted-foreground">{job.note}</span>}</span>
                            {open && <Button size="sm" variant="outline" className="min-h-10" disabled={turoDone.isPending} onClick={() => turoDone.mutate(job.id)}>I did this on Turo</Button>}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}

                <div className="grid gap-6 md:grid-cols-2">
                  <section><h3 className="mb-2 text-sm font-semibold">Renter</h3>
                    <dl className="grid grid-cols-2 gap-3">
                      <Fact label="Name">{`${booking.customer.firstName ?? ""} ${booking.customer.lastName ?? ""}`.trim()}</Fact><Fact label="Date of birth">{booking.customer.dateOfBirth}</Fact>
                      <Fact label="Email"><a className="underline" href={`mailto:${booking.customer.email}`}>{booking.customer.email}</a></Fact><Fact label="Phone"><a className="underline" href={`tel:${booking.customer.phone}`}>{booking.customer.phone}</a></Fact>
                      <div className="col-span-2"><Fact label="Address">{[booking.customer.address, booking.customer.city, booking.customer.state, booking.customer.zip].filter(Boolean).join(", ")}</Fact></div>
                      <Fact label="License">{[booking.customer.licenseNumber, booking.customer.licenseState].filter(Boolean).join(" · ")}</Fact><Fact label="License expires">{booking.customer.licenseExpiry}</Fact>
                      {/* Two proofs to check on every booking: the renter's own policy, and Bonzah trip insurance. */}
                      <Fact label="Own insurance">{[booking.customer.insuranceCompany, booking.customer.insurancePolicyNumber].filter(Boolean).join(" · ") || (booking.customer.ownInsuranceProof?.proofUrl ? "" : "Not sent yet")}
                        {booking.customer.ownInsuranceVerified && !booking.customer.ownInsuranceProof?.proofUrl && <span className="block">Confirmed online</span>}
                        {booking.customer.ownInsuranceProof?.proofUrl && (
                          // Check the card or policy is in the renter's name and current for the trip dates.
                          <a className="mt-1 flex items-center underline" href={getProxiedImageUrl(booking.customer.ownInsuranceProof.proofUrl)} target="_blank" rel="noreferrer" data-testid="link-own-insurance-proof">
                            View insurance card<ExternalLink className="ml-1 h-3.5 w-3.5" aria-hidden="true" /></a>
                        )}</Fact>
                      <Fact label="Bonzah trip insurance">{bonzahProof?.proofUrl ? (
                        // Bought by the renter on bonzah.com: check it names Golden Luxury Auto and covers the trip dates.
                        <>{bonzahProof.policyNumber ? `Policy ${bonzahProof.policyNumber}` : "Bought on bonzah.com"}
                          <a className="mt-1 flex items-center underline" href={getProxiedImageUrl(bonzahProof.proofUrl)} target="_blank" rel="noreferrer" data-testid="link-bonzah-proof">
                            View Bonzah proof<ExternalLink className="ml-1 h-3.5 w-3.5" aria-hidden="true" /></a></>
                      ) : booking.insuranceProvider === "bonzah" && booking.protectionLabel ? booking.protectionLabel : "Not sent yet"}</Fact>
                      <Fact label="Pick-up">{booking.locationName}</Fact>
                    </dl>
                    {(booking.customer.licenseEvidence?.reason || booking.customer.insuranceEvidence?.reasons?.length > 0) && <p className="mt-3 text-xs text-muted-foreground">{[booking.customer.licenseEvidence?.reason, ...(booking.customer.insuranceEvidence?.reasons ?? [])].filter(Boolean).join(" ")}</p>}
                  </section>
                  <section><h3 className="mb-2 text-sm font-semibold">Price</h3>
                    <div className="rounded-lg bg-white p-4 text-[#262626]"><PriceBreakdown quote={booking.quote} paidCents={booking.paidCents || undefined} /></div>
                    <p className="mt-2 text-sm text-muted-foreground">{milesLine(booking.quote)}. Fuel returned low: cost plus $10. Cleaning violation: usually $150, up to $250 by severity. Smoking violation: $500.</p>
                    {booking.depositRefundedCents > 0 && <p className="mt-2 text-sm">Refunded so far: {money(booking.depositRefundedCents)}</p>}
                  </section>
                </div>

                <section className="grid gap-4 md:grid-cols-2">
                  <label className="text-sm font-medium">Driver's license check{booking.licenseProvider ? ` (${booking.licenseProvider})` : ""}
                    <select aria-label="Driver's license check" className={`${SELECT} mt-1 block w-full`} value={booking.licenseStatus} disabled={change.isPending}
                      onChange={e => checkChange("license", e.target.value)}>
                      {(["not_started", "pending", "verified", "needs_review", "failed"] as CheckStatus[]).map(s => <option key={s} value={s} disabled={s === "not_started" || s === "pending"}>{CHECK[s]}</option>)}
                    </select></label>
                  <label className="text-sm font-medium">Insurance check{booking.insuranceProvider ? ` (${booking.insuranceProvider})` : ""}
                    <select aria-label="Insurance check" className={`${SELECT} mt-1 block w-full`} value={booking.insuranceStatus} disabled={change.isPending}
                      onChange={e => checkChange("insurance", e.target.value)}>
                      {(["not_started", "pending", "verified", "needs_review", "failed"] as CheckStatus[]).map(s => <option key={s} value={s} disabled={s === "not_started" || s === "pending"}>{CHECK[s]}</option>)}
                    </select></label>
                  <p className="text-xs text-muted-foreground md:col-span-2">The renter is emailed when insurance is set to Verified or Failed, and when the license is set to Failed.</p>
                  {rejecting && (
                    <div className="rounded-md border border-red-400/60 bg-red-500/5 p-3 md:col-span-2" data-reject-reason>
                      <label className="text-sm font-medium" htmlFor="reject-reason">Why can't we accept the {rejecting === "license" ? "driver's license" : "insurance"}?</label>
                      <p className="text-xs text-muted-foreground">The renter reads this in their email{rejecting === "insurance" ? ", with a button to send new proof" : ""}. It is also added to the staff notes.</p>
                      <Input id="reject-reason" className="mt-2" value={reason} maxLength={300} onChange={e => setReason(e.target.value)} placeholder={rejecting === "license" ? "For example: the license expires before the trip ends." : "For example: the policy does not name Golden Luxury Auto."} />
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button variant="destructive" className="min-h-10" disabled={change.isPending || reason.trim().length < 3} onClick={reject}>Reject and email the renter</Button>
                        <Button variant="ghost" className="min-h-10" onClick={() => setRejecting(null)}>Cancel</Button>
                      </div>
                    </div>
                  )}
                </section>

                <section className="grid gap-4 md:grid-cols-2">
                  <div><h3 className="mb-1 text-sm font-semibold">Payment taken outside the website</h3>
                    <p className="mb-2 text-xs text-muted-foreground">Status: {booking.paymentStatus}. Enter the total received by phone, card reader or cash.</p>
                    <div className="flex gap-2"><Input aria-label="Amount received" inputMode="decimal" placeholder={(booking.quote.dueNowCents / 100).toFixed(2)} value={received} onChange={e => setReceived(e.target.value)} />
                      <Button variant="outline" disabled={change.isPending || toCents(received) == null || !received.trim()} onClick={() => { patch({ recordPaymentCents: toCents(received) }, "Payment recorded"); setReceived(""); }}>Record</Button></div>
                  </div>
                  {booking.canRefundOnline && booking.paidCents - booking.depositRefundedCents > 0 && (
                    <div><h3 className="mb-1 text-sm font-semibold">Refund to the renter's card</h3>
                      <p className="mb-2 text-xs text-muted-foreground">Up to {money(booking.paidCents - booking.depositRefundedCents)} can be returned. Use this to return the deposit after the trip.</p>
                      <div className="flex flex-wrap gap-2"><Input aria-label="Refund amount" className="w-32" inputMode="decimal" value={refund} onChange={e => { setRefund(e.target.value); setConfirming(null); }} />
                        {confirming === "refund"
                          ? <><Button variant="destructive" disabled={change.isPending} onClick={() => change.mutate({ path: "/refund", method: "POST", body: { amountCents: toCents(refund) }, done: "Refund sent" })}>Send {money(toCents(refund) ?? 0)} back</Button><Button variant="ghost" onClick={() => setConfirming(null)}>Not now</Button></>
                          : <Button variant="outline" disabled={!toCents(refund)} onClick={() => setConfirming("refund")}>Refund</Button>}</div>
                    </div>
                  )}
                </section>

                <section><h3 className="mb-1 text-sm font-semibold">Staff notes</h3>
                  <Textarea aria-label="Staff notes" value={notes} onChange={e => setNotes(e.target.value)} className="min-h-24" />
                  <Button className="mt-2" variant="outline" disabled={change.isPending || notes === (booking.staffNotes ?? "")} onClick={() => patch({ staffNotes: notes }, "Notes saved")}>Save notes</Button>
                </section>
              </TabsContent>

              <TabsContent value="agreement" className="space-y-5 pt-2">
                <p className="rounded-md border p-3 text-sm">
                  {booking.agreement.signed ? `Signed by ${booking.agreement.signedName}${booking.agreement.signedAt ? ` on ${new Date(booking.agreement.signedAt).toLocaleString()}` : ""}.`
                    : booking.agreement.signedRevision != null ? "Changed after signing. The renter must sign again: send them the renter link." : "Not signed yet."}{" "}
                  Everything below is filled in from the booking. Change any field to override it. Changing something the renter signed means they must sign again; return, mileage, fuel and amount-received fields can be filled in after signing without a new signature.
                </p>
                {booking.agreement.sections.map(section => (
                  <fieldset key={section.key} className="rounded-md border p-4"><legend className="px-1 text-sm font-semibold">{section.title}</legend>
                    <div className="grid gap-3 md:grid-cols-2">
                      {section.fields.map(field => {
                        const value = draft[field.key] ?? "", standard = booking.agreement.defaults[field.key] ?? "", edited = value.trim() !== standard.trim();
                        return (
                          <label key={field.key} className={`text-xs text-muted-foreground ${field.multiline ? "md:col-span-2" : ""}`}>
                            <span className="flex items-center justify-between gap-2">{field.label}
                              {edited && <button type="button" className="text-xs text-primary underline" onClick={() => setDraft(d => ({ ...d, [field.key]: standard }))}>Edited · reset</button>}</span>
                            {field.multiline
                              ? <Textarea name={field.key} value={value} onChange={e => setDraft(d => ({ ...d, [field.key]: e.target.value }))} className="mt-1 min-h-20 text-sm text-foreground" />
                              : <Input name={field.key} value={value} onChange={e => setDraft(d => ({ ...d, [field.key]: e.target.value }))} className={`mt-1 text-sm text-foreground ${edited ? "border-primary" : ""}`} />}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                ))}
                {(() => {
                  // At return: work out the additional distance charge from the odometer, the way Turo does.
                  const num = (v?: string) => { const n = Number(String(v ?? "").replace(/[^0-9.]/g, "")); return Number.isFinite(n) && n > 0 ? n : null; };
                  const out = num(draft.milesOut), back = num(draft.milesIn), included = num(draft.milesIncluded), rate = num(draft.additionalMileRate);
                  if (!out || !back || back <= out) return null;
                  if (/unlimited/i.test(draft.milesIncluded ?? "")) return <p data-miles-helper className="rounded-md border p-3 text-sm">Driven {(back - out).toLocaleString()} miles. Unlimited Miles was purchased, so there is no additional distance charge.</p>;
                  if (!included || !rate) return null;
                  const over = Math.max(0, Math.round(back - out - included)), charge = (over * rate).toFixed(2);
                  return <p data-miles-helper className="rounded-md border p-3 text-sm">Driven {(back - out).toLocaleString()} miles with {included.toLocaleString()} included.{" "}
                    {over > 0 ? <>{over.toLocaleString()} extra miles at ${rate.toFixed(2)} is <strong>${charge}</strong>. <button type="button" className="text-primary underline" onClick={() => setDraft(d => ({ ...d, excessMiles: charge }))}>Fill in Excess miles</button></> : "No additional distance charge."}</p>;
                })()}
                <div className="sticky -bottom-4 z-10 -mx-4 flex flex-wrap gap-2 border-t bg-background px-4 pb-4 pt-3 sm:-bottom-6 sm:-mx-6 sm:px-6 sm:pb-6">
                  <Button disabled={!dirty || change.isPending} onClick={() => change.mutate({ path: "/agreement", method: "PUT", body: { fields: draft }, done: "Agreement saved" })}>{change.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save agreement</Button>
                  <Button variant="ghost" disabled={!dirty} onClick={() => setDraft(booking.agreement.fields)}>Discard changes</Button>
                  <Button variant="outline" asChild><a href={buildApiUrl(`${ROOT}/${id}/agreement.pdf`)} target="_blank" rel="noreferrer"><FileText className="mr-2 h-4 w-4" />View PDF</a></Button>
                </div>
              </TabsContent>

              <TabsContent value="emails" className="pt-2"><BookingEmails id={id} renterEmail={booking.customer.email ?? ""} /></TabsContent>
            </Tabs>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

type View = "bookings" | "todo" | "turo";
/**
 * Direct bookings under Operations: every booking made on our own website with its checks, payment,
 * agreement and emails; what staff still have to do; and the Turo side (calendar jobs, double bookings, the agent).
 */
export function DirectBookingsTab() {
  const params = new URLSearchParams(useSearch());
  const [, setLocation] = useLocation();
  const go = (change: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(change)) { if (value) next.set(key, value); else next.delete(key); }
    next.set("tab", "direct-bookings");
    setLocation(`/admin/operations?${next}`, { replace: true });
  };
  const view: View = params.get("view") === "turo" ? "turo" : params.get("view") === "todo" ? "todo" : "bookings";
  const openId = Number(params.get("booking")) || null;
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [terms, setTerms] = useState(false);
  const [extras, setExtras] = useState(false);
  const [vehicles, setVehicles] = useState(false);
  const filtered = view === "bookings" && (!!status || !!search.trim());
  const list = useQuery({ queryKey: [ROOT, "list", filtered ? status : "", filtered ? search.trim() : ""], staleTime: 15_000, refetchInterval: 60_000,
    queryFn: () => rentalApi<{ bookings: Row[] }>(`${ROOT}?${new URLSearchParams(filtered ? { ...(status ? { status } : {}), ...(search.trim() ? { search: search.trim() } : {}) } : {})}`) });
  const turo = useTuroSync();
  const all = list.data?.bookings ?? [];
  const todo = all.filter(row => openItems(row).length > 0).sort((a, b) => a.start.localeCompare(b.start));
  const rows = view === "todo" ? todo : all;
  const turoCount = (turo.data?.open ?? 0) + (turo.data?.unhandledConflicts ?? 0);
  const tab = (key: View, label: string, count: number, alert = false) => (
    <button type="button" role="tab" aria-selected={view === key} onClick={() => go({ view: key === "bookings" ? null : key })}
      className={`min-h-11 rounded-md border px-4 text-sm font-medium ${view === key ? "border-primary bg-primary/10 text-primary" : "border-input bg-card text-foreground hover:border-primary"}`}>
      {label}{count > 0 && <span className={`ml-2 inline-flex min-w-6 justify-center rounded-full px-1.5 py-0.5 text-xs ${alert ? "bg-red-500 text-white" : "bg-amber-500/20 text-amber-700 dark:text-amber-400"}`}>{count}</span>}
    </button>
  );

  return (
    <>
      <div className="space-y-5" data-direct-bookings>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="flex items-center gap-2 text-lg font-semibold leading-tight sm:text-xl"><CalendarCheck className="h-5 w-5" />Direct Bookings</h2>
            <p className="mt-1 text-sm text-muted-foreground">Bookings made on our own website: checks, payment, agreements, emails, and keeping Turo in step.</p></div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setVehicles(true)}><CalendarCheck className="mr-2 h-4 w-4" />Vehicles and prices</Button>
            <Button variant="outline" onClick={() => setExtras(true)}><Tag className="mr-2 h-4 w-4" />Extras and prices</Button>
            <Button variant="outline" onClick={() => setTerms(true)}><FileText className="mr-2 h-4 w-4" />Agreement terms</Button>
            <Button variant="outline" asChild><a href={BOOKING_PAGE} target="_blank" rel="noreferrer">Booking page<ExternalLink className="ml-2 h-4 w-4" /></a></Button>
          </div>
        </div>
        <div role="tablist" aria-label="Direct bookings views" className="flex flex-wrap gap-2">
          {tab("bookings", "All bookings", 0)}{tab("todo", "To do", todo.length)}{tab("turo", "Turo sync", turoCount, (turo.data?.unhandledConflicts ?? 0) > 0)}
        </div>

        {view === "turo" ? <TuroSyncView onOpenBooking={id => go({ booking: String(id) })} /> : (
          <>
            {view === "bookings" && (
              <div className="flex flex-col gap-3 sm:flex-row">
                <select aria-label="Status" className={SELECT} value={status} onChange={e => setStatus(e.target.value)}>
                  <option value="">All bookings</option>{(Object.keys(STATUS) as Status[]).map(s => <option key={s} value={s}>{STATUS[s].label}</option>)}
                </select>
                <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input aria-label="Search bookings" placeholder="Search by name, email, phone or reference" className="pl-9" value={search} onChange={e => setSearch(e.target.value)} /></div>
              </div>
            )}
            {view === "todo" && <p className="text-sm text-muted-foreground">Booked rentals with something still open, soonest pick-up first. Staff are also emailed two days before a pick-up that still has open checks.</p>}

            {list.isLoading ? <p className="flex items-center text-sm text-muted-foreground" role="status"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading bookings…</p>
              : list.isError ? <p role="alert" className="text-sm text-destructive">{(list.error as Error).message} <button type="button" className="underline" onClick={() => void list.refetch()}>Retry</button></p>
              : rows.length === 0 ? <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">{view === "todo" ? "Nothing to do. Every booked rental has its checks, payment and agreement in order."
                : filtered ? "No bookings match." : "No direct rentals yet. Use Vehicles and prices to choose which vehicles can be booked. Bookings appear here as soon as a renter starts one."}</CardContent></Card>
              : (
                <ul className="space-y-2" data-rental-list>
                  {rows.map(row => {
                    const items = openItems(row);
                    return (
                      <li key={row.id}>
                        <button type="button" onClick={() => go({ booking: String(row.id) })} className="grid w-full gap-x-6 gap-y-2 rounded-lg border bg-card p-4 text-left hover:border-primary md:grid-cols-[1.2fr_1.3fr_1.5fr_auto] md:items-center">
                          <span><span className="flex items-center gap-2 font-medium">{row.customer || "No name yet"}{row.needsAttention && <AlertTriangle className="h-4 w-4 text-amber-500" aria-label="Needs attention" />}</span>
                            <span className="block text-xs text-muted-foreground">{row.reference}{row.phone ? ` · ${row.phone}` : ""}</span></span>
                          <span className="text-sm">{row.car}<span className="block text-xs text-muted-foreground">{wallLabel(row.start)} → {wallLabel(row.end)}</span></span>
                          {items.length > 0
                            ? <span className="flex flex-wrap gap-1.5">{items.map(item => <span key={item} className="rounded-full border border-amber-500/60 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400">{item}</span>)}</span>
                            : <span className="text-xs text-muted-foreground">License: {CHECK[row.licenseStatus]} · Insurance: {row.insuranceChoice === "bonzah" && row.insuranceProvider !== "bonzah_proof" ? "Bonzah" : CHECK[row.insuranceStatus]}
                              <span className="block">{row.signed ? "Agreement signed" : "Agreement not signed"} · {row.paidCents > 0 ? `Paid ${money(row.paidCents)}` : `Due ${money(row.dueNowCents)}`}</span></span>}
                          <StatusBadge status={row.status} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
          </>
        )}
      </div>
      {openId != null && <BookingDialog id={openId} onClose={() => go({ booking: null })} />}
      {terms && <TermsDialog onClose={() => setTerms(false)} />}
      {extras && <ExtrasDialog onClose={() => setExtras(false)} />}
      {vehicles && <VehiclesDialog onClose={() => setVehicles(false)} />}
    </>
  );
}

/** The old address. Direct bookings now live under Operations; saved links and emails keep working. */
export default function DirectRentalsRedirect() {
  const params = new URLSearchParams(useSearch());
  params.set("tab", "direct-bookings");
  return <Redirect to={`/admin/operations?${params}`} replace />;
}
