import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { TripForm } from "@/components/one-way-rentals/trip-form";
import { BRAND, OWR, owrKeys, tripTitle, type OwnerTrip, type Trip } from "@/lib/oneWayRentals/api";
import { money, shortDate } from "@/lib/oneWayRentals/pricing";
import { Failed, Loading, PageHead } from "../direct-bookings/model";
import { Empty, LINK, SELECT, Tone, useAct, useOverview } from "./model";

/** Trips > Listings: every one-way trip on offer, ours and suppliers'. Post, edit, close, reopen or delete. */
export function ListingsView() {
  const overview = useOverview();
  const act = useAct();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Trip | "new" | null>(null);
  const [deleting, setDeleting] = useState<OwnerTrip | null>(null);
  const [status, setStatus] = useState("");
  const refresh = () => { for (const queryKey of [owrKeys.admin, owrKeys.trips, owrKeys.ownerTrips]) void queryClient.invalidateQueries({ queryKey }); };
  const all = overview.data?.trips ?? [];
  const rows = all.filter(t => !status || t.status === status);
  return (
    <div className="space-y-4" data-owr-listings>
      <PageHead title="Listings" actions={<Button onClick={() => setEditing(editing ? null : "new")} data-owr-post-trip>{editing ? "Close editor" : "Post a trip"}</Button>}>
        Every one-way trip on offer, ours and suppliers'. A listing with a confirmed booking is locked: only a request's status can still change.
      </PageHead>
      {editing && (
        <TripForm look="portal" key={editing === "new" ? "new" : editing.id} ownerName={editing === "new" ? BRAND.name : editing.ownerName} {...(editing !== "new" ? { initial: editing } : {})}
          onCreated={setEditing} onDone={() => setEditing(null)} onChanged={refresh} />
      )}
      <select aria-label="Which listings" className={SELECT} value={status} onChange={e => setStatus(e.target.value)}>
        <option value="">All listings</option><option value="open">Open</option><option value="booked">Booked</option><option value="closed">Closed</option>
      </select>
      {overview.isLoading ? <Loading what="listings" /> : overview.isError ? <Failed error={overview.error} retry={() => void overview.refetch()} />
        : rows.length === 0 ? <Empty>{all.length ? "No listings match." : "No trip has been posted yet. Use \"Post a trip\" to add the first one."}</Empty> : (
          <ul className="space-y-2" data-owr-listing-list>
            {rows.map(t => (
              <li key={t.id} className="rounded-lg border bg-card p-4" data-owr-listing={t.id}>
                <div className="grid gap-x-6 gap-y-2 md:grid-cols-[1.4fr_1.2fr_1fr_auto] md:items-center">
                  <span className="min-w-0"><span className="block truncate font-medium">{t.originCity}, {t.originState} → {t.destCity}, {t.destState}</span>
                    <span className="block truncate text-xs text-muted-foreground">{tripTitle(t)} · {t.ownerName}</span></span>
                  <span className="text-sm"><span className="block">{shortDate(t.earliestPickup)} – {shortDate(t.latestDropoff)}</span>
                    <span className="block text-xs text-muted-foreground">{t.daysAllowed} days{t.extraDaysAvailable ? ` +${t.extraDaysAvailable}` : ""} · {t.milesAllowed.toLocaleString()} mi</span></span>
                  <span className="text-sm"><span className="block">{money(t.pricePerDay)}/day</span><span className="block text-xs text-muted-foreground">Deposit {money(t.deposit)}{t.isPromo ? " · Promo" : ""}</span></span>
                  <Tone status={t.status} />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" className="min-h-10" disabled={t.locked} onClick={() => setEditing(t)} data-owr-listing-edit={t.id}>Edit</Button>
                  {t.status !== "booked" && <Button size="sm" variant="outline" className="min-h-10" disabled={act.isPending} data-owr-listing-status={t.id}
                    onClick={() => act.mutate({ path: `/admin/trips/${t.id}/status`, body: { status: t.status === "closed" ? "open" : "closed" } })}>{t.status === "closed" ? "Reopen" : "Close"}</Button>}
                  <Button size="sm" variant="outline" className="min-h-10 text-destructive" disabled={t.locked} onClick={() => setDeleting(t)} data-owr-listing-delete={t.id}>Delete</Button>
                  {t.status === "open" && <a className={`${LINK} text-sm`} href={OWR.trip(t.id)} target="_blank" rel="noreferrer">View on the website</a>}
                  {t.locked && <span className="text-xs text-muted-foreground">A confirmed booking locks this listing.</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      <AlertDialog open={!!deleting} onOpenChange={open => { if (!open) setDeleting(null); }}>
        <AlertDialogContent data-owr-listing-delete-dialog>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this listing?</AlertDialogTitle>
            <AlertDialogDescription>{deleting && <>{deleting.originCity} → {deleting.destCity} · {tripTitle(deleting)}. </>}This permanently removes the listing and any unpaid requests for it.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep listing</AlertDialogCancel>
            <AlertDialogAction data-owr-listing-delete-confirm onClick={() => {
              if (deleting) { act.mutate({ path: `/owner/trips/${deleting.id}`, method: "DELETE", done: "Listing deleted" }); if (editing && editing !== "new" && editing.id === deleting.id) setEditing(null); }
              setDeleting(null);
            }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
