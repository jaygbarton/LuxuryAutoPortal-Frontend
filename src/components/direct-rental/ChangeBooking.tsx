/**
 * On the renter's own booking page, after booking: ask for a change to the trip.
 *
 * The renter picks new dates, another pick-up location or other extras and sees the new price. Sending it only asks:
 * the booking stays as it is until Golden Luxury Auto approves it, and they are emailed either way. While a request
 * is waiting it can be withdrawn. Once the trip has started, only the return can be asked for.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CalendarClock, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RENTAL_OFFICE_PHONE, TIME_OPTIONS, clock, money, rentalApi, wallLabel, type BookingView, type Quote, type RenterChangeRequest } from "@/lib/directRental";
import { extraChoices, tripForm, tripRequest, type TripForm, type TripOptions } from "@/pages/admin/direct-bookings/tripEdit";

const GOLD = "bg-[#D3BC8D] text-[#211B11] hover:bg-[#E3CCA0]";
const FIELD = "mt-1 border-[#DCD5C7] bg-white text-[#262626]";
const SELECT = "mt-1 h-10 rounded-md border border-[#DCD5C7] bg-white px-3 text-sm text-[#262626]";
const CARD = "rounded-2xl border border-[#E3DACA] bg-white p-5 sm:p-6";

type Post = (path: string, body?: unknown, method?: "POST" | "PUT") => Promise<unknown>;
interface ChangeOptions extends TripOptions { rules: { minimumDays: number; maxDays: number; advanceNoticeHours: number } }
interface Side { start: string; end: string; days: number; tripTotalCents: number }
/** What a change would do, as the server prices it for the renter. */
interface ChangePreview {
  before: Side; after: Side; differenceCents: number; available: boolean; reason: string | null; datesChanged: boolean;
  details: string[]; quote: Quote; discount: string | null; money: string; notes: string[];
}

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
/** An answer to a request stays on the page for two weeks. */
const recent = (iso: string | null) => !!iso && Date.now() - Date.parse(iso) < 14 * 86_400_000;

function When({ label, value, onChange, disabled }: { label: string; value: string; onChange: (wall: string) => void; disabled?: boolean }) {
  const day = value.slice(0, 10), time = value.slice(11, 16);
  // A booking can hold a time that is not on the half hour: keep it selectable.
  const times = TIME_OPTIONS.includes(time) ? TIME_OPTIONS : [...TIME_OPTIONS, time].sort();
  return (
    <fieldset disabled={disabled} className="min-w-0 disabled:opacity-60"><legend className="text-sm font-medium text-[#3A352B]">{label}</legend>
      <div className="flex gap-2">
        <Input type="date" aria-label={`${label} date`} value={day} onChange={e => onChange(`${e.target.value}T${time}`)} className={`${FIELD} min-w-0 flex-1`} />
        <select aria-label={`${label} time`} value={time} onChange={e => onChange(`${day}T${e.target.value}`)} className={`${SELECT} w-32`}>{times.map(t => <option key={t} value={t}>{clock(t)}</option>)}</select>
      </div>
    </fieldset>
  );
}

function Waiting({ request, post }: { request: RenterChangeRequest; post: Post }) {
  const withdraw = useMutation({ mutationFn: () => post("/change/withdraw") });
  return (
    <section data-change-pending className={CARD}>
      <h2 className="font-serif text-2xl">Your change is with our team</h2>
      <p className="mt-2 text-sm leading-7 text-[#4A4438]">You asked to change your trip to <strong>{wallLabel(request.start)}</strong> through <strong>{wallLabel(request.end)}</strong>
        {request.days ? ` (${days(request.days)})` : ""}{request.afterTotalCents != null ? `, for a new trip total of ${money(request.afterTotalCents)}` : ""}.
        We look at every request and email you the answer. Until then your booking stays exactly as it is.</p>
      {request.details.length > 0 && <ul className="mt-3 space-y-1 text-sm text-[#4A4438]">{request.details.map(line => <li key={line} className="flex gap-2"><Check className="mt-1 h-4 w-4 shrink-0 text-[#87632C]" />{line}</li>)}</ul>}
      {request.note && <p className="mt-3 rounded-lg bg-[#FAF8F2] p-3 text-sm text-[#4A4438]"><span className="font-medium">Your note:</span> {request.note}</p>}
      {withdraw.isError && <p role="alert" className="mt-3 text-sm text-[#A23B1E]">{(withdraw.error as Error).message}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="outline" className="min-h-11" disabled={withdraw.isPending} onClick={() => withdraw.mutate()}>{withdraw.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Withdraw this request</Button>
        <span className="text-xs text-[#686868]">In a hurry? Call <a className="underline" href={`tel:${RENTAL_OFFICE_PHONE}`}>{RENTAL_OFFICE_PHONE}</a>.</span>
      </div>
    </section>
  );
}

function Form({ booking, post, onClose }: { booking: BookingView; post: Post; onClose: () => void }) {
  const base = `/api/direct-rentals/bookings/${booking.token}`;
  const options = useQuery({ queryKey: [base, "change", booking.version], retry: false, staleTime: 0, queryFn: () => rentalApi<{ options: ChangeOptions }>(`${base}/change`) });
  const offered = options.data?.options, onlyReturn = booking.change?.onlyReturn === true;
  const [form, setForm] = useState<TripForm>(() => tripForm(booking));
  const [filled, setFilled] = useState(false), [note, setNote] = useState("");
  // The location and extras start as the booking has them, once they are known. Dates typed meanwhile are kept.
  useEffect(() => { if (offered && !filled) { setFilled(true); setForm(current => ({ ...tripForm(booking, offered), start: current.start, end: current.end })); } }, [offered, filled, booking]);
  const set = (patch: Partial<TripForm>) => setForm(current => ({ ...current, ...patch }));
  const { body, changed, problem } = tripRequest(booking, filled && !onlyReturn ? offered : undefined, form);
  const place = offered?.locations.find(location => location.id === form.locationId);
  const preview = useQuery({ queryKey: [base, "change-preview", booking.version, JSON.stringify(body)], enabled: changed && !problem, retry: false, staleTime: 0, gcTime: 0,
    queryFn: () => rentalApi<{ change: ChangePreview }>(`${base}/change/preview`, "POST", body) });
  const change = preview.data?.change;
  const send = useMutation({
    mutationFn: () => post("/change", { ...body, ...(note.trim() ? { note: note.trim() } : {}), expectedTotalCents: change!.after.tripTotalCents }),
    // The price moved since the preview: show the new numbers before asking again.
    onError: () => void preview.refetch(),
  });

  return (
    <section data-change-form className={CARD}>
      <h2 className="font-serif text-2xl">Change your trip</h2>
      <p className="mt-2 text-sm leading-7 text-[#4A4438]">{onlyReturn ? "Your trip has started, so you can ask for a new return date or time." : "Pick new dates, another pick-up location or different extras."} You see the new price before you send it.
        Sending it is a request: our team checks the car is free and emails you. Nothing changes, and nothing is charged, until we approve it.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <When label="Pick-up" value={form.start} onChange={start => set({ start })} disabled={onlyReturn} />
        <When label="Return" value={form.end} onChange={end => set({ end })} />
      </div>
      {offered && !onlyReturn && <p className="mt-2 text-xs text-[#686868]">Pick-up must be at least {offered.rules.advanceNoticeHours} hours from now. Trips are {offered.rules.minimumDays} to {offered.rules.maxDays} days.</p>}

      {!onlyReturn && (options.isLoading ? <p role="status" className="mt-4 flex items-center text-sm text-[#686868]"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading pick-up locations and extras…</p>
        : offered && (
          <div className="mt-4 space-y-4" data-change-options>
            {offered.locations.length > 0 && (
              <div className="min-w-0">
                <label htmlFor="change-location" className="block text-sm font-medium text-[#3A352B]">Pick-up and return location</label>
                <select id="change-location" className={`${SELECT} block w-full`} value={form.locationId ?? ""} onChange={e => set({ locationId: Number(e.target.value) })}>
                  {form.locationId == null && <option value="" disabled>{offered.current.locationName}</option>}
                  {offered.locations.map(location => <option key={location.id} value={location.id}>{location.name} ({location.feeCents ? money(location.feeCents) : "no fee"})</option>)}
                </select>
                {place?.custom && (
                  <div className="mt-3">
                    <label htmlFor="change-delivery-address" className="block text-sm font-medium text-[#3A352B]">Delivery address</label>
                    <Input id="change-delivery-address" className={FIELD} value={form.deliveryAddress} maxLength={250} placeholder="Street, city, state and ZIP" onChange={e => set({ deliveryAddress: e.target.value })} />
                    <p className="mt-1 text-xs text-[#686868]">We deliver up to {offered.customDeliveryMiles} miles from the car's home location.</p>
                  </div>
                )}
              </div>
            )}
            <fieldset className="min-w-0"><legend className="text-sm font-medium text-[#3A352B]">Extras</legend>
              <ul className="mt-1 grid gap-x-4 gap-y-1 sm:grid-cols-2">
                {extraChoices(offered).map(extra => {
                  const quantity = form.extras[extra.id] ?? 0;
                  return (
                    <li key={extra.id} className="flex min-h-11 items-center gap-2 text-sm">
                      <input id={`change-extra-${extra.id}`} type="checkbox" className="h-4 w-4 shrink-0" checked={quantity > 0} onChange={e => set({ extras: { ...form.extras, [extra.id]: e.target.checked ? 1 : 0 } })} />
                      <label htmlFor={`change-extra-${extra.id}`} className="min-w-0 flex-1">{extra.label} <span className="text-[#686868]">{money(extra.unitCents)}{extra.perDay ? " a day" : ""}</span></label>
                      {quantity > 0 && extra.max > 1 && (
                        <select aria-label={`${extra.label} quantity`} className={`${SELECT} mt-0 h-9 w-16 px-2`} value={quantity} onChange={e => set({ extras: { ...form.extras, [extra.id]: Number(e.target.value) } })}>
                          {Array.from({ length: extra.max }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
                        </select>
                      )}
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          </div>
        ))}

      <div className="mt-5" aria-live="polite">
        {problem ? <p role="alert" className="text-sm text-[#A23B1E]">{problem}</p>
          : !changed ? <p className="rounded-lg border border-dashed border-[#DCD5C7] p-3 text-sm text-[#686868]">{onlyReturn ? "Pick a new return date or time to see the new price." : "Change the dates, the pick-up location or the extras to see the new price."}</p>
          : preview.isLoading ? <p role="status" className="flex items-center text-sm text-[#686868]"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Pricing your change…</p>
          : preview.isError ? <p role="alert" className="rounded-lg border border-[#E7C4B5] bg-[#FBF1EC] p-3 text-sm text-[#8A3A1E]">{(preview.error as Error).message}</p>
          : change && (
            <div className="space-y-3" data-change-preview>
              {!change.available && <p role="alert" className="rounded-lg border border-[#E7C4B5] bg-[#FBF1EC] p-3 text-sm text-[#8A3A1E]">{change.reason}</p>}
              <dl className="grid gap-x-6 gap-y-2 rounded-lg border border-[#E3DACA] p-4 text-sm sm:grid-cols-2">
                <div><dt className="text-xs uppercase tracking-wide text-[#686868]">Now</dt>
                  <dd>{wallLabel(change.before.start)} to {wallLabel(change.before.end)}<br />{days(change.before.days)} · {money(change.before.tripTotalCents)}</dd></div>
                <div><dt className="text-xs uppercase tracking-wide text-[#686868]">After the change</dt>
                  <dd className="font-semibold">{wallLabel(change.after.start)} to {wallLabel(change.after.end)}<br />{days(change.after.days)} · {money(change.after.tripTotalCents)}</dd></div>
              </dl>
              {change.details.length > 0 && <ul className="space-y-1 text-sm text-[#4A4438]">{change.details.map(line => <li key={line} className="flex gap-2"><Check className="mt-1 h-4 w-4 shrink-0 text-[#87632C]" />{line}</li>)}</ul>}
              {change.discount && <p className="text-sm text-[#4A4438]">{change.discount}</p>}
              <p className="rounded-lg bg-[#F7F2E6] p-3 text-sm font-medium" data-change-money>
                {change.differenceCents ? `${change.differenceCents > 0 ? "+" : "−"}${money(Math.abs(change.differenceCents))} on the trip total. ` : ""}{change.money}</p>
              {change.notes.map(line => <p key={line} className="rounded-lg border border-[#E3DACA] bg-[#FAF8F2] p-3 text-sm text-[#4A4438]">{line}</p>)}
            </div>
          )}
      </div>

      <label htmlFor="change-note" className="mt-5 block text-sm font-medium text-[#3A352B]">Anything we should know? <span className="font-normal text-[#686868]">(optional)</span></label>
      <textarea id="change-note" className="mt-1 block min-h-20 w-full rounded-md border border-[#DCD5C7] bg-white p-2 text-sm" maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="For example: my flight home moved." />
      {send.isError && <p role="alert" className="mt-3 rounded-lg border border-[#E7C4B5] bg-[#FBF1EC] p-3 text-sm text-[#8A3A1E]">{(send.error as Error).message}</p>}
      <div className="mt-4 flex flex-wrap gap-3">
        <Button className={`min-h-11 ${GOLD}`} disabled={!changed || !!problem || !change?.available || preview.isFetching || send.isPending} onClick={() => send.mutate()}>{send.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send request</Button>
        <Button variant="ghost" className="min-h-11" onClick={onClose}>Keep my booking as it is</Button>
      </div>
    </section>
  );
}

/** The renter's way to change a booked trip: the request that is waiting, the answer to the last one, or the form to ask. */
export function ChangeBooking({ booking, post }: { booking: BookingView; post: Post }) {
  const [open, setOpen] = useState(false);
  const state = booking.change;
  // Once a request is sent the form is done with: withdrawing it later starts again from the invitation.
  const waiting = !!state?.pending;
  useEffect(() => { if (waiting) setOpen(false); }, [waiting]);
  if (!state) return null;
  if (state.pending) return <Waiting request={state.pending} post={post} />;
  const last = state.last && recent(state.last.decidedAt) ? state.last : null;
  const answer = last && (
    <p role="status" data-change-answer={last.status} className={`rounded-lg border p-3 text-sm leading-6 ${last.status === "approved" ? "border-[#BFD9C4] bg-[#F0F7F1] text-[#24552E]" : "border-[#E7C4B5] bg-[#FBF1EC] text-[#8A3A1E]"}`}>
      {last.status === "approved" ? `We made the change you asked for on ${dayOf(last.decidedAt!)}. Your trip above shows it.`
        : `We could not make the change you asked for on ${dayOf(last.createdAt)}.${last.staffNote ? ` ${last.staffNote}` : ""} Your booking stays as it was. To talk it through, call ${RENTAL_OFFICE_PHONE}.`}</p>
  );
  if (!state.canRequest) return answer || null;
  if (open) return <>{answer}<Form booking={booking} post={post} onClose={() => setOpen(false)} /></>;
  return (
    <>{answer}
      <section data-change-booking className={`${CARD} flex flex-wrap items-center justify-between gap-4`}>
        <div className="min-w-0"><h2 className="font-serif text-2xl">Need to change your trip?</h2>
          <p className="mt-1 text-sm leading-6 text-[#4A4438]">{state.onlyReturn ? "Ask for a later or earlier return." : "Ask for other dates, another pick-up location or different extras."} You see the new price first, and we email you once we have checked it.</p></div>
        <Button variant="outline" className="min-h-11" onClick={() => setOpen(true)}><CalendarClock className="mr-2 h-4 w-4" />Change my booking</Button>
      </section>
    </>
  );
}
