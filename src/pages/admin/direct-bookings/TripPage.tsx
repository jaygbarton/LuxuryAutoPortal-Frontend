import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, CalendarClock, Copy, ExternalLink, FileText, Loader2, Mail, Pencil, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { buildApiUrl, getProxiedImageUrl } from "@/lib/queryClient";
import { PriceBreakdown } from "@/components/direct-rental/PriceBreakdown";
import { milesLine, money, rentalApi, wallLabel, type CheckStatus } from "@/lib/directRental";
import { BookingEmails, emailsKey, useBookingEmails } from "./BookingEmails";
import { ChangeRequestPanel, EditRenterDialog, EditTripDialog, TripChanges } from "./ChangeDates";
import { CarPhoto, CHECK, Fact, PAYMENT, providerLabel, StatusBadge, TestBadge, toCents, type Detail } from "./model";
import { ROOT, SELECT, turoKey, waited } from "./shared";

const CHECKS: CheckStatus[] = ["not_started", "pending", "verified", "needs_review", "failed"];
function Panel({ title, children, ...rest }: { title: string; children: React.ReactNode } & React.HTMLAttributes<HTMLElement>) {
  return <section className="rounded-lg border bg-card p-4" {...rest}><h4 className="mb-3 text-sm font-semibold">{title}</h4>{children}</section>;
}

/** One booking as a full page: the car and dates, the renter, pick-up and return, money, checks, agreement, messages and Turo. */
export function TripPage({ id, backLabel, onBack, onOpenTuroSync }: { id: number; backLabel: string; onBack: () => void; onOpenTuroSync?: () => void }) {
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
  const [changingDates, setChangingDates] = useState(false), [editingRenter, setEditingRenter] = useState(false);
  // Rejecting a check emails the renter, so staff say why first.
  const [rejecting, setRejecting] = useState<"license" | "insurance" | null>(null);
  const [reason, setReason] = useState("");
  const emails = useBookingEmails(id);
  const turoJobs = (emails.data?.turo ?? []).filter(job => job.status !== "cancelled");
  /** Turo trips, imported from Turo's emails, that hold this car at the same time as this booking or too close to it. */
  const turoConflicts = emails.data?.conflicts ?? [];
  useEffect(() => {
    if (!booking) return;
    setDraft(booking.agreement.fields); setNotes(booking.staffNotes ?? ""); setConfirming(null);
    setRefund(((Math.min(booking.quote.depositCents, booking.paidCents - booking.depositRefundedCents)) / 100).toFixed(2));
    // Reload the form only when the saved booking changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking?.id, booking?.version]);

  /** A change can send an email, file a Turo job and move money; every screen that shows those reloads. */
  const refresh = () => { for (const queryKey of [[ROOT, "list"], emailsKey(id), turoKey, [ROOT, "calendar"], [ROOT, "messages"], [ROOT, "transactions"], [ROOT, "earnings"]]) void client.invalidateQueries({ queryKey }); };
  const change = useMutation({
    mutationFn: (args: { path: string; method: "PATCH" | "PUT" | "POST"; body: Record<string, unknown>; done: string }) =>
      rentalApi<{ booking: Detail }>(`${ROOT}/${id}${args.path}`, args.method, { ...args.body, version: booking!.version }),
    onSuccess: (result, args) => { client.setQueryData(key, result); toast({ title: args.done }); setRejecting(null); setReason(""); refresh(); },
    // A confirmation is refused when a Turo trip is in the way: the page then shows which one, not only the pop-up message.
    onError: (error: Error) => { toast({ title: "Not saved", description: error.message, variant: "destructive" }); void detail.refetch(); void emails.refetch(); },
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
  const back = <button type="button" onClick={onBack} className="inline-flex min-h-10 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground" data-trip-back><ArrowLeft className="h-4 w-4" />{backLabel}</button>;

  if (detail.isLoading) return <div className="space-y-4">{back}<p className="flex items-center text-sm text-muted-foreground" role="status"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading trip…</p></div>;
  if (!booking) return <div className="space-y-4">{back}<div role="alert" className="rounded-lg border bg-card p-6"><h3 className="text-lg font-semibold">Booking not found</h3><p className="mt-1 text-sm text-muted-foreground">{(detail.error as Error)?.message}</p></div></div>;

  const name = `${booking.customer.firstName ?? ""} ${booking.customer.lastName ?? ""}`.trim();
  const refundable = booking.paidCents - booking.depositRefundedCents;
  const select = (which: "license" | "insurance", label: string, value: CheckStatus) => (
    <select aria-label={label} className={`${SELECT} mt-1 block w-full`} value={value} disabled={change.isPending} onChange={e => checkChange(which, e.target.value)}>
      {CHECKS.map(s => <option key={s} value={s} disabled={s === "not_started" || s === "pending"}>{CHECK[s]}</option>)}
    </select>
  );
  return (
    <div className="space-y-5" data-trip-page={booking.id}>
      {changingDates && <EditTripDialog booking={booking} onClose={() => setChangingDates(false)} onSaved={result => {
        setChangingDates(false); client.setQueryData(key, { booking: result.booking });
        toast({ title: result.change.car ? `Moved to the ${result.change.car.after}` : result.change.datesChanged === false ? "Trip updated" : "Dates changed", description: result.change.settlement.text }); refresh();
      }} />}
      {editingRenter && <EditRenterDialog booking={booking} onClose={() => setEditingRenter(false)} onSaved={result => {
        setEditingRenter(false); client.setQueryData(key, { booking: result.booking });
        toast({ title: "Renter details saved", description: result.signAgain ? "The renter has to sign the agreement again. Use Copy renter link to send them their booking page." : undefined }); refresh();
      }} />}
      {back}

      <header className="flex flex-wrap items-start gap-4 rounded-lg border bg-card p-4">
        <CarPhoto url={booking.car.photo} className="h-24 w-36 sm:h-28 sm:w-44" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><span data-trip-reference>{booking.reference}</span><StatusBadge status={booking.status} />{booking.isTest && <TestBadge />}</p>
          <h3 className="mt-1 text-xl font-semibold leading-tight">{[booking.car.name, booking.car.year].filter(Boolean).join(" ")}</h3>
          {booking.car.plate && <p className="mt-1"><span className="rounded border px-1.5 text-xs font-medium tracking-wide text-muted-foreground">{booking.car.plate}</span></p>}
          <dl className="mt-3 grid gap-x-8 gap-y-2 sm:grid-cols-2">
            <div><dt className="text-xs text-muted-foreground">Trip start</dt><dd className="text-sm font-medium">{wallLabel(booking.start)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Trip end</dt><dd className="text-sm font-medium">{wallLabel(booking.end)}</dd></div>
          </dl>
        </div>
      </header>
      {booking.isTest && <p className="rounded-md border border-fuchsia-500/50 bg-fuchsia-500/10 p-3 text-sm" data-trip-test-note>This is a test booking, not a real rental. It is left out of income, earnings and the usual lists. It still holds the car's dates until it is cancelled.</p>}
      {turoConflicts.map(conflict => {
        const double = conflict.kind === "overlap";
        return (
          <div key={conflict.reservationId} role={conflict.handledAt ? undefined : "alert"} data-trip-turo-conflict={conflict.reservationId}
            className={`flex gap-2 rounded-md border p-3 text-sm ${conflict.handledAt ? "border-border bg-muted/40" : double ? "border-red-400/70 bg-red-500/10" : "border-amber-500/50 bg-amber-500/10"}`}>
            <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${conflict.handledAt ? "text-muted-foreground" : double ? "text-red-500" : "text-amber-500"}`} aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-medium">{double ? "Double booking with a Turo trip" : "Too close to a Turo trip"}{conflict.handledAt ? ` · handled by ${conflict.handledBy || "staff"}` : ""}</p>
              <p className="mt-1">Turo trip {conflict.reservationId}{conflict.guest ? ` (${conflict.guest})` : ""} has this car from {wallLabel(conflict.tripStart)} to {wallLabel(conflict.tripEnd)}
                {double ? ", the same time as this booking." : ", with too little time between it and this booking."} Neither booking was cancelled.
                {conflict.handledAt ? (conflict.note ? ` Note: ${conflict.note}` : "") : " Move one of them, then mark it handled under Turo sync."}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {onOpenTuroSync && <Button size="sm" variant="outline" className="min-h-10" onClick={onOpenTuroSync}>Open Turo sync</Button>}
                <Button size="sm" variant="outline" className="min-h-10" asChild><a href={`https://turo.com/reservation/${encodeURIComponent(conflict.reservationId)}/details`} target="_blank" rel="noreferrer">Open Turo trip<ExternalLink className="ml-2 h-3.5 w-3.5" /></a></Button>
              </div>
            </div>
          </div>
        );
      })}
      {booking.staffNotes && booking.status !== "cancelled" && <p className="flex gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" /><span className="whitespace-pre-line">{booking.staffNotes}</span></p>}

      {booking.changeRequest && <ChangeRequestPanel booking={booking} request={booking.changeRequest} onDone={(result, outcome) => {
        client.setQueryData(key, { booking: result.booking });
        toast({ title: outcome === "approved" ? "Change approved" : "Change declined", description: outcome === "approved" ? result.change?.settlement.text : "The booking stays as it was. The renter was emailed." }); refresh();
      }} />}
      <div className="flex flex-wrap gap-2" data-trip-actions>
        {booking.status === "requested" && <Button onClick={() => patch({ status: "confirmed" }, "Booking confirmed")} disabled={change.isPending}>Confirm booking</Button>}
        {booking.status === "confirmed" && <Button onClick={() => patch({ status: "active" }, "Marked as picked up")} disabled={change.isPending}>Mark picked up</Button>}
        {booking.status === "active" && <Button onClick={() => patch({ status: "completed" }, "Marked as returned")} disabled={change.isPending}>Mark returned</Button>}
        {booking.canChangeDates && <Button variant="outline" onClick={() => setChangingDates(true)}><CalendarClock className="mr-2 h-4 w-4" />Edit trip</Button>}
        {["pending", "requested", "confirmed"].includes(booking.status) && (confirming === "cancel"
          ? <><Button variant="destructive" onClick={() => patch({ status: "cancelled" }, "Booking cancelled")} disabled={change.isPending}>Yes, cancel this booking</Button><Button variant="ghost" onClick={() => setConfirming(null)}>Keep it</Button></>
          : <Button variant="outline" onClick={() => setConfirming("cancel")}>Cancel booking</Button>)}
        <Button variant="outline" asChild><a href={buildApiUrl(`${ROOT}/${id}/agreement.pdf`)} target="_blank" rel="noreferrer"><FileText className="mr-2 h-4 w-4" />Agreement PDF</a></Button>
        <Button variant="outline" onClick={copyLink}><Copy className="mr-2 h-4 w-4" />Copy renter link</Button>
        <Button variant="ghost" disabled={change.isPending} onClick={() => patch({ isTest: !booking.isTest }, booking.isTest ? "No longer marked as a test" : "Marked as a test")}>{booking.isTest ? "Not a test" : "Mark as test"}</Button>
      </div>
      {confirming === "cancel" && booking.paidCents > 0 && <p className="text-sm text-amber-600">Cancelling does not refund the renter. Refund them below first if they are owed money.</p>}
      {confirming === "cancel" && <p className="text-sm text-muted-foreground">The renter is emailed that the booking was cancelled{turoJobs.some(job => job.action === "block" && job.status === "done") ? ", and a job is added to reopen the dates on Turo" : ""}.</p>}
      <TripChanges changes={booking.tripChanges ?? []} balance={booking.balance} busy={change.isPending} act={(path, body, done) => change.mutate({ path, method: "POST", body, done })} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
        <div className="space-y-5">
          <Panel title="Renter" data-trip-renter>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-base font-medium">{name || "No name yet"}</p>
              <Button size="sm" variant="outline" className="min-h-10" onClick={() => setEditingRenter(true)}><Pencil className="mr-2 h-4 w-4" />Edit renter details</Button>
            </div>
            <p className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {booking.customer.phone && <a className="inline-flex items-center gap-1.5 underline" href={`tel:${booking.customer.phone}`}><Phone className="h-3.5 w-3.5" aria-hidden="true" />{booking.customer.phone}</a>}
              {booking.customer.email && <a className="inline-flex items-center gap-1.5 break-all underline" href={`mailto:${booking.customer.email}`}><Mail className="h-3.5 w-3.5" aria-hidden="true" />{booking.customer.email}</a>}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-3">
              <Fact label="Date of birth">{booking.customer.dateOfBirth}</Fact>
              <Fact label="Address">{[booking.customer.address, booking.customer.city, booking.customer.state, booking.customer.zip].filter(Boolean).join(", ")}</Fact>
            </dl>
          </Panel>

          <Panel title="Pick-up and return" data-trip-places>
            <dl className="grid gap-3 sm:grid-cols-2">
              <Fact label="Pick-up">{wallLabel(booking.start)}<span className="block text-muted-foreground">{booking.locationName}</span></Fact>
              <Fact label="Return">{wallLabel(booking.end)}<span className="block text-muted-foreground">{booking.locationName}</span></Fact>
            </dl>
            {booking.customDelivery && (booking.customDelivery.miles != null
              ? <p data-delivery-miles className="mt-3 text-sm text-muted-foreground">Custom delivery: {booking.customDelivery.miles.toFixed(1)} miles from the car's home location in a straight line (the limit is {booking.customDelivery.limitMiles}).</p>
              : <p data-delivery-miles role="status" className="mt-3 flex gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <span>Custom delivery: the distance could not be measured when this was booked. Check that the address is within {booking.customDelivery.limitMiles} miles before confirming the delivery with the renter.</span></p>)}
            <p className="mt-3 text-sm text-muted-foreground">{milesLine(booking.quote)}. Fuel returned low: cost plus $10. Cleaning violation: usually $150, up to $250 by severity. Smoking violation: $500.</p>
          </Panel>

          <Panel title="License and insurance checks" data-trip-checks>
            <dl className="grid grid-cols-2 gap-3">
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
                // Bought by the renter on GLA's Bonzah page: check it is in the renter's name and covers the trip dates.
                <>{bonzahProof.policyNumber ? `Policy ${bonzahProof.policyNumber}` : "Bought on our Bonzah page"}
                  <a className="mt-1 flex items-center underline" href={getProxiedImageUrl(bonzahProof.proofUrl)} target="_blank" rel="noreferrer" data-testid="link-bonzah-proof">
                    View Bonzah proof<ExternalLink className="ml-1 h-3.5 w-3.5" aria-hidden="true" /></a>
                  <span className="mt-1 block text-xs font-normal text-muted-foreground" data-bonzah-check>Check it is in the renter's name and covers the trip dates. The order is also in the Bonzah partner portal.</span></>
              ) : booking.insuranceProvider === "bonzah" && booking.protectionLabel ? booking.protectionLabel : "Not sent yet"}</Fact>
            </dl>
            {(booking.customer.licenseEvidence?.reason || booking.customer.insuranceEvidence?.reasons?.length > 0) && <p className="mt-3 text-xs text-muted-foreground">{[booking.customer.licenseEvidence?.reason, ...(booking.customer.insuranceEvidence?.reasons ?? [])].filter(Boolean).join(" ")}</p>}
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <label className="text-sm font-medium">Driver's license check{booking.licenseProvider ? ` (${providerLabel(booking.licenseProvider)})` : ""}{select("license", "Driver's license check", booking.licenseStatus)}</label>
              <label className="text-sm font-medium">Insurance check{booking.insuranceProvider ? ` (${providerLabel(booking.insuranceProvider)})` : ""}{select("insurance", "Insurance check", booking.insuranceStatus)}</label>
              <p className="text-xs text-muted-foreground md:col-span-2">The renter is emailed when insurance is set to Verified or Rejected, and when the license is set to Rejected.</p>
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
            </div>
          </Panel>

          <section className="rounded-lg border bg-card" data-trip-agreement>
            <details>
              <summary className="cursor-pointer p-4 text-sm font-semibold">Agreement{dirty ? " •" : ""}
                <span className="ml-2 font-normal text-muted-foreground">{booking.agreement.signed ? `Signed by ${booking.agreement.signedName}` : booking.agreement.signedRevision != null ? "Changed after signing: must be signed again" : "Not signed yet"}</span></summary>
              <div className="space-y-5 border-t p-4">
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
                  const out = num(draft.milesOut), mileageBack = num(draft.milesIn), included = num(draft.milesIncluded), rate = num(draft.additionalMileRate);
                  if (!out || !mileageBack || mileageBack <= out) return null;
                  if (/unlimited/i.test(draft.milesIncluded ?? "")) return <p data-miles-helper className="rounded-md border p-3 text-sm">Driven {(mileageBack - out).toLocaleString()} miles. Unlimited Miles was purchased, so there is no additional distance charge.</p>;
                  if (!included || !rate) return null;
                  const over = Math.max(0, Math.round(mileageBack - out - included)), charge = (over * rate).toFixed(2);
                  return <p data-miles-helper className="rounded-md border p-3 text-sm">Driven {(mileageBack - out).toLocaleString()} miles with {included.toLocaleString()} included.{" "}
                    {over > 0 ? <>{over.toLocaleString()} extra miles at ${rate.toFixed(2)} is <strong>${charge}</strong>. <button type="button" className="text-primary underline" onClick={() => setDraft(d => ({ ...d, excessMiles: charge }))}>Fill in Excess miles</button></> : "No additional distance charge."}</p>;
                })()}
                <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-wrap gap-2 rounded-b-lg border-t bg-card px-4 py-3">
                  <Button disabled={!dirty || change.isPending} onClick={() => change.mutate({ path: "/agreement", method: "PUT", body: { fields: draft }, done: "Agreement saved" })}>{change.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save agreement</Button>
                  <Button variant="ghost" disabled={!dirty} onClick={() => setDraft(booking.agreement.fields)}>Discard changes</Button>
                  <Button variant="outline" asChild><a href={buildApiUrl(`${ROOT}/${id}/agreement.pdf`)} target="_blank" rel="noreferrer"><FileText className="mr-2 h-4 w-4" />View PDF</a></Button>
                </div>
              </div>
            </details>
          </section>

          <Panel title={`Messages${emails.data?.emails.length ? ` (${emails.data.emails.length})` : ""}`} data-trip-messages>
            <BookingEmails id={id} renterEmail={booking.customer.email ?? ""} />
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Price and payments" data-trip-money>
            <div className="rounded-lg bg-white p-4 text-[#262626]"><PriceBreakdown quote={booking.quote} paidCents={booking.paidCents || undefined} /></div>
            <dl className="mt-3 grid grid-cols-2 gap-3">
              <Fact label="Payment"><span className="first-letter:uppercase inline-block">{PAYMENT[booking.paymentStatus] ?? booking.paymentStatus}</span>{booking.paidAt ? `, ${new Date(booking.paidAt).toLocaleDateString()}` : ""}</Fact>
              <Fact label="Paid so far">{money(booking.paidCents)}</Fact>
              {booking.depositRefundedCents > 0 && <Fact label="Refunded so far">{money(booking.depositRefundedCents)}</Fact>}
            </dl>
            <div className="mt-4 border-t pt-3"><h5 className="mb-1 text-sm font-semibold">Payment taken outside the website</h5>
              <p className="mb-2 text-xs text-muted-foreground">Enter the total received by phone, card reader or cash.</p>
              <div className="flex gap-2"><Input aria-label="Amount received" inputMode="decimal" placeholder={(booking.quote.dueNowCents / 100).toFixed(2)} value={received} onChange={e => setReceived(e.target.value)} />
                <Button variant="outline" disabled={change.isPending || toCents(received) == null || !received.trim()} onClick={() => { patch({ recordPaymentCents: toCents(received) }, "Payment recorded"); setReceived(""); }}>Record</Button></div>
            </div>
            {booking.canRefundOnline && refundable > 0 && (
              <div className="mt-4 border-t pt-3"><h5 className="mb-1 text-sm font-semibold">Refund to the renter's card</h5>
                <p className="mb-2 text-xs text-muted-foreground">Up to {money(refundable)} can be returned. Use this to return the deposit after the trip.</p>
                <div className="flex flex-wrap gap-2"><Input aria-label="Refund amount" className="w-32" inputMode="decimal" value={refund} onChange={e => { setRefund(e.target.value); setConfirming(null); }} />
                  {confirming === "refund"
                    ? <><Button variant="destructive" disabled={change.isPending} onClick={() => change.mutate({ path: "/refund", method: "POST", body: { amountCents: toCents(refund) }, done: "Refund sent" })}>Send {money(toCents(refund) ?? 0)} back</Button><Button variant="ghost" onClick={() => setConfirming(null)}>Not now</Button></>
                    : <Button variant="outline" disabled={!toCents(refund)} onClick={() => setConfirming("refund")}>Refund</Button>}</div>
              </div>
            )}
          </Panel>

          <Panel title="Turo calendar" data-booking-turo>
            {turoJobs.length === 0 ? <p className="text-sm text-muted-foreground">{emails.isLoading ? "Loading…" : "No Turo calendar job for this booking."}</p> : (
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
            )}
          </Panel>

          <Panel title="Staff notes">
            <Textarea aria-label="Staff notes" value={notes} onChange={e => setNotes(e.target.value)} className="min-h-24" />
            <Button className="mt-2" variant="outline" disabled={change.isPending || notes === (booking.staffNotes ?? "")} onClick={() => patch({ staffNotes: notes }, "Notes saved")}>Save notes</Button>
          </Panel>
        </div>
      </div>
    </div>
  );
}
