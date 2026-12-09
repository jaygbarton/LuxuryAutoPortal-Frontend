/**
 * Request a trip: the driver picks a pickup date (and extra days where the
 * listing offers them), reads the booking rules and agrees to them. The price
 * shown is the listing's own sum; the server works it out again and only its
 * numbers are saved.
 */
import { useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useParams } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Loading, OneWayPage, PageHeader, RequireSignIn, TripLoadState, fieldClass, goldButton } from "@/components/one-way-rentals/layout";
import { OWR, OwrError, owr, owrKeys, tripTitle, usePaymentsConnected, type Trip, type TripRequest } from "@/lib/oneWayRentals/api";
import { addDays, latestPickup, money, quote, todayInDenver, validBookingDates } from "@/lib/oneWayRentals/pricing";
import { minimumDriverAge, RELOCATION_POLICY, TRIP_CARE } from "@/lib/oneWayRentals/policies";

type Saved = { request: TripRequest; paymentLink: string | null; paymentError: boolean; paymentsConnected: boolean };
const linkClass = "text-[#795B26] underline underline-offset-4";

export default function BookPage() {
  return (
    <OneWayPage title="Request trip | Golden Luxury Auto" description="Request a one-way vehicle relocation trip." testId="owr-book-page">
      <RequireSignIn>{() => <Book />}</RequireSignIn>
    </OneWayPage>
  );
}

function Book() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: paymentsConnected } = usePaymentsConnected();
  const { data: trip, isLoading, isError, error, refetch } = useQuery({
    queryKey: [...owrKeys.trip(id), "request"], retry: false,
    queryFn: async () => (await owr<{ trip: Trip }>(`/trips/${id}`)).trip,
  });
  const [pickup, setPickup] = useState("");
  const [extra, setExtra] = useState(0);
  const [agree, setAgree] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ message: string; field?: string } | null>(null);
  const pickupRef = useRef<HTMLInputElement>(null);

  if (isLoading) return <Loading label="Loading trip…" />;
  // A trip that was never there, or isn't offered any more, is "no longer available"; anything else is a failed load.
  const gone = error instanceof OwrError && (error.status === 404 || error.status === 400);
  if (isError || !trip || trip.status !== "open") return <TripLoadState error={isError && !gone} retry={() => { void refetch(); }} />;

  const q = quote(trip, extra);
  const today = todayInDenver();
  const min = trip.earliestPickup > today ? trip.earliestPickup : today;
  const max = latestPickup(trip.latestDropoff, trip.daysAllowed);
  if (max < min) return <TripLoadState error={false} retry={() => { void refetch(); }} />;
  const dateValid = validBookingDates(trip, pickup, extra) && pickup >= min;
  const dateWrong = failure?.field === "pickupDate" || (pickup !== "" && !dateValid);

  const fail = (message: string, field?: string) => {
    setFailure({ message, field });
    if (field === "pickupDate") pickupRef.current?.focus();
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    if (!agree || !pickup) { fail("Please sign in, choose your pickup date and agree to the booking rules."); return; }
    if (!dateValid) { fail("Choose dates within this trip's allowed window.", "pickupDate"); return; }
    setBusy(true);
    let leaving = false;
    try {
      const saved = await owr<Saved>("/requests", "POST", { tripId: trip.id, pickupDate: pickup, extraDays: q.extraDays, agreedTerms: true, driverNote: note.trim() });
      for (const queryKey of [owrKeys.myRequests, owrKeys.me, owrKeys.notifications, owrKeys.trip(trip.id)]) void queryClient.invalidateQueries({ queryKey });
      if (saved.paymentLink?.startsWith("https://")) {
        // Payments are connected: straight on to the invoice. The request is already saved under My trips.
        leaving = true;
        window.location.assign(saved.paymentLink);
        return;
      }
      if (saved.paymentError) toast({ title: "Your request was saved, but the payment link could not be created.", description: "Open My trips to get a payment link.", variant: "destructive" });
      else toast({ title: "Request saved. It will go to the owner once paid." });
      navigate(OWR.myTrips);
    } catch (caught) {
      fail(caught instanceof Error ? caught.message : "Something went wrong. Please try again.", caught instanceof OwrError ? caught.field : undefined);
    } finally {
      if (!leaving) setBusy(false);
    }
  };

  return (
    <>
      <PageHeader eyebrow="Request trip" title={`${trip.originCity} → ${trip.destCity}`}>{tripTitle(trip)}</PageHeader>
      <form className="mx-auto max-w-xl space-y-5 px-5 py-10 sm:px-8 sm:py-14" onSubmit={submit} data-testid="owr-book-form">
        <div className="space-y-1.5">
          <label htmlFor="owr-pickup-date" className="block text-sm font-semibold">Pickup date</label>
          <Input ref={pickupRef} id="owr-pickup-date" type="date" required min={min} max={max} value={pickup} aria-invalid={dateWrong || undefined}
            aria-describedby={pickup !== "" && !dateValid ? "owr-pickup-date-error" : failure?.field === "pickupDate" ? "owr-book-error" : undefined}
            onChange={event => { setPickup(event.target.value); setFailure(null); }}
            className={cn(fieldClass, dateWrong && "border-red-500 focus-visible:ring-red-400")} data-testid="owr-pickup-date" />
          {pickup !== "" && !dateValid && <p id="owr-pickup-date-error" role="alert" className="text-sm text-red-700">Choose dates within this trip's allowed window.</p>}
        </div>
        {trip.extraDaysAvailable > 0 && (
          <div className="space-y-1.5">
            <label htmlFor="owr-extra-days" className="block text-sm font-semibold">Extra days (up to {trip.extraDaysAvailable}, {money(trip.extraDayPrice)}/day)</label>
            <Input id="owr-extra-days" type="number" inputMode="numeric" min={0} max={trip.extraDaysAvailable} step={1} value={extra} className={fieldClass}
              onChange={event => setExtra(Math.max(0, Math.min(trip.extraDaysAvailable, Math.floor(Number(event.target.value) || 0))))} data-testid="owr-extra-days" />
          </div>
        )}
        <div className="rounded-2xl border border-[#E3DACA] bg-white p-4 text-sm" aria-live="polite" data-testid="owr-quote">
          <div className="flex justify-between gap-4"><span>{trip.daysAllowed} days × {money(trip.pricePerDay)}{q.extraDays ? ` + ${q.extraDays} extra` : ""}</span><b data-testid="owr-quote-fee">{money(q.relocationFee)}</b></div>
          <div className="flex justify-between gap-4"><span>Holding deposit</span><b data-testid="owr-quote-deposit">{money(q.deposit)}</b></div>
          <div className="mt-2 flex justify-between gap-4 border-t border-[#E3DACA] pt-2 text-base"><span>Total due</span><b data-testid="owr-quote-total">{money(q.totalDue)}</b></div>
          {pickup && <p className="mt-2 text-[#625C50]">Drop-off by {addDays(pickup, q.totalDays)}</p>}
          {extra > 0 && <p className="mt-2 text-[#625C50]">Your {extra} extra days extend the listing's return deadline to {addDays(trip.latestDropoff, extra)}.</p>}
        </div>
        <section className="rounded-2xl border border-[#E8DDC8] bg-[#F8F3E8] p-4 text-sm leading-6 sm:p-5" aria-labelledby="booking-rules" data-testid="owr-booking-rules">
          <h2 id="booking-rules" className="font-serif text-xl">Booking rules at a glance</h2>
          <ul className="mt-3 space-y-3">
            <li><b>Deposit:</b> {money(q.deposit)} is charged with your trip fee and any extra days. It is returned within {RELOCATION_POLICY.depositRefundDays} days after completion and the owner's confirmation of a clean, undamaged, on-time drop-off, less any eligible costs. A separate owner bond or additional debit-card deposit may apply.</li>
            <li><b>Cancellations:</b> Cancel before owner confirmation for a full refund. After confirmation, the fee, deposit and extra days are non-refundable. If you might need to cancel, don't book. Special/promo listings are non-refundable. If the owner cancels, we refund everything paid to us, not travel costs; consider travel insurance.</li>
            <li><b>Fuel:</b> {Number(trip.fuelReimbursement) > 0 ? `The owner reimburses up to ${money(trip.fuelReimbursement)} against valid receipts after drop-off.` : "This listing does not include a fuel or expense allowance."} You pay anything above an allowance, plus tolls.</li>
            <li><b>Insurance:</b> Before pickup, arrange rental car coverage through <a className={linkClass} href="https://bonzah.com" target="_blank" rel="noreferrer">Bonzah</a> or provide coverage the owner accepts. You pay any deductible/excess, misuse damage and traffic or parking tickets.</li>
          </ul>
          <p className="mt-3 text-[#625C50]">Extra days booked before pickup use the listing's special rate; later changes may use the owner's regular rental rate. Confirm any listing mismatch with the owner before pickup.</p>
          <ul className="mt-3 space-y-3">{TRIP_CARE.map(rule => <li key={rule.title}><b>{rule.title}:</b> {rule.text}</li>)}</ul>
          {trip.ownerTerms && <p className="mt-3 whitespace-pre-wrap break-words"><b>Listing owner's terms:</b> {trip.ownerTerms}</p>}
          {trip.isPromo && <p className="mt-3 font-semibold">Special / promo: all payments are non-refundable.</p>}
          <Link href={OWR.contact} className={`mt-3 inline-flex min-h-11 items-center ${linkClass}`}>Contact our team</Link>
        </section>
        <div className="space-y-1.5">
          <label htmlFor="owr-driver-note" className="block text-sm font-semibold">Note for the owner (optional)</label>
          <Textarea id="owr-driver-note" value={note} maxLength={1000} rows={3} onChange={event => setNote(event.target.value)}
            className="border-[#D9CEB8] bg-white text-[#171717]" data-testid="owr-driver-note" />
        </div>
        <div className="flex items-start gap-3 text-sm leading-6">
          <Checkbox id="booking-agreement" name="agreed_terms" required checked={agree} onCheckedChange={value => setAgree(value === true)}
            className="mt-0.5 h-5 w-5 border-[#96712D] bg-white data-[state=checked]:bg-[#D3BC8D] data-[state=checked]:text-[#201B12]" data-testid="owr-agree" />
          <label htmlFor="booking-agreement">I'm {minimumDriverAge(trip.vehicleType, trip.minAge)}+, have a valid full license and clean driving record, and my booking name matches my license. I agree to the <Link href={OWR.terms} className={linkClass}>Golden Luxury Auto terms</Link>, the listing owner's relocation terms and the booking rules above—not the owner's normal rental terms. I'll stay within the allowed days and miles. I understand that cancellation after confirmation makes all payments non-refundable.</label>
        </div>
        <p className="text-sm">You'll pay securely after you request — your request goes to the owner once paid.</p>
        {paymentsConnected === false && (
          <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="note" data-testid="owr-payments-not-connected">
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /> Payments are not yet connected. You can save your request, but it stays awaiting payment and cannot go to the owner yet. You won't be charged now.
          </div>
        )}
        {failure && <p id="owr-book-error" role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-testid="owr-book-error">{failure.message}</p>}
        <button type="submit" className={cn(goldButton, "w-full")} disabled={!agree || !dateValid || busy} data-testid="owr-book-submit">{busy ? "Saving…" : "Request this trip"}</button>
      </form>
    </>
  );
}
