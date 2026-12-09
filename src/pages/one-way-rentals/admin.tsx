/**
 * Admin dashboard for One-Way Rentals (site admins only). One call to the
 * server feeds the whole page: the figures, supplier applications, drivers,
 * every trip and request, and the contact and deal-alert inboxes.
 */
import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CircleAlert } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { Loading, OneWayPage, PageHeader, RequireSignIn, StatusBadge, card, smallDanger, smallGold, smallOutline } from "@/components/one-way-rentals/layout";
import { RequestList } from "@/components/one-way-rentals/request-list";
import { licenseUrl, owr, owrKeys, tripTitle, type AccountStatus, type AdminOverview, type InboxAlert, type InboxMessage } from "@/lib/oneWayRentals/api";
import { money } from "@/lib/oneWayRentals/pricing";

const linkClass = "font-semibold text-[#795B26] underline underline-offset-4";
const rowClass = `${card} flex flex-wrap items-center gap-3 p-4`;
const tabClass = "data-[state=active]:bg-white data-[state=active]:text-[#242019]";
const TABS = [["apps", "Suppliers"], ["drivers", "Drivers"], ["deals", "Deals"], ["bookings", "Bookings"], ["awaiting", "Awaiting payment"], ["messages", "Contact Messages"], ["alerts", "Deal Alerts"]] as const;

/** One change sent to the server: what to call, and what to say when it worked or didn't. */
type Action = { path: string; method?: "POST" | "DELETE"; body?: unknown; done?: string; failed?: string };
type Act = (action: Action) => void;

export default function AdminPage() {
  return (
    <OneWayPage title="Admin | Golden Luxury Auto" description="Golden Luxury Auto marketplace administration." testId="owr-admin-page">
      <RequireSignIn need="admin">{() => <Admin />}</RequireSignIn>
    </OneWayPage>
  );
}

function SetupItem({ ok, children, testId }: { ok: boolean; children: ReactNode; testId: string }) {
  const Icon = ok ? CheckCircle2 : CircleAlert;
  return <li className="flex items-center gap-2" data-ok={ok} data-testid={testId}><Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${ok ? "text-emerald-700" : "text-amber-700"}`} />{children}</li>;
}

function Admin() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const overview = useQuery({ queryKey: owrKeys.admin, queryFn: () => owr<AdminOverview>("/admin/overview") });
  const change = useMutation({
    mutationFn: ({ path, method = "POST", body }: Action) => owr(path, method, body),
    onSuccess: (_result, action) => { if (action.done) toast({ title: action.done }); },
    onError: (error: Error, action) => toast(action.failed ? { title: action.failed, description: error.message, variant: "destructive" } : { title: error.message, variant: "destructive" }),
    // Approving a supplier changes who may list trips; opening or closing a trip changes the public list.
    onSettled: () => { for (const queryKey of [owrKeys.admin, owrKeys.trips, owrKeys.ownerTrips, owrKeys.me]) void queryClient.invalidateQueries({ queryKey }); },
  });
  const act: Act = action => change.mutate(action);
  const busy = change.isPending;
  const data = overview.data;
  const stats: [string, string | number][] = data
    ? [["Open deals", data.stats.openTrips], ["Bookings this month", data.stats.requestsThisMonth], ["Paid relocation revenue", money(data.stats.paidRevenue)]]
    : [];

  return (
    <>
      <PageHeader eyebrow="Golden Luxury Auto staff" title="Admin dashboard" />
      <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-14">
        {overview.isLoading && <Loading />}
        {overview.isError && (
          <p role="alert" className="mb-4">Some admin records couldn't load. <button type="button" className={`min-h-11 ${linkClass}`} onClick={() => { void overview.refetch(); }}>Retry</button></p>
        )}
        {data && (
          <>
            <ul className="mb-6 flex flex-col gap-x-8 gap-y-2 text-sm text-[#3D382F] sm:flex-row sm:flex-wrap" aria-label="Section status" data-testid="owr-admin-setup">
              <SetupItem ok={data.setup.sectionPublic} testId="owr-admin-setup-public">{data.setup.sectionPublic ? "One-Way Rentals is switched on for the public." : "One-Way Rentals is switched off for the public."}</SetupItem>
              <SetupItem ok={data.setup.paymentsConnected} testId="owr-admin-setup-payments">{data.setup.paymentsConnected ? "Payments are connected." : "Payments are not yet connected."}</SetupItem>
            </ul>
            <dl className="mb-8 grid gap-4 sm:grid-cols-3" data-testid="owr-admin-stats">
              {stats.map(([label, value]) => (
                <div key={label} className="rounded-2xl border border-[#E8DDC8] bg-[#F8F3E8] p-6">
                  <dt className="text-sm text-[#625C50]">{label}</dt>
                  <dd className="font-serif text-3xl font-light" data-testid={`owr-admin-stat-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`}>{value}</dd>
                </div>
              ))}
            </dl>
            <Tabs defaultValue="apps">
              <TabsList className="h-auto w-full flex-wrap justify-start gap-1 rounded-lg bg-[#F1EADB] p-1 text-[#625C50] sm:justify-start">
                {TABS.map(([value, label]) => <TabsTrigger key={value} value={value} className={tabClass} data-testid={`owr-admin-tab-${value}`}>{label}</TabsTrigger>)}
              </TabsList>

              <TabsContent value="apps" className="mt-4 space-y-2" data-testid="owr-admin-apps">
                {!data.applications.length && <p className="text-[#625C50]">Nothing here yet.</p>}
                {data.applications.map(a => {
                  const setStatus = (status: AccountStatus, done?: string) => act({ path: `/admin/applications/${a.id}`, body: { status }, done });
                  return (
                    <div key={a.id} className={rowClass} data-testid={`owr-admin-app-${a.id}`}>
                      <div className="min-w-0 flex-1 basis-[220px] break-words">
                        <p><b>{a.companyName}</b> · {a.contactName} · {a.city} · {a.fleetSize}</p>
                        <p className="text-sm text-[#625C50]">{[a.email, a.phone, a.website].filter(Boolean).join(" · ")}</p>
                        {a.message && <p className="mt-1 whitespace-pre-wrap text-sm">{a.message}</p>}
                      </div>
                      <StatusBadge status={a.status} />
                      {a.status !== "approved" && <button type="button" className={smallGold} disabled={busy} onClick={() => setStatus("approved", "Supplier approved")} data-testid={`owr-admin-app-approve-${a.id}`}>Approve</button>}
                      {a.status === "pending" && <button type="button" className={smallOutline} disabled={busy} onClick={() => setStatus("suspended")} data-testid={`owr-admin-app-reject-${a.id}`}>Reject</button>}
                      {a.status === "approved" && <button type="button" className={smallOutline} disabled={busy} onClick={() => setStatus("suspended")} data-testid={`owr-admin-app-suspend-${a.id}`}>Suspend</button>}
                    </div>
                  );
                })}
              </TabsContent>

              <TabsContent value="drivers" className="mt-4 space-y-2" data-testid="owr-admin-drivers">
                {!data.drivers.length && <p className="text-[#625C50]">Nothing here yet.</p>}
                {data.drivers.map(d => (
                  <div key={d.id} className={rowClass} data-testid={`owr-admin-driver-${d.id}`}>
                    <div className="min-w-0 flex-1 basis-[220px] break-words">
                      <p><b>{d.fullName || "—"}</b> · {d.email} · {d.phone} · {d.hasLicenseFront ? "License on file" : "No license"}</p>
                      {(d.hasLicenseFront || d.hasLicenseBack) && (
                        <p className="flex flex-wrap gap-x-4 text-sm">
                          {d.hasLicenseFront && <a className={`inline-flex min-h-11 items-center ${linkClass}`} href={licenseUrl(d.id, "front")} target="_blank" rel="noreferrer" data-testid={`owr-admin-license-front-${d.id}`}>License front</a>}
                          {d.hasLicenseBack && <a className={`inline-flex min-h-11 items-center ${linkClass}`} href={licenseUrl(d.id, "back")} target="_blank" rel="noreferrer" data-testid={`owr-admin-license-back-${d.id}`}>License back</a>}
                        </p>
                      )}
                    </div>
                    <StatusBadge status={d.driverStatus} />
                    {([["approved", "Approve"], ["suspended", "Suspend"], ["pending", "Mark pending"]] as const).map(([status, label]) => d.driverStatus !== status && (
                      <button key={status} type="button" className={status === "approved" ? smallGold : smallOutline} disabled={busy}
                        onClick={() => act({ path: `/admin/drivers/${d.id}`, body: { status } })} data-testid={`owr-admin-driver-${status}-${d.id}`}>{label}</button>
                    ))}
                  </div>
                ))}
              </TabsContent>

              <TabsContent value="deals" className="mt-4 space-y-2" data-testid="owr-admin-deals">
                {!data.trips.length && <p className="text-[#625C50]">Nothing here yet.</p>}
                {data.trips.map(t => (
                  <div key={t.id} className={rowClass} data-testid={`owr-admin-deal-${t.id}`}>
                    <span className="min-w-0 flex-1 basis-[220px] break-words">{t.originCity} → {t.destCity} · {tripTitle(t)} · {t.ownerName}</span>
                    <StatusBadge status={t.status} />
                    <button type="button" className={smallOutline} disabled={busy} data-testid={`owr-admin-deal-status-${t.id}`}
                      onClick={() => act({ path: `/admin/trips/${t.id}/status`, body: { status: t.status === "closed" ? "open" : "closed" } })}>{t.status === "closed" ? "Reopen" : "Close"}</button>
                  </div>
                ))}
              </TabsContent>

              <TabsContent value="bookings" className="mt-4"><RequestList scope="admin" requests={data.requests} testId="owr-admin-bookings" /></TabsContent>
              <TabsContent value="awaiting" className="mt-4">
                <RequestList scope="admin" requests={data.requests.filter(r => r.paymentStatus !== "paid" && r.status === "pending")} testId="owr-admin-awaiting" />
              </TabsContent>
              <TabsContent value="messages" className="mt-4"><AdminInbox kind="messages" rows={data.messages} act={act} busy={busy} /></TabsContent>
              <TabsContent value="alerts" className="mt-4"><AdminInbox kind="alerts" rows={data.alerts} act={act} busy={busy} /></TabsContent>
            </Tabs>
          </>
        )}
      </div>
    </>
  );
}

function AdminInbox({ kind, rows, act, busy }: { kind: "messages" | "alerts"; rows: (InboxMessage | InboxAlert)[]; act: Act; busy: boolean }) {
  const [deleting, setDeleting] = useState<number | null>(null);
  const failed = "Couldn't update this record. Admin inbox setup may still be pending.";
  return (
    <div className="space-y-3" data-testid={`owr-admin-${kind}`}>
      {!rows.length && <p className="text-[#625C50]">Nothing here yet.</p>}
      {rows.map(row => (
        <article key={row.id} className={`${card} space-y-3 p-5`} data-handled={!!row.handledAt} data-testid={`owr-admin-${kind}-${row.id}`}>
          <div className="flex flex-wrap justify-between gap-3">
            <div className="min-w-0">
              <p className="break-all font-semibold">{"name" in row ? `${row.name} · ` : ""}{row.email}</p>
              <p className="text-xs text-[#625C50]">{row.createdAt ? new Date(row.createdAt).toLocaleString() : ""} · {row.handledAt ? "Handled" : "New"}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {row.handledAt
                ? <button type="button" className={smallOutline} disabled={busy} onClick={() => act({ path: `/admin/inbox/${kind}/${row.id}`, body: { handled: false }, done: "Marked unhandled", failed })} data-testid={`owr-admin-${kind}-unhandle-${row.id}`}>Mark unhandled</button>
                : <button type="button" className={smallOutline} disabled={busy} onClick={() => act({ path: `/admin/inbox/${kind}/${row.id}`, body: { handled: true }, done: "Marked handled", failed })} data-testid={`owr-admin-${kind}-handle-${row.id}`}>Mark handled</button>}
              <button type="button" className={smallDanger} disabled={busy} onClick={() => setDeleting(row.id)} data-testid={`owr-admin-${kind}-delete-${row.id}`}>Delete</button>
            </div>
          </div>
          <p className="whitespace-pre-wrap break-words text-sm">{"message" in row ? row.message : `${row.fromCity || "Any city"} → ${row.toCity || "Any city"}`}</p>
        </article>
      ))}
      <AlertDialog open={deleting !== null} onOpenChange={open => { if (!open) setDeleting(null); }}>
        <AlertDialogContent className="border-[#E3DACA] bg-white text-[#242019]" data-testid={`owr-admin-${kind}-delete-dialog`}>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif text-2xl font-light">Delete this record?</AlertDialogTitle>
            <AlertDialogDescription className="text-[#625C50]">This permanently removes the saved message or alert.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={smallOutline}>Keep record</AlertDialogCancel>
            <AlertDialogAction className={smallDanger} data-testid={`owr-admin-${kind}-delete-confirm`}
              onClick={() => { if (deleting !== null) act({ path: `/admin/inbox/${kind}/${deleting}`, method: "DELETE", done: "Deleted", failed }); setDeleting(null); }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
