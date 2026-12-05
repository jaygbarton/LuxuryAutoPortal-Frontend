/**
 * Changing a booked trip's dates, on the booking screen. Staff pick a new pick-up and/or return; the server
 * re-prices the whole trip with the length discount for the new number of days and shows a before/after.
 * Nothing is saved until "Save new dates". Afterwards the booking shows what the renter owes or is owed.
 */
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { clock, money, rentalApi, TIME_OPTIONS, wallLabel } from "@/lib/directRental";
import { ROOT, SELECT, when } from "./shared";

export interface TripSide { start: string; end: string; days: number; rentalCents: number; discountCents: number; discountLabel: string | null; discountPercent: number | null; tripTotalCents: number; dueNowCents: number }
export interface TripChange { id: number; before: TripSide; after: TripSide; differenceCents: number; counted: boolean; discountNote: string; changedBy: string | null; createdAt: string }
export interface TripBalance { owedByRenterCents: number; owedToRenterCents: number; paymentLink: { amountCents: number; sentAt: string } | null; canPayOnline: boolean; canRefundOnline: boolean }
/** What a change of dates would do, before it is saved. */
export interface DatesPreview {
  before: TripSide; after: TripSide; differenceCents: number; discount: { changed: boolean; text: string }; rule: string | null; hint: string | null;
  available: boolean; reason: string | null; added: { start: string; end: string }[]; removed: { start: string; end: string }[]; warnings: string[];
  settlement: { kind: "owes" | "refund" | "unpaid" | "none"; amountCents: number; online: boolean; text: string };
  agreementNote: string | null; turoNote: string; renter: string;
}
interface Changeable { id: number; reference: string; status: string; version: number; start: string; end: string }

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
const discountOf = (side: TripSide) => (side.discountCents ? `${side.discountLabel ?? "Discount"}${side.discountPercent ? ` (${side.discountPercent}% off)` : ""}` : "None");
/** "+$203.66" or "−$98.54". */
export const signed = (cents: number) => `${cents < 0 ? "−" : "+"}${money(Math.abs(cents))}`;

function When({ label, day, time, onDay, onTime, disabled }: { label: string; day: string; time: string; onDay: (v: string) => void; onTime: (v: string) => void; disabled?: boolean }) {
  // A booking can hold a time that is not on the half hour (an early return at 2:10 PM): keep it selectable.
  const times = TIME_OPTIONS.includes(time) ? TIME_OPTIONS : [...TIME_OPTIONS, time].sort();
  return (
    <fieldset disabled={disabled} className="min-w-0"><legend className="text-sm font-medium">{label}</legend>
      <div className="mt-1 flex gap-2">
        <Input type="date" aria-label={`${label} date`} value={day} onChange={e => onDay(e.target.value)} className="min-w-0 flex-1" />
        <select aria-label={`${label} time`} value={time} onChange={e => onTime(e.target.value)} className={`${SELECT} w-32`}>{times.map(t => <option key={t} value={t}>{clock(t)}</option>)}</select>
      </div>
    </fieldset>
  );
}

function Compare({ label, before, after, strong }: { label: string; before: string; after: string; strong?: boolean }) {
  const changed = before !== after;
  return (
    <tr className={strong ? "font-semibold" : ""}>
      <th scope="row" className="py-1.5 pr-3 text-left font-normal text-muted-foreground">{label}</th>
      <td className="py-1.5 pr-3 tabular-nums">{before}</td>
      <td className={`py-1.5 tabular-nums ${changed ? "text-foreground" : "text-muted-foreground"}`}>{after}{changed && !strong && <span className="sr-only"> (changed)</span>}</td>
    </tr>
  );
}

export function ChangeDatesDialog<B extends Changeable>({ booking, onClose, onSaved }: { booking: B; onClose: () => void; onSaved: (result: { booking: B; change: DatesPreview }) => void }) {
  const [startDay, setStartDay] = useState(booking.start.slice(0, 10)), [startTime, setStartTime] = useState(booking.start.slice(11, 16));
  const [endDay, setEndDay] = useState(booking.end.slice(0, 10)), [endTime, setEndTime] = useState(booking.end.slice(11, 16));
  const start = `${startDay}T${startTime}`, end = `${endDay}T${endTime}`;
  const same = start === booking.start.replace(" ", "T").slice(0, 16) && end === booking.end.replace(" ", "T").slice(0, 16);
  const ordered = !!startDay && !!endDay && end > start;
  // The car is out (or back): the pick-up already happened, so only the return can move.
  const returnOnly = booking.status === "active" || booking.status === "completed";
  const preview = useQuery({ queryKey: [ROOT, "dates-preview", booking.id, booking.version, start, end], enabled: !same && ordered, retry: false, staleTime: 0, gcTime: 0,
    queryFn: () => rentalApi<{ change: DatesPreview }>(`${ROOT}/${booking.id}/dates/preview`, "POST", { start, end }) });
  const change = preview.data?.change;
  const save = useMutation({
    mutationFn: () => rentalApi<{ booking: B; change: DatesPreview }>(`${ROOT}/${booking.id}/dates`, "POST", { start, end, version: booking.version, expectedTotalCents: change!.after.tripTotalCents }),
    onSuccess: onSaved,
    // The price or the booking moved since the preview: show the new numbers before trying again.
    onError: () => void preview.refetch(),
  });

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[94vh] max-w-2xl overflow-y-auto" data-change-dates>
        <DialogHeader><DialogTitle>Change dates · {booking.reference}</DialogTitle>
          <DialogDescription>Now {wallLabel(booking.start)} to {wallLabel(booking.end)}. The whole trip is re-priced for the new dates, with the length discount for the new number of days. Nothing changes until you save.</DialogDescription></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <When label="New pick-up" day={startDay} time={startTime} onDay={setStartDay} onTime={setStartTime} disabled={returnOnly} />
          <When label="New return" day={endDay} time={endTime} onDay={setEndDay} onTime={setEndTime} />
        </div>
        {returnOnly && <p className="text-xs text-muted-foreground">The car has been picked up, so only the return can be changed.</p>}

        {same ? <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">Pick a new pick-up or return to see the new price.</p>
          : !ordered ? <p role="alert" className="text-sm text-red-500">The return must be after the pick-up.</p>
          : preview.isLoading ? <p role="status" className="flex items-center text-sm text-muted-foreground"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Pricing the new dates…</p>
          : preview.isError ? <p role="alert" className="rounded-md border border-red-400/60 bg-red-500/5 p-3 text-sm text-red-500">{(preview.error as Error).message}</p>
          : change && (
            <div className="space-y-3" data-dates-preview>
              {!change.available && <p role="alert" className="flex gap-2 rounded-md border border-red-400/60 bg-red-500/5 p-3 text-sm text-red-500"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{change.reason}</p>}
              <div className="overflow-x-auto rounded-md border p-3">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground"><th className="pb-1 pr-3 font-medium"><span className="sr-only">Item</span></th><th className="pb-1 pr-3 font-medium">Before</th><th className="pb-1 font-medium">After</th></tr></thead>
                  <tbody>
                    <Compare label="Pick-up" before={wallLabel(change.before.start)} after={wallLabel(change.after.start)} />
                    <Compare label="Return" before={wallLabel(change.before.end)} after={wallLabel(change.after.end)} />
                    <Compare label="Length" before={days(change.before.days)} after={days(change.after.days)} />
                    <Compare label="Rental" before={money(change.before.rentalCents)} after={money(change.after.rentalCents)} />
                    <Compare label="Length discount" before={discountOf(change.before)} after={discountOf(change.after)} />
                    <Compare label="Discount amount" before={change.before.discountCents ? `−${money(change.before.discountCents)}` : money(0)} after={change.after.discountCents ? `−${money(change.after.discountCents)}` : money(0)} />
                    <Compare label="Trip total" before={money(change.before.tripTotalCents)} after={money(change.after.tripTotalCents)} strong />
                  </tbody>
                </table>
                <p className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2 text-sm font-semibold" data-dates-difference>Difference
                  <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span className={change.differenceCents > 0 ? "text-amber-600" : change.differenceCents < 0 ? "text-emerald-600" : ""}>{change.differenceCents ? signed(change.differenceCents) : "No change"}</span></p>
              </div>
              <p className="text-sm" data-dates-discount>{change.discount.text}</p>
              {change.hint && <p className="text-sm text-emerald-600">{change.hint}</p>}
              <p className="rounded-md bg-muted p-3 text-sm" data-dates-settlement>{change.settlement.text}</p>
              {change.warnings.map(warning => <p key={warning} className="flex gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />{warning}</p>)}
              <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                <li>{change.renter}</li><li>{change.turoNote}</li>{change.agreementNote && <li>{change.agreementNote}</li>}
                <li>The price before the change is kept in the booking's history.</li>
              </ul>
            </div>
          )}
        {save.isError && <p role="alert" className="rounded-md border border-red-400/60 bg-red-500/5 p-3 text-sm text-red-500">{(save.error as Error).message}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" className="min-h-10" onClick={onClose}>Keep the dates</Button>
          <Button className="min-h-10" disabled={same || !change?.available || preview.isFetching || save.isPending} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save new dates</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * On the booking: every change made to the dates, and the money that still has to move because of them.
 * `act` posts to the booking (the caller adds the booking's version and shows the result).
 */
export function TripChanges({ changes, balance, busy, act }: { changes: TripChange[]; balance: TripBalance | undefined;
  busy: boolean; act: (path: string, body: Record<string, unknown>, done: string) => void }) {
  const [confirming, setConfirming] = useState<"refund" | "collected" | "returned" | null>(null);
  const owes = balance?.owedByRenterCents ?? 0, owed = balance?.owedToRenterCents ?? 0;
  if (!changes.length && !owes && !owed) return null;
  const go = (path: string, body: Record<string, unknown>, done: string) => { setConfirming(null); act(path, body, done); };
  return (
    <section data-trip-changes className="rounded-md border p-3">
      <h3 className="mb-1 text-sm font-semibold">Date changes</h3>
      {owes > 0 && balance && (
        <div className="mb-3 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm" data-balance="owes">
          <p className="font-medium">The renter owes {money(owes)} for the change of dates.</p>
          <p className="text-xs text-muted-foreground">{balance.paymentLink ? `A payment link for ${money(balance.paymentLink.amountCents)} was emailed ${when(balance.paymentLink.sentAt)}. It works for 24 hours.` : balance.canPayOnline ? "No payment link is open." : "Online payment is not set up, so collect it by phone, card reader or cash."}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {balance.canPayOnline && <Button size="sm" variant="outline" className="min-h-10" disabled={busy} onClick={() => go("/balance/link", {}, "Payment link emailed to the renter")}>{balance.paymentLink ? "Email a new payment link" : "Email a payment link"}</Button>}
            {confirming === "collected"
              ? <><Button size="sm" className="min-h-10" disabled={busy} onClick={() => go("/balance/settled", {}, "Recorded as collected")}>Yes, {money(owes)} was collected</Button><Button size="sm" variant="ghost" className="min-h-10" onClick={() => setConfirming(null)}>Not yet</Button></>
              : <Button size="sm" variant="ghost" className="min-h-10" disabled={busy} onClick={() => setConfirming("collected")}>Collected outside the website</Button>}
          </div>
        </div>
      )}
      {owed > 0 && balance && (
        <div className="mb-3 rounded-md border border-emerald-500/50 bg-emerald-500/10 p-3 text-sm" data-balance="owed">
          <p className="font-medium">The renter is owed {money(owed)} back for the change of dates.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {balance.canRefundOnline && (confirming === "refund"
              ? <><Button size="sm" variant="destructive" className="min-h-10" disabled={busy} onClick={() => go("/refund", { amountCents: owed, tripChange: true }, "Refund sent")}>Send {money(owed)} back to their card</Button><Button size="sm" variant="ghost" className="min-h-10" onClick={() => setConfirming(null)}>Not now</Button></>
              : <Button size="sm" variant="outline" className="min-h-10" disabled={busy} onClick={() => setConfirming("refund")}>Refund difference</Button>)}
            {confirming === "returned"
              ? <><Button size="sm" className="min-h-10" disabled={busy} onClick={() => go("/balance/settled", {}, "Recorded as returned")}>Yes, {money(owed)} was returned</Button><Button size="sm" variant="ghost" className="min-h-10" onClick={() => setConfirming(null)}>Not yet</Button></>
              : confirming !== "refund" && <Button size="sm" variant="ghost" className="min-h-10" disabled={busy} onClick={() => setConfirming("returned")}>Returned outside the website</Button>}
          </div>
        </div>
      )}
      <ul className="space-y-2">
        {changes.map(change => (
          <li key={change.id} className="text-sm" data-trip-change>
            <span className="font-medium">{wallLabel(change.before.start)} to {wallLabel(change.before.end)}</span> ({days(change.before.days)}, {money(change.before.tripTotalCents)})
            <ArrowRight className="mx-1.5 inline h-3.5 w-3.5 text-muted-foreground" aria-label="changed to" />
            <span className="font-medium">{wallLabel(change.after.start)} to {wallLabel(change.after.end)}</span> ({days(change.after.days)}, {money(change.after.tripTotalCents)})
            <span className="block text-xs text-muted-foreground">{change.differenceCents ? `${signed(change.differenceCents)}. ` : ""}{change.discountNote} {when(change.createdAt)}{change.changedBy ? ` by ${change.changedBy}` : ""}.</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
