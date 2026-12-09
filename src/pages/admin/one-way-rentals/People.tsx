import { Button } from "@/components/ui/button";
import { licenseUrl, type AccountStatus } from "@/lib/oneWayRentals/api";
import { Failed, Loading, PageHead } from "../direct-bookings/model";
import { when } from "../direct-bookings/shared";
import { Empty, LINK, Tone, useAct, useOverview } from "./model";

/** People > Drivers: guests who have set up a driver profile. Approve them once their license checks out. */
export function DriversView() {
  const overview = useOverview();
  const act = useAct();
  const rows = overview.data?.drivers ?? [];
  return (
    <div className="space-y-4" data-owr-drivers>
      <PageHead title="Drivers">Guests who have filled in a driver profile. Check the license, then approve; suspend a driver who should not take trips.</PageHead>
      {overview.isLoading ? <Loading what="drivers" /> : overview.isError ? <Failed error={overview.error} retry={() => void overview.refetch()} />
        : rows.length === 0 ? <Empty>No driver has set up a profile yet.</Empty> : (
          <ul className="space-y-2">
            {rows.map(d => (
              <li key={d.id} className="grid gap-x-6 gap-y-2 rounded-lg border bg-card p-4 md:grid-cols-[1.3fr_1.2fr_auto_auto] md:items-center" data-owr-driver={d.id}>
                <span className="min-w-0"><span className="block truncate font-medium">{d.fullName || "No name yet"}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[d.email, d.phone].filter(Boolean).join(" · ")}</span></span>
                <span className="text-sm">
                  <span className="block text-xs text-muted-foreground">Born {d.dateOfBirth || "—"}</span>
                  {d.hasLicenseFront && <a className={`${LINK} mr-3`} href={licenseUrl(d.id, "front")} target="_blank" rel="noreferrer">License front</a>}
                  {d.hasLicenseBack && <a className={LINK} href={licenseUrl(d.id, "back")} target="_blank" rel="noreferrer">License back</a>}
                  {!d.hasLicenseFront && !d.hasLicenseBack && <span>No license uploaded</span>}
                </span>
                <Tone status={d.driverStatus} as={d.driverStatus === "pending" ? "not_reviewed" : undefined} />
                <span className="flex flex-wrap gap-2">
                  {([["approved", "Approve"], ["suspended", "Suspend"], ["pending", "Mark pending"]] as const).map(([status, label]) => d.driverStatus !== status && (
                    <Button key={status} size="sm" variant={status === "approved" ? "default" : "outline"} className="min-h-10" disabled={act.isPending} data-owr-driver-action={`${status}-${d.id}`}
                      onClick={() => act.mutate({ path: `/admin/drivers/${d.id}`, body: { status }, done: "Driver updated" })}>{label}</Button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

/** People > Suppliers: owners and fleets who applied to list their own one-way trips. */
export function SuppliersView() {
  const overview = useOverview();
  const act = useAct();
  const rows = overview.data?.applications ?? [];
  const set = (id: number, status: AccountStatus, done: string) => act.mutate({ path: `/admin/applications/${id}`, body: { status }, done });
  return (
    <div className="space-y-4" data-owr-suppliers>
      <PageHead title="Suppliers">Owners and fleets who applied to list their own one-way trips. An approved supplier can post trips from the website; our own trips are posted under Listings.</PageHead>
      {overview.isLoading ? <Loading what="suppliers" /> : overview.isError ? <Failed error={overview.error} retry={() => void overview.refetch()} />
        : rows.length === 0 ? <Empty>Nobody has applied to list a vehicle yet.</Empty> : (
          <ul className="space-y-2">
            {rows.map(a => (
              <li key={a.id} className="rounded-lg border bg-card p-4" data-owr-supplier={a.id}>
                <div className="grid gap-x-6 gap-y-2 md:grid-cols-[1.3fr_1.3fr_auto_auto] md:items-center">
                  <span className="min-w-0"><span className="block truncate font-medium">{a.companyName}</span>
                    <span className="block truncate text-xs text-muted-foreground">{[a.contactName, a.city, a.fleetSize && `Fleet ${a.fleetSize}`].filter(Boolean).join(" · ")}</span></span>
                  <span className="min-w-0 text-sm"><span className="block truncate">{[a.email, a.phone].filter(Boolean).join(" · ")}</span>
                    <span className="block truncate text-xs text-muted-foreground">{a.website || "No website given"} · Applied {when(a.createdAt)}</span></span>
                  <Tone status={a.status} as={a.status === "pending" ? "not_reviewed" : undefined} />
                  <span className="flex flex-wrap gap-2">
                    {a.status !== "approved" && <Button size="sm" className="min-h-10" disabled={act.isPending} onClick={() => set(a.id, "approved", "Supplier approved")} data-owr-supplier-action={`approved-${a.id}`}>Approve</Button>}
                    {a.status !== "suspended" && <Button size="sm" variant="outline" className="min-h-10" disabled={act.isPending} onClick={() => set(a.id, "suspended", a.status === "pending" ? "Application rejected" : "Supplier suspended")}
                      data-owr-supplier-action={`suspended-${a.id}`}>{a.status === "pending" ? "Reject" : "Suspend"}</Button>}
                  </span>
                </div>
                {a.message && <p className="mt-2 whitespace-pre-wrap break-words border-t pt-2 text-sm text-muted-foreground">{a.message}</p>}
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
