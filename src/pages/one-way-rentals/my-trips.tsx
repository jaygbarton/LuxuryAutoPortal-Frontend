/**
 * My trips: every request a driver has made, what it costs, whether it is
 * paid, and its pickup and drop-off photos. Paying happens on the invoice
 * page the server hands out; nothing is charged from here.
 */
import { useState } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { Loading, OneWayPage, PageHeader, RequireSignIn, StatusBadge, card, smallGold, smallOutline } from "@/components/one-way-rentals/layout";
import { TripPhotos } from "@/components/one-way-rentals/trip-photos";
import { OWR, owr, owrKeys, tripImage, tripTitle, usePaymentsConnected, type MyRequest } from "@/lib/oneWayRentals/api";
import { money, shortDate } from "@/lib/oneWayRentals/pricing";
import { cancellationRule } from "@/lib/oneWayRentals/policies";

const linkClass = "font-semibold text-[#795B26] underline underline-offset-4";
const notPaid = (request: MyRequest) => request.paymentStatus === "unpaid" || request.paymentStatus === "awaiting_payment";

export default function MyTripsPage() {
  return (
    <OneWayPage title="My trips | Golden Luxury Auto" description="Manage your one-way relocation trips." testId="owr-my-trips-page">
      <RequireSignIn>{() => <MyTrips />}</RequireSignIn>
    </OneWayPage>
  );
}

function MyTrips() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: paymentsConnected } = usePaymentsConnected();
  const [cancelId, setCancelId] = useState<number | null>(null);
  const [photoId, setPhotoId] = useState<number | null>(null);
  const { data = [], isLoading, isError, refetch } = useQuery({
    queryKey: owrKeys.myRequests,
    queryFn: async () => (await owr<{ requests: MyRequest[] }>("/requests/mine")).requests,
  });
  const cancelling = data.find(request => request.id === cancelId);

  const cancel = useMutation({
    mutationFn: (id: number) => owr(`/requests/${id}/cancel`, "POST"),
    onSuccess: () => { toast({ title: "Trip cancelled" }); setCancelId(null); },
    onError: (error: Error) => toast({ title: "Couldn't cancel. The trip may have changed; please refresh and try again.", description: error.message, variant: "destructive" }),
    // Cancelling a confirmed request puts the trip back on the list.
    onSettled: () => { for (const queryKey of [owrKeys.myRequests, owrKeys.trips]) void queryClient.invalidateQueries({ queryKey }); },
  });
  const payLink = useMutation({
    mutationFn: (id: number) => owr<{ paymentLink: string | null; paymentError: boolean }>(`/requests/${id}/payment-link`, "POST"),
    onSuccess: result => {
      void queryClient.invalidateQueries({ queryKey: owrKeys.myRequests });
      if (result.paymentLink?.startsWith("https://")) window.location.assign(result.paymentLink);
      else toast({ title: "The payment link could not be created.", description: "Please try again in a moment.", variant: "destructive" });
    },
    onError: (error: Error) => toast({ title: error.message, variant: "destructive" }),
  });

  return (
    <>
      <PageHeader eyebrow="Driver" title="My trips" />
      <div className="mx-auto max-w-4xl space-y-4 px-5 py-12 sm:px-8 sm:py-14" data-testid="owr-my-trips">
        {isLoading && <Loading />}
        {isError
          ? <p role="alert">Trips couldn't load. <button type="button" className={`min-h-11 ${linkClass}`} onClick={() => { void refetch(); }}>Retry</button></p>
          : !isLoading && data.length === 0 && <p className="text-[#625C50]" data-testid="owr-my-trips-empty">No trips yet. <Link href={OWR.trips} className={`inline-flex min-h-11 items-center ${linkClass}`}>Find a deal</Link></p>}
        {data.map(request => request.trip && (
          <article key={request.id} className={`${card} flex flex-wrap items-center gap-4 p-5`} data-testid={`owr-my-trip-${request.id}`}>
            <img src={tripImage(request.trip)} alt={tripTitle(request.trip)} className="h-16 w-24 rounded object-cover" />
            <div className="min-w-[180px] flex-1 basis-[180px]">
              <p className="font-semibold">{request.trip.originCity} → {request.trip.destCity}</p>
              <p className="text-sm text-[#625C50]">{tripTitle(request.trip)} · {shortDate(request.pickupDate)}–{shortDate(request.dropoffDate)} · {money(request.totalDue)}</p>
              <p className="mt-1 text-xs text-[#625C50]">Fee {money(request.relocationFee)} · Deposit {money(request.deposit)} · Total {money(request.totalDue)}</p>
              {notPaid(request) && request.status === "pending" && <p className="mt-1 text-xs text-[#625C50]">Awaiting payment — not sent to the owner yet</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={request.status} />
              <StatusBadge status={request.paymentStatus} />
            </div>
            {request.status === "pending" && request.paymentStatus === "awaiting_payment" && request.paymentLink?.startsWith("https://") && (
              <a href={request.paymentLink} className={smallGold} data-testid={`owr-pay-now-${request.id}`}>Pay now</a>
            )}
            {request.status === "pending" && request.paymentStatus === "unpaid" && paymentsConnected === true && (
              <button type="button" className={smallGold} disabled={payLink.isPending} onClick={() => payLink.mutate(request.id)} data-testid={`owr-get-payment-link-${request.id}`}>
                {payLink.isPending && payLink.variables === request.id ? "Getting link…" : "Get payment link"}
              </button>
            )}
            {["pending", "approved"].includes(request.status) && <button type="button" className={smallOutline} onClick={() => setCancelId(request.id)} data-testid={`owr-cancel-${request.id}`}>Cancel</button>}
            <button type="button" className={smallOutline} aria-expanded={photoId === request.id} onClick={() => setPhotoId(photoId === request.id ? null : request.id)} data-testid={`owr-photos-button-${request.id}`}>Trip photos</button>
            {photoId === request.id && <TripPhotos requestId={request.id} canEdit={request.status !== "declined" && request.status !== "cancelled"} initialPhotos={request.photos} />}
          </article>
        ))}
      </div>
      <AlertDialog open={!!cancelling} onOpenChange={open => { if (!open && !cancel.isPending) setCancelId(null); }}>
        <AlertDialogContent className="border-[#E3DACA] bg-white text-[#242019]" data-testid="owr-cancel-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif text-2xl font-light">Cancel this trip?</AlertDialogTitle>
            <AlertDialogDescription className="text-[#625C50]">
              {cancellationRule(cancelling?.status ?? "pending", cancelling?.trip?.isPromo)}
              {cancelling && notPaid(cancelling)
                ? " You haven't paid for this request, so there is nothing to refund."
                // The old sentence said payments were not connected; once they are, only the refund half still holds.
                : paymentsConnected === true ? " Refunds are handled by our team; contact us for refund help." : " Payment and refund processing is not connected yet; contact us for refund help."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancel.isPending} className={smallOutline}>Keep trip</AlertDialogCancel>
            <AlertDialogAction disabled={cancel.isPending} className={smallGold} data-testid="owr-cancel-confirm"
              onClick={event => { event.preventDefault(); if (cancelling) cancel.mutate(cancelling.id); }}>
              {cancel.isPending ? "Cancelling…" : "Cancel trip"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
