/**
 * Supplier dashboard: an approved owner posts and edits one-way trips, adds
 * their photos, opens and closes listings, and handles paid requests.
 * A listing with a confirmed booking is locked; the server enforces that.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { Loading, OneWayPage, PageHeader, RequireSignIn, StatusBadge, card, smallDanger, smallGold, smallOutline } from "@/components/one-way-rentals/layout";
import { TripForm } from "@/components/one-way-rentals/trip-form";
import { RequestList } from "@/components/one-way-rentals/request-list";
import { BRAND, owr, owrKeys, tripTitle, type Me, type OwnerTrip, type RequestWithDriver, type Trip } from "@/lib/oneWayRentals/api";

const linkClass = "font-semibold text-[#795B26] underline underline-offset-4";
export default function SupplierPage() {
  return (
    <OneWayPage title="Supplier dashboard | Golden Luxury Auto" description="Manage vehicle listings and paid relocation requests." testId="owr-supplier-page">
      <RequireSignIn need="owner">{me => <Supplier me={me} />}</RequireSignIn>
    </OneWayPage>
  );
}

/**
 * Posts a trip, or edits one. Photos live on a saved trip: on a new trip the
 * chosen photos are added right after it is posted and the form stays open on
 * it; on an existing trip they are added and removed straight away.
 */
function Supplier({ me }: { me: Me }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Trip | "new" | null>(null);
  const [deleting, setDeleting] = useState<OwnerTrip | null>(null);
  const trips = useQuery({ queryKey: owrKeys.ownerTrips, queryFn: async () => (await owr<{ trips: OwnerTrip[] }>("/owner/trips")).trips });
  const requests = useQuery({ queryKey: owrKeys.ownerRequests, retry: false, queryFn: async () => (await owr<{ requests: RequestWithDriver[] }>("/owner/requests")).requests });
  // The name a new listing will carry: the server takes it from the approved application (our own name for staff).
  const application = useQuery({
    queryKey: [...owrKeys.application, "owner-name"], enabled: !me.roles.admin, staleTime: 60_000,
    queryFn: async () => (await owr<{ application: { companyName: string; status: string } | null }>("/owner-applications/mine")).application,
  });
  const ownerName = !me.roles.admin && application.data?.status === "approved" && application.data.companyName ? application.data.companyName : BRAND.name;
  const refresh = () => { for (const queryKey of [owrKeys.ownerTrips, owrKeys.trips]) void queryClient.invalidateQueries({ queryKey }); };

  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: number; status: "open" | "closed" }) => owr(`/owner/trips/${id}/status`, "POST", { status }),
    onError: (error: Error) => toast({ title: error.message, variant: "destructive" }),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: number) => owr(`/owner/trips/${id}`, "DELETE"),
    onSuccess: (_result, id) => { toast({ title: "Deleted" }); setDeleting(null); if (editing && editing !== "new" && editing.id === id) setEditing(null); },
    onError: (error: Error) => toast({ title: error.message, variant: "destructive" }),
    onSettled: refresh,
  });

  return (
    <>
      <PageHeader eyebrow="Supplier" title="Your relocations" />
      <div className="mx-auto max-w-5xl space-y-10 px-5 py-12 sm:px-8 sm:py-14">
        <section aria-labelledby="owr-listings-heading">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="owr-listings-heading" className="font-serif text-2xl font-light">Listings</h2>
            <button type="button" className={smallGold} onClick={() => setEditing(editing ? null : "new")} data-testid="owr-post-trip">{editing ? "Close editor" : "Post a trip"}</button>
          </div>
          {editing && (
            <TripForm key={editing === "new" ? "new" : editing.id} ownerName={ownerName} {...(editing !== "new" ? { initial: editing } : {})}
              onCreated={setEditing} onDone={() => setEditing(null)} onChanged={refresh} />
          )}
          {trips.isLoading && <Loading />}
          {trips.isError && <p role="alert" className="mt-4">Listings couldn't load. <button type="button" className={`min-h-11 ${linkClass}`} onClick={() => { void trips.refetch(); }}>Retry</button></p>}
          <div className="mt-4 space-y-2" data-testid="owr-listings">
            {(trips.data ?? []).map(trip => (
              <div key={trip.id} className={`${card} flex flex-wrap items-center justify-between gap-3 p-4`} data-testid={`owr-listing-${trip.id}`}>
                <span className="min-w-0 flex-1 basis-[200px] break-words">{trip.originCity} → {trip.destCity} · {tripTitle(trip)}</span>
                <StatusBadge status={trip.status} />
                <button type="button" className={smallOutline} disabled={trip.locked} title={trip.locked ? "A confirmed booking locks this trip" : "Edit trip"}
                  aria-describedby={trip.locked ? `owr-listing-locked-${trip.id}` : undefined} onClick={() => setEditing(trip)} data-testid={`owr-listing-edit-${trip.id}`}>Edit trip</button>
                {trip.status !== "booked" && (
                  <button type="button" className={smallOutline} disabled={setStatus.isPending} data-testid={`owr-listing-status-${trip.id}`}
                    onClick={() => setStatus.mutate({ id: trip.id, status: trip.status === "closed" ? "open" : "closed" })}>{trip.status === "closed" ? "Reopen" : "Close"}</button>
                )}
                <button type="button" className={smallDanger} disabled={trip.locked} onClick={() => setDeleting(trip)} data-testid={`owr-listing-delete-${trip.id}`}>Delete</button>
                {trip.locked && <p id={`owr-listing-locked-${trip.id}`} className="w-full text-xs text-[#625C50]">A confirmed booking locks this trip</p>}
              </div>
            ))}
          </div>
        </section>
        <section aria-labelledby="owr-incoming-heading">
          <h2 id="owr-incoming-heading" className="mb-4 font-serif text-2xl font-light">Incoming paid requests</h2>
          {requests.isLoading ? <Loading /> : <RequestList scope="owner" requests={requests.data ?? []} isError={requests.isError} retry={() => { void requests.refetch(); }} testId="owr-incoming-requests" />}
        </section>
      </div>
      <AlertDialog open={!!deleting} onOpenChange={open => { if (!open && !remove.isPending) setDeleting(null); }}>
        <AlertDialogContent className="border-[#E3DACA] bg-white text-[#242019]" data-testid="owr-listing-delete-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif text-2xl font-light">Delete this trip?</AlertDialogTitle>
            <AlertDialogDescription className="text-[#625C50]">
              {deleting && <>{deleting.originCity} → {deleting.destCity} · {tripTitle(deleting)}. </>}This permanently removes the listing and any unpaid requests for it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending} className={smallOutline}>Keep trip</AlertDialogCancel>
            <AlertDialogAction disabled={remove.isPending} className={smallDanger} data-testid="owr-listing-delete-confirm"
              onClick={event => { event.preventDefault(); if (deleting) remove.mutate(deleting.id); }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
