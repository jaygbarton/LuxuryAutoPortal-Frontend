import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fileUrl, licenseUrl, owr, tripTitle, type RequestStatus, type RequestWithDriver, type TripPhoto } from "@/lib/oneWayRentals/api";
import { money, shortDate } from "@/lib/oneWayRentals/pricing";
import { Failed, Loading, PageHead } from "../direct-bookings/model";
import { when } from "../direct-bookings/shared";
import { Empty, Fact, LINK, SELECT, Tone, useAct, useOverview } from "./model";

const FILTERS = [
  { key: "", label: "All requests", match: () => true },
  { key: "to-approve", label: "Paid, waiting for approval", match: (r: RequestWithDriver) => r.status === "pending" && r.paymentStatus === "paid" },
  { key: "awaiting", label: "Awaiting payment", match: (r: RequestWithDriver) => r.status === "pending" && r.paymentStatus !== "paid" },
  { key: "confirmed", label: "Confirmed and on the road", match: (r: RequestWithDriver) => r.status === "approved" || r.status === "in_progress" },
  { key: "finished", label: "Finished, declined or cancelled", match: (r: RequestWithDriver) => ["completed", "declined", "cancelled"].includes(r.status) },
] as const;
/** Paid requests a member of staff still has to approve or decline. */
export const toApprove = (requests: RequestWithDriver[]) => requests.filter(FILTERS[1].match).length;

/** Pickup and drop-off photos the driver uploaded. Staff only look. */
function Photos({ requestId }: { requestId: number }) {
  const photos = useQuery({ queryKey: ["one-way-rentals", "photos", requestId], retry: false, queryFn: async () => (await owr<{ photos: TripPhoto[] }>(`/requests/${requestId}/photos`)).photos });
  if (photos.isLoading) return <Loading what="photos" />;
  if (photos.isError) return <Failed error={photos.error} retry={() => void photos.refetch()} />;
  return (
    <div className="grid gap-4 sm:grid-cols-2" data-owr-photos={requestId}>
      {([["pickup", "Pickup photos"], ["dropoff", "Drop-off photos"]] as const).map(([phase, label]) => {
        const shown = (photos.data ?? []).filter(photo => photo.phase === phase);
        return (
          <div key={phase}>
            <p className="text-xs text-muted-foreground">{label}</p>
            {shown.length === 0 ? <p className="text-sm">None yet</p> : (
              <ul className="mt-1 flex flex-wrap gap-2">
                {shown.map(photo => <li key={photo.id}><a href={fileUrl(photo.url)} target="_blank" rel="noreferrer" aria-label={`View ${phase} photo`}>
                  <img src={fileUrl(photo.url)} alt={`${phase} vehicle photo`} loading="lazy" className="h-20 w-24 rounded border object-cover" /></a></li>)}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Trips > Requests: every request a driver has made, with the driver, the money and the photos, and the buttons to move it along. */
export function RequestsView() {
  const overview = useOverview();
  const act = useAct();
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const text = search.trim().toLowerCase();
  const all = overview.data?.requests ?? [];
  const match = FILTERS.find(f => f.key === filter)?.match ?? FILTERS[0].match;
  const rows = all.filter(r => match(r) && (!text || `${r.driver?.fullName ?? ""} ${r.driver?.email ?? ""} ${r.trip?.originCity ?? ""} ${r.trip?.destCity ?? ""} ${r.trip ? tripTitle(r.trip) : ""}`.toLowerCase().includes(text)));
  const busyPath = act.isPending ? act.variables?.path : null;
  const move = (r: RequestWithDriver, status: RequestStatus, label: string, variant: "default" | "outline" = "default") => (
    <Button key={status} size="sm" variant={variant} className="min-h-10" disabled={busyPath === `/requests/${r.id}/status`} data-owr-request-action={`${status}-${r.id}`}
      onClick={() => act.mutate({ path: `/requests/${r.id}/status`, body: { status }, done: "Trip status updated" })}>{label}</Button>
  );
  return (
    <div className="space-y-4" data-owr-requests>
      <PageHead title="Requests">Every trip a driver has asked for. A request goes to the owner once it is paid; approving it books the listing and locks it.</PageHead>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[12rem] flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search requests" placeholder="Search by driver, city or vehicle" className="pl-9" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <select aria-label="Which requests" className={SELECT} value={filter} onChange={e => setFilter(e.target.value)} data-owr-request-filter>
          {FILTERS.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
        </select>
      </div>
      {overview.isLoading ? <Loading what="requests" /> : overview.isError ? <Failed error={overview.error} retry={() => void overview.refetch()} />
        : rows.length === 0 ? <Empty>{all.length ? "No requests match." : "No trip has been requested yet."}</Empty> : (
          <ul className="space-y-2" data-owr-request-list>
            {rows.map(r => {
              const open = openId === r.id, driver = r.driver;
              return (
                <li key={r.id} className="rounded-lg border bg-card p-4" data-owr-request={r.id}>
                  <div className="grid gap-x-6 gap-y-2 md:grid-cols-[1.3fr_1.3fr_1fr_auto] md:items-center">
                    <span className="min-w-0"><span className="block truncate font-medium">{driver?.fullName || driver?.email || "Driver"}</span>
                      <span className="block truncate text-xs text-muted-foreground">Requested {when(r.createdAt)}</span></span>
                    <span className="min-w-0 text-sm"><span className="block truncate">{r.trip ? `${r.trip.originCity} → ${r.trip.destCity}` : "Trip removed"}</span>
                      <span className="block truncate text-xs text-muted-foreground">{r.trip && tripTitle(r.trip)} · {shortDate(r.pickupDate)}–{shortDate(r.dropoffDate)}</span></span>
                    <span className="text-sm"><span className="block">{money(r.totalDue)} total</span><span className="block text-xs text-muted-foreground">Fee {money(r.relocationFee)} · Deposit {money(r.deposit)}</span></span>
                    <span className="flex flex-wrap items-center gap-2"><Tone status={r.paymentStatus} /><Tone status={r.status} as={r.status === "pending" ? (r.paymentStatus === "paid" ? "needs_approval" : "awaiting_payment") : undefined} /></span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {r.status === "pending" && <>{move(r, "approved", "Approve")}{move(r, "declined", "Decline", "outline")}</>}
                    {r.status === "approved" && <>{move(r, "in_progress", "Mark picked up")}{move(r, "declined", "Decline", "outline")}</>}
                    {r.status === "in_progress" && move(r, "completed", "Mark dropped off")}
                    <Button size="sm" variant="outline" className="min-h-10" aria-expanded={open} onClick={() => setOpenId(open ? null : r.id)} data-owr-request-open={r.id}>{open ? "Hide details" : "Driver and photos"}</Button>
                    {r.paymentLink?.startsWith("https://") && <Button size="sm" variant="outline" className="min-h-10" asChild><a href={r.paymentLink} target="_blank" rel="noreferrer">GoHighLevel invoice</a></Button>}
                  </div>
                  {r.status === "pending" && r.paymentStatus !== "paid" && <p className="mt-2 text-xs text-muted-foreground">Not paid yet, so it cannot be approved. Only GoHighLevel's confirmation marks a request paid.</p>}
                  {open && (
                    <div className="mt-3 space-y-3 border-t pt-3" data-owr-request-details={r.id}>
                      {!driver ? <p role="alert" className="text-sm text-destructive">The driver's profile is unavailable.</p> : (
                        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
                          <Fact label="Driver">{driver.fullName || driver.email}</Fact>
                          <Fact label="Email"><a className={LINK} href={`mailto:${driver.email}`}>{driver.email}</a></Fact>
                          <Fact label="Phone">{driver.phone ? <a className={LINK} href={`tel:${driver.phone}`}>{driver.phone}</a> : "No phone"}</Fact>
                          <Fact label="Date of birth">{driver.dateOfBirth}</Fact>
                          <Fact label="Driver status"><Tone status={driver.driverStatus} as={driver.driverStatus === "pending" ? "not_reviewed" : undefined} /></Fact>
                          <Fact label="License">
                            {driver.hasLicenseFront && <a className={`${LINK} mr-3`} href={licenseUrl(driver.id, "front")} target="_blank" rel="noreferrer">Front</a>}
                            {driver.hasLicenseBack && <a className={LINK} href={licenseUrl(driver.id, "back")} target="_blank" rel="noreferrer">Back</a>}
                            {!driver.hasLicenseFront && !driver.hasLicenseBack && "Not uploaded"}
                          </Fact>
                        </dl>
                      )}
                      {r.driverNote && <p className="whitespace-pre-wrap break-words text-sm"><span className="text-muted-foreground">Note from the driver: </span>{r.driverNote}</p>}
                      <Photos requestId={r.id} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
    </div>
  );
}
