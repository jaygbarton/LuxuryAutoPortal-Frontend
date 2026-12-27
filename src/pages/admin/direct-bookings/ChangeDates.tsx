/**
 * Editing a booked trip, on the booking screen. Staff pick new dates, another pick-up location or other extras; the
 * server re-prices the whole trip (with the length discount for the new number of days) and shows a before/after.
 * Nothing is saved until "Save changes". Afterwards the booking shows what the renter owes or is owed.
 * The renter's own details (name, contact, license) are corrected in a second dialog, with no pricing.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { clock, money, rentalApi, TIME_OPTIONS, wallLabel } from "@/lib/directRental";
import { ROOT, SELECT, when } from "./shared";
import { extraChoices, RENTER_FIELDS, renterChanges, renterForm, tripForm, tripRequest, type RenterForm, type TripForm, type TripOptions } from "./tripEdit";

export interface TripSide { start: string; end: string; days: number; rentalCents: number; discountCents: number; discountLabel: string | null; discountPercent: number | null; tripTotalCents: number; dueNowCents: number }
export interface TripChange { id: number; before: TripSide; after: TripSide; differenceCents: number; counted: boolean; discountNote: string; /** What changed besides the dates: the pick-up location, the extras. */ detailNote?: string; changedBy: string | null; createdAt: string }
export interface TripBalance { owedByRenterCents: number; owedToRenterCents: number; paymentLink: { amountCents: number; sentAt: string } | null; canPayOnline: boolean; canRefundOnline: boolean }
/** What a change to the trip would do, before it is saved. */
export interface DatesPreview {
  before: TripSide; after: TripSide; differenceCents: number; discount: { changed: boolean; text: string }; rule: string | null; hint: string | null;
  available: boolean; reason: string | null; added: { start: string; end: string }[]; removed: { start: string; end: string }[]; warnings: string[];
  settlement: { kind: "owes" | "refund" | "unpaid" | "none"; amountCents: number; online: boolean; text: string };
  agreementNote: string | null; turoNote: string; renter: string;
  /** False when only the pick-up location or the extras change. */
  datesChanged?: boolean;
  location?: { before: string; after: string; beforeFeeCents: number; afterFeeCents: number } | null;
  extras?: { before: string; after: string } | null;
  /** Set when the booking moves to another car. */
  car?: { before: string; after: string } | null;
}
interface Changeable { id: number; reference: string; status: string; version: number; start: string; end: string; car?: { id: number } }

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

/** A change to a trip, before and after: what moves, and what it does to the price. */
function ChangeTable({ change }: { change: DatesPreview }) {
  return (
      <div className="overflow-x-auto rounded-md border p-3">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground"><th className="pb-1 pr-3 font-medium"><span className="sr-only">Item</span></th><th className="pb-1 pr-3 font-medium">Before</th><th className="pb-1 font-medium">After</th></tr></thead>
          <tbody>
            {change.car && <Compare label="Vehicle" before={change.car.before} after={change.car.after} />}
            <Compare label="Pick-up" before={wallLabel(change.before.start)} after={wallLabel(change.after.start)} />
            <Compare label="Return" before={wallLabel(change.before.end)} after={wallLabel(change.after.end)} />
            {change.location && <Compare label="Location" before={change.location.before} after={change.location.after} />}
            {change.location && <Compare label="Delivery fee" before={money(change.location.beforeFeeCents)} after={money(change.location.afterFeeCents)} />}
            {change.extras && <Compare label="Extras" before={change.extras.before} after={change.extras.after} />}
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
  );
}

/** Staff edit a booked trip: its dates, where the car is picked up and returned, and its extras. The server re-prices it and shows a before/after first. */
export function EditTripDialog<B extends Changeable>({ booking, onClose, onSaved }: { booking: B; onClose: () => void; onSaved: (result: { booking: B; change: DatesPreview }) => void }) {
  const [form, setForm] = useState<TripForm>(() => tripForm(booking));
  // Pick-up locations belong to a car, so choosing another car loads that car's.
  const carId = form.carId ?? booking.car?.id, otherCar = booking.car != null && carId !== booking.car.id;
  const options = useQuery({ queryKey: [ROOT, "trip-options", booking.id, booking.version, otherCar ? carId : "booked"], retry: false, staleTime: 0,
    queryFn: () => rentalApi<{ options: TripOptions }>(`${ROOT}/${booking.id}/trip-options${otherCar ? `?carId=${carId}` : ""}`) });
  const offered = options.data?.options;
  // The location and extras start as the booking has them, once they are known. Dates typed meanwhile are kept.
  // After another car is picked, the location becomes the one the server suggests on that car; the extras stay as chosen.
  const [filledFor, setFilledFor] = useState<number | "booked" | null>(null), optionsFor = offered ? (otherCar ? carId! : "booked") : null;
  useEffect(() => {
    if (!offered || optionsFor === filledFor) return;
    setForm(current => filledFor === null ? { ...tripForm(booking, offered), start: current.start, end: current.end, carId: current.carId }
      : { ...current, locationId: offered.current.locationId, deliveryAddress: offered.current.deliveryAddress });
    setFilledFor(optionsFor);
  }, [offered, optionsFor, filledFor, booking]);
  // The cars the booking can move to, kept while another car's locations load.
  const [cars, setCars] = useState<NonNullable<TripOptions["cars"]>>([]);
  useEffect(() => { if (offered?.canChangeCar && offered.cars?.length) setCars(offered.cars); }, [offered]);
  const set = (patch: Partial<TripForm>) => setForm(current => ({ ...current, ...patch }));
  const filled = filledFor !== null && optionsFor === filledFor;
  const { body, changed, problem: found } = tripRequest(booking, filled ? offered : undefined, form);
  // While another car's locations load there is nothing to price yet, and nothing wrong either.
  const waiting = otherCar && !filled && !options.isError, problem = waiting ? null : found;
  // The car is out (or back): the pick-up already happened, so only the return can move.
  const returnOnly = booking.status === "active" || booking.status === "completed";
  const place = offered?.locations.find(location => location.id === form.locationId);
  const preview = useQuery({ queryKey: [ROOT, "dates-preview", booking.id, booking.version, JSON.stringify(body)], enabled: changed && !problem && !waiting, retry: false, staleTime: 0, gcTime: 0,
    queryFn: () => rentalApi<{ change: DatesPreview }>(`${ROOT}/${booking.id}/dates/preview`, "POST", body) });
  const change = preview.data?.change;
  const save = useMutation({
    mutationFn: () => rentalApi<{ booking: B; change: DatesPreview }>(`${ROOT}/${booking.id}/dates`, "POST", { ...body, version: booking.version, expectedTotalCents: change!.after.tripTotalCents }),
    onSuccess: onSaved,
    // The price or the booking moved since the preview: show the new numbers before trying again.
    onError: () => void preview.refetch(),
  });

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[94vh] max-w-2xl overflow-y-auto" data-change-dates>
        <DialogHeader><DialogTitle>Edit trip · {booking.reference}</DialogTitle>
          <DialogDescription>Now {wallLabel(booking.start)} to {wallLabel(booking.end)}. Change the dates, {cars.length > 1 ? "the vehicle, " : ""}the pick-up location or the extras. The trip is re-priced and you see the new total first. Nothing changes until you save.</DialogDescription></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <When label="New pick-up" day={form.start.slice(0, 10)} time={form.start.slice(11, 16)} onDay={day => set({ start: `${day}T${form.start.slice(11, 16)}` })} onTime={time => set({ start: `${form.start.slice(0, 10)}T${time}` })} disabled={returnOnly} />
          <When label="New return" day={form.end.slice(0, 10)} time={form.end.slice(11, 16)} onDay={day => set({ end: `${day}T${form.end.slice(11, 16)}` })} onTime={time => set({ end: `${form.end.slice(0, 10)}T${time}` })} />
        </div>
        {returnOnly && <p className="text-xs text-muted-foreground">The car has been picked up, so the pick-up time cannot be changed.</p>}
        {cars.length > 1 && booking.car && (
          <div className="min-w-0" data-trip-car>
            <label htmlFor="trip-car" className="text-sm font-medium">Vehicle</label>
            <select id="trip-car" className={`${SELECT} mt-1 block w-full`} value={carId} onChange={e => set({ carId: Number(e.target.value) === booking.car!.id ? null : Number(e.target.value) })}>
              {cars.map(car => <option key={car.id} value={car.id}>{car.label}{car.plate ? ` · ${car.plate}` : ""}{car.id === booking.car!.id ? " (booked)" : ""}</option>)}
            </select>
            <p className="mt-1 text-xs text-muted-foreground">{otherCar ? "The whole trip is priced at this vehicle's prices, and it must be free for all of the trip's days."
              : "Pick another vehicle to move this booking to it. The trip is then priced at that vehicle's prices."}</p>
          </div>
        )}

        {options.isLoading ? <p role="status" className="flex items-center text-sm text-muted-foreground"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading the pick-up locations and extras…</p>
          : !offered ? <p role="status" className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">{otherCar ? `That vehicle's pick-up locations could not be loaded${options.error ? `: ${(options.error as Error).message}` : "."} Pick the booked vehicle again to go on.`
            : "The pick-up locations and extras could not be loaded, so only the dates can be changed right now."}</p>
          : (
            <div className="space-y-4" data-trip-options>
              {offered.locations.length > 0 && (
                <div className="min-w-0">
                  <label htmlFor="trip-location" className="text-sm font-medium">Pick-up and return location</label>
                  <select id="trip-location" className={`${SELECT} mt-1 block w-full`} value={form.locationId ?? ""} onChange={e => set({ locationId: Number(e.target.value) })}>
                    {form.locationId == null && <option value="" disabled>{offered.current.locationName}</option>}
                    {offered.locations.map(location => <option key={location.id} value={location.id}>{location.name} ({location.feeCents ? money(location.feeCents) : "no fee"})</option>)}
                  </select>
                  {place?.custom && (
                    <div className="mt-2">
                      <label htmlFor="trip-delivery-address" className="text-sm font-medium">Delivery address</label>
                      <Input id="trip-delivery-address" className="mt-1" value={form.deliveryAddress} maxLength={250} placeholder="Street, city, state and ZIP" onChange={e => set({ deliveryAddress: e.target.value })} />
                      <p className="mt-1 text-xs text-muted-foreground">Online, custom delivery covers up to {offered.customDeliveryMiles} miles from the car's home location. You are told if this address is farther.</p>
                    </div>
                  )}
                </div>
              )}
              <fieldset className="min-w-0"><legend className="text-sm font-medium">Extras</legend>
                <ul className="mt-1 grid gap-x-4 gap-y-1 sm:grid-cols-2">
                  {extraChoices(offered).map(extra => {
                    const quantity = form.extras[extra.id] ?? 0;
                    return (
                      <li key={extra.id} className="flex min-h-10 items-center gap-2 text-sm">
                        <input id={`trip-extra-${extra.id}`} type="checkbox" className="h-4 w-4 shrink-0" checked={quantity > 0} onChange={e => set({ extras: { ...form.extras, [extra.id]: e.target.checked ? 1 : 0 } })} />
                        <label htmlFor={`trip-extra-${extra.id}`} className="min-w-0 flex-1">{extra.label} <span className="text-muted-foreground">{money(extra.unitCents)}{extra.perDay ? " a day" : ""}</span></label>
                        {quantity > 0 && extra.max > 1 && (
                          <select aria-label={`${extra.label} quantity`} className={`${SELECT} h-9 w-16 px-2`} value={quantity} onChange={e => set({ extras: { ...form.extras, [extra.id]: Number(e.target.value) } })}>
                            {Array.from({ length: extra.max }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
                          </select>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-1 text-xs text-muted-foreground">An extra already on the booking keeps the price it was booked at. One you add now takes today's price.</p>
              </fieldset>
            </div>
          )}

        {problem ? <p role="alert" className="text-sm text-red-500">{problem}</p>
          : waiting ? null
          : !changed ? <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">Change the dates, {cars.length > 1 ? "the vehicle, " : ""}the pick-up location or the extras to see the new price.</p>
          : preview.isLoading ? <p role="status" className="flex items-center text-sm text-muted-foreground"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Pricing the change…</p>
          : preview.isError ? <p role="alert" className="rounded-md border border-red-400/60 bg-red-500/5 p-3 text-sm text-red-500">{(preview.error as Error).message}</p>
          : change && (
            <div className="space-y-3" data-dates-preview>
              {!change.available && <p role="alert" className="flex gap-2 rounded-md border border-red-400/60 bg-red-500/5 p-3 text-sm text-red-500"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{change.reason}</p>}
              <ChangeTable change={change} />
              {change.datesChanged !== false && <p className="text-sm" data-dates-discount>{change.discount.text}</p>}
              {change.datesChanged !== false && change.hint && <p className="text-sm text-emerald-600">{change.hint}</p>}
              <p className="rounded-md bg-muted p-3 text-sm" data-dates-settlement>{change.settlement.text}</p>
              {change.warnings.map(warning => <p key={warning} className="flex gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />{warning}</p>)}
              <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                <li>{change.renter}</li><li>{change.turoNote}</li>{change.agreementNote && <li>{change.agreementNote}</li>}
                <li>The trip as it was before the change is kept in the booking's history.</li>
              </ul>
            </div>
          )}
        {save.isError && <p role="alert" className="rounded-md border border-red-400/60 bg-red-500/5 p-3 text-sm text-red-500">{(save.error as Error).message}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" className="min-h-10" onClick={onClose}>Keep it as it is</Button>
          <Button className="min-h-10" disabled={!changed || !!problem || waiting || !change?.available || preview.isFetching || save.isPending} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save changes</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Staff correct the renter's details on a booking: name, contact, address, date of birth and license. Only what was changed is sent. */
export function EditRenterDialog<B extends { id: number; reference: string; status: string; version: number; customer: Record<string, any>; agreement: { signed: boolean } }>({ booking, onClose, onSaved }:
  { booking: B; onClose: () => void; onSaved: (result: { booking: B; signAgain: boolean }) => void }) {
  const [form, setForm] = useState<RenterForm>(() => renterForm(booking.customer));
  const { changes, problem } = renterChanges(booking.customer, form);
  const changed = Object.keys(changes).length > 0;
  const save = useMutation({ mutationFn: () => rentalApi<{ booking: B; signAgain: boolean }>(`${ROOT}/${booking.id}/renter`, "PUT", { ...changes, version: booking.version }), onSuccess: onSaved });
  // While the renter can still sign online, a change to a signed agreement has to be signed again.
  const signsAgain = booking.agreement.signed && ["pending", "requested", "confirmed"].includes(booking.status);
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[94vh] max-w-2xl overflow-y-auto" data-edit-renter>
        <DialogHeader><DialogTitle>Edit renter details · {booking.reference}</DialogTitle>
          <DialogDescription>Correct the renter's name, contact details, address, date of birth or license. These are printed on the rental agreement.</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (changed && !problem) save.mutate(); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            {RENTER_FIELDS.map(field => (
              <div key={field.key} className={"wide" in field && field.wide ? "min-w-0 sm:col-span-2" : "min-w-0"}>
                <label htmlFor={`renter-${field.key}`} className="text-sm font-medium">{field.label}</label>
                <Input id={`renter-${field.key}`} className="mt-1" type={"type" in field ? field.type : "text"} value={form[field.key]} onChange={e => setForm(current => ({ ...current, [field.key]: e.target.value }))} />
              </div>
            ))}
          </div>
          {booking.agreement.signed && <p className="flex gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm" data-renter-signing><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            {signsAgain ? "The renter has signed the agreement. These details are printed on it, so after you save they have to sign it again from their booking link."
              : "The renter has signed the agreement and the car is already out, so the signature stays. The agreement will show the corrected details."}</p>}
          {problem && <p role="alert" className="text-sm text-red-500">{problem}</p>}
          {save.isError && <p role="alert" className="rounded-md border border-red-400/60 bg-red-500/5 p-3 text-sm text-red-500">{(save.error as Error).message}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" className="min-h-10" onClick={onClose}>Keep them as they are</Button>
            <Button type="submit" className="min-h-10" disabled={!changed || !!problem || save.isPending}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save renter details</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A change the renter asked for from their booking page, as the booking sends it. */
export interface ChangeRequestView {
  id: number; createdAt: string; note: string; start: string; end: string; days: number | null;
  /** The totals the renter was shown when they asked. */
  beforeTotalCents: number | null; afterTotalCents: number | null; differenceCents: number; details: string[];
  /** What approving it would do now, or why it can no longer be made as asked. */
  change: DatesPreview | null; problem: string | null;
}
/**
 * On the booking: a change the renter asked for, waiting for staff. Approving makes it exactly as "Edit trip" would
 * (at the day prices the renter was shown); declining leaves the booking alone. The renter is emailed either way.
 */
export function ChangeRequestPanel<B extends Changeable>({ booking, request, onDone }: { booking: B; request: ChangeRequestView;
  onDone: (result: { booking: B; change?: DatesPreview }, outcome: "approved" | "declined") => void }) {
  const [declining, setDeclining] = useState(false), [reason, setReason] = useState("");
  const change = request.change;
  const approve = useMutation({
    mutationFn: () => rentalApi<{ booking: B; change: DatesPreview }>(`${ROOT}/${booking.id}/change-request/approve`, "POST", { version: booking.version, requestId: request.id, expectedTotalCents: change!.after.tripTotalCents }),
    onSuccess: result => onDone(result, "approved"),
  });
  const decline = useMutation({
    mutationFn: () => rentalApi<{ booking: B }>(`${ROOT}/${booking.id}/change-request/decline`, "POST", { requestId: request.id, ...(reason.trim() ? { reason: reason.trim() } : {}) }),
    onSuccess: result => onDone(result, "declined"),
  });
  const busy = approve.isPending || decline.isPending, failed = (approve.error ?? decline.error) as Error | null;
  return (
    <section data-change-request={request.id} className="space-y-3 rounded-md border border-amber-500/60 bg-amber-500/5 p-3">
      <div>
        <h3 className="text-sm font-semibold">The renter asked to change this trip</h3>
        <p className="text-xs text-muted-foreground">Asked {when(request.createdAt)}. Nothing has changed yet: not the booking, not Turo, not the renter's money.</p>
      </div>
      {request.note && <p className="rounded-md bg-muted p-3 text-sm" data-request-note><span className="font-medium">Their note:</span> {request.note}</p>}
      {request.problem ? <p role="alert" className="flex gap-2 rounded-md border border-red-400/60 bg-red-500/5 p-3 text-sm text-red-500"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{request.problem}</p>
        : change && (
          <div className="space-y-3">
            {!change.available && <p role="alert" className="flex gap-2 rounded-md border border-red-400/60 bg-red-500/5 p-3 text-sm text-red-500"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{change.reason}</p>}
            <ChangeTable change={change} />
            {request.afterTotalCents != null && request.afterTotalCents !== change.after.tripTotalCents
              && <p className="flex gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />The renter was shown a total of {money(request.afterTotalCents)}. Approving now gives {money(change.after.tripTotalCents)}, because the booking or a fee changed since they asked.</p>}
            <p className="rounded-md bg-muted p-3 text-sm" data-dates-settlement>{change.settlement.text}</p>
            {change.warnings.map(warning => <p key={warning} className="flex gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />{warning}</p>)}
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
              <li>Approving emails the renter that their change was made. Declining emails them that it was not.</li>
              <li>{change.turoNote}</li>{change.agreementNote && <li>{change.agreementNote}</li>}
            </ul>
          </div>
        )}
      {failed && <p role="alert" className="rounded-md border border-red-400/60 bg-red-500/5 p-3 text-sm text-red-500">{failed.message}</p>}
      {declining ? (
        <div className="space-y-2">
          <label htmlFor="decline-reason" className="text-sm font-medium">Why it cannot be made (emailed to the renter)</label>
          <textarea id="decline-reason" className="block min-h-20 w-full rounded-md border bg-background p-2 text-sm" maxLength={500} value={reason} onChange={e => setReason(e.target.value)} placeholder="For example: the car is booked right after your trip." />
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" className="min-h-10" disabled={busy} onClick={() => decline.mutate()}>{decline.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Decline and email the renter</Button>
            <Button variant="ghost" className="min-h-10" disabled={busy} onClick={() => setDeclining(false)}>Back</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-10" disabled={busy || !change?.available} onClick={() => approve.mutate()}>{approve.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Approve change</Button>
          <Button variant="outline" className="min-h-10" disabled={busy} onClick={() => setDeclining(true)}>Decline</Button>
        </div>
      )}
    </section>
  );
}

/**
 * On the booking: every change made to the trip, and the money that still has to move because of them.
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
      <h3 className="mb-1 text-sm font-semibold">Trip changes</h3>
      {owes > 0 && balance && (
        <div className="mb-3 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm" data-balance="owes">
          <p className="font-medium">The renter owes {money(owes)} for the change to the trip.</p>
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
          <p className="font-medium">The renter is owed {money(owed)} back for the change to the trip.</p>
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
            <span className="block text-xs text-muted-foreground">{change.differenceCents ? `${signed(change.differenceCents)}. ` : ""}{change.detailNote ? `${change.detailNote} ` : ""}{change.discountNote} {when(change.createdAt)}{change.changedBy ? ` by ${change.changedBy}` : ""}.</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
