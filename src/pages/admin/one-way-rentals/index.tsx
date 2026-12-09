import { ExternalLink, Route } from "lucide-react";
import { useLocation, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { OWR } from "@/lib/oneWayRentals/api";
import { money } from "@/lib/oneWayRentals/pricing";
import { InboxView } from "./Inbox";
import { ListingsView } from "./Listings";
import { useOverview } from "./model";
import { DriversView, SuppliersView } from "./People";
import { RequestsView, toApprove } from "./Requests";
import { SetupView } from "./Setup";

/** The sub-menu, grouped the way Direct Bookings is. */
export const MENU = [
  { group: "Trips", items: [{ key: "requests", label: "Requests" }, { key: "listings", label: "Listings" }] },
  { group: "People", items: [{ key: "drivers", label: "Drivers" }, { key: "suppliers", label: "Suppliers" }] },
  { group: "Inbox", items: [{ key: "messages", label: "Messages" }, { key: "alerts", label: "Deal alerts" }] },
  { group: "Settings", items: [{ key: "setup", label: "Setup" }] },
] as const;
export type View = (typeof MENU)[number]["items"][number]["key"];
const VIEWS = MENU.flatMap(group => group.items.map(item => item.key as View));
export const viewOf = (param: string | null): View => (VIEWS.includes(param as View) ? (param as View) : "requests");

/**
 * One-Way Rentals under Operations: the requests drivers make, the listings on offer, the drivers and
 * suppliers to approve, what visitors sent us, and the setup. Guests use the public pages; staff work here.
 */
export function OneWayRentalsTab() {
  const params = new URLSearchParams(useSearch());
  const [, setLocation] = useLocation();
  const view = viewOf(params.get("view"));
  const go = (next: View) => setLocation(`/admin/operations?tab=one-way-rentals${next === "requests" ? "" : `&view=${next}`}`);
  const { data } = useOverview();
  const count: Partial<Record<View, number>> = data ? {
    requests: toApprove(data.requests), drivers: data.drivers.filter(d => d.driverStatus === "pending").length, suppliers: data.applications.filter(a => a.status === "pending").length,
    messages: data.messages.filter(m => !m.handledAt).length, alerts: data.alerts.filter(a => !a.handledAt).length, setup: data.setup.sectionPublic && data.setup.paymentsConnected && data.setup.paymentCheckReady ? 0 : 1,
  } : {};
  const figures: [string, string | number][] = data ? [["Open listings", data.stats.openTrips], ["Requests this month", data.stats.requestsThisMonth], ["Paid relocation fees", money(data.stats.paidRevenue)]] : [];

  return (
    <div className="space-y-5" data-one-way-rentals>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="flex items-center gap-2 text-lg font-semibold leading-tight sm:text-xl"><Route className="h-5 w-5" />One-Way Rentals</h2>
          <p className="mt-1 text-sm text-muted-foreground">One-way relocations on our website: requests, listings, drivers, suppliers and messages.</p></div>
        <Button variant="outline" asChild><a href={data && !data.setup.sectionPublic ? `${OWR.home}?devPreview=1` : OWR.home} target="_blank" rel="noreferrer">Public pages<ExternalLink className="ml-2 h-4 w-4" /></a></Button>
      </div>
      {figures.length > 0 && (
        <dl className="grid grid-cols-3 gap-2 sm:gap-3" data-owr-figures>
          {figures.map(([label, value]) => <div key={label} className="flex flex-col justify-between rounded-lg border bg-card p-3 sm:p-4"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-lg font-semibold sm:text-xl">{value}</dd></div>)}
        </dl>
      )}

      <div className="gap-6 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start">
        <nav aria-label="One-Way Rentals" data-owr-menu className="-mx-1 mb-4 overflow-x-auto px-1 pb-2 lg:sticky lg:top-4 lg:mx-0 lg:mb-0 lg:overflow-visible lg:px-0 lg:pb-0">
          <ul className="flex w-max items-center gap-3 lg:w-auto lg:flex-col lg:items-stretch lg:gap-4">
            {MENU.map(group => (
              <li key={group.group} className="flex items-center gap-1 lg:block">
                <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground lg:mb-1 lg:px-3">{group.group}</p>
                <ul className="flex items-center gap-1 lg:block lg:space-y-0.5">
                  {group.items.map(item => {
                    const current = view === item.key, n = count[item.key as View] ?? 0;
                    return (
                      <li key={item.key}>
                        <button type="button" aria-current={current ? "page" : undefined} onClick={() => go(item.key)} data-owr-view-button={item.key}
                          className={`flex min-h-10 w-full items-center justify-between gap-2 whitespace-nowrap rounded-md border-l-2 px-3 text-left text-sm text-foreground ${current ? "border-primary bg-primary/20 font-semibold" : "border-transparent hover:bg-muted"}`}>
                          {item.label}
                          {n > 0 && <span data-menu-count={item.key} className="inline-flex min-w-6 justify-center rounded-full bg-amber-500/20 px-1.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">{item.key === "setup" ? "!" : n}</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0" data-owr-view={view}>
          {view === "listings" ? <ListingsView /> : view === "drivers" ? <DriversView /> : view === "suppliers" ? <SuppliersView />
            : view === "messages" ? <InboxView key="messages" kind="messages" /> : view === "alerts" ? <InboxView key="alerts" kind="alerts" />
            : view === "setup" ? <SetupView /> : <RequestsView />}
        </div>
      </div>
    </div>
  );
}
