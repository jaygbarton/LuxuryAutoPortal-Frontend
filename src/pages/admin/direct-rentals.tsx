import { useEffect, useRef } from "react";
import { CalendarCheck, ExternalLink } from "lucide-react";
import { Redirect, useLocation, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { BOOKING_PAGE } from "@/lib/directRental";
import { EarningsView, TransactionsView } from "./direct-bookings/Business";
import { CalendarView } from "./direct-bookings/Calendar";
import { MessagesView, NotificationsView } from "./direct-bookings/Inbox";
import { openItems, useBookings } from "./direct-bookings/model";
import { BookingPageView, ExtrasView, ListingsView, LocationsView, TermsView } from "./direct-bookings/Settings";
import { TripPage } from "./direct-bookings/TripPage";
import { BookedView, HistoryView } from "./direct-bookings/Trips";
import { TuroSyncView, useTuroSync } from "./direct-bookings/TuroSync";

export { openItems };

/** The sub-menu, in the order hosts know from Turo's own tools. */
export const MENU = [
  { group: "", items: [{ key: "calendar", label: "Calendar" }] },
  { group: "Trips", items: [{ key: "booked", label: "Booked" }, { key: "history", label: "History" }] },
  { group: "Inbox", items: [{ key: "messages", label: "Messages" }, { key: "notifications", label: "Notifications" }] },
  { group: "Vehicles", items: [{ key: "listings", label: "Listings" }, { key: "locations", label: "Locations" }, { key: "extras", label: "Extras" }] },
  { group: "Business", items: [{ key: "earnings", label: "Earnings" }, { key: "transactions", label: "Transaction history" }] },
  { group: "Settings", items: [{ key: "terms", label: "Agreement terms" }, { key: "booking-page", label: "Booking page" }, { key: "turo", label: "Turo sync" }] },
] as const;
export type View = (typeof MENU)[number]["items"][number]["key"];
const VIEWS = MENU.flatMap(group => group.items.map(item => item.key as View));
const LABEL = Object.fromEntries(MENU.flatMap(group => group.items.map(item => [item.key, item.label]))) as Record<View, string>;
/** The screen a link asks for. Links saved before the new layout ("To do") still land in the right place. */
export const viewOf = (param: string | null): View => (param === "todo" ? "notifications" : VIEWS.includes(param as View) ? (param as View) : "booked");

/**
 * Direct bookings under Operations, laid out like a host's tools: a calendar of every car, trips booked and
 * past, an inbox of emails and things to do, the vehicles with their prices, locations and extras, the money,
 * and the settings (agreement terms, the booking page, keeping Turo in step).
 */
export function DirectBookingsTab() {
  const params = new URLSearchParams(useSearch());
  const [, setLocation] = useLocation();
  const go = (change: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(change)) { if (value) next.set(key, value); else next.delete(key); }
    next.set("tab", "direct-bookings");
    setLocation(`/admin/operations?${next}`);
  };
  const view = viewOf(params.get("view"));
  const openId = Number(params.get("booking")) || null;
  const tests = params.get("tests") === "1";
  const setTests = (on: boolean) => go({ tests: on ? "1" : null });
  const open = (id: number) => go({ booking: String(id) });
  const list = useBookings(tests);
  const turo = useTuroSync();
  const todo = (list.data?.bookings ?? []).filter(row => openItems(row).length > 0).length;
  const conflicts = turo.data?.unhandledConflicts ?? 0;
  const count: Partial<Record<View, { n: number; alert?: boolean }>> = {
    notifications: { n: todo }, turo: { n: (turo.data?.open ?? 0) + conflicts + (turo.data?.unmatched?.length ?? 0), alert: conflicts > 0 },
  };
  // A trip opens at its top, whatever the list behind it was scrolled to.
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => { if (openId != null) content.current?.scrollIntoView?.({ block: "start" }); }, [openId]);

  return (
    <div className="space-y-5" data-direct-bookings>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="flex items-center gap-2 text-lg font-semibold leading-tight sm:text-xl"><CalendarCheck className="h-5 w-5" />Direct Bookings</h2>
          <p className="mt-1 text-sm text-muted-foreground">Bookings made on our own website: the calendar, trips, messages, vehicles, earnings, and keeping Turo in step.</p></div>
        <Button variant="outline" asChild><a href={BOOKING_PAGE} target="_blank" rel="noreferrer">Booking page<ExternalLink className="ml-2 h-4 w-4" /></a></Button>
      </div>

      <div className="gap-6 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start">
        <nav aria-label="Direct bookings" data-host-menu className="-mx-1 mb-4 overflow-x-auto px-1 pb-2 lg:sticky lg:top-4 lg:mx-0 lg:mb-0 lg:overflow-visible lg:px-0 lg:pb-0">
          <ul className="flex w-max items-center gap-3 lg:w-auto lg:flex-col lg:items-stretch lg:gap-4">
            {MENU.map(group => (
              <li key={group.group || "calendar"} className="flex items-center gap-1 lg:block">
                {group.group && <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground lg:mb-1 lg:px-3">{group.group}</p>}
                <ul className="flex items-center gap-1 lg:block lg:space-y-0.5">
                  {group.items.map(item => {
                    const current = view === item.key, badge = count[item.key as View];
                    return (
                      <li key={item.key}>
                        <button type="button" aria-current={current ? "page" : undefined} onClick={() => go({ view: item.key === "booked" ? null : item.key, booking: null })}
                          className={`flex min-h-10 w-full items-center justify-between gap-2 whitespace-nowrap rounded-md border-l-2 px-3 text-left text-sm text-foreground ${current ? "border-primary bg-primary/20 font-semibold" : "border-transparent hover:bg-muted"}`}>
                          {item.label}
                          {badge && badge.n > 0 && <span data-menu-count={item.key} className={`inline-flex min-w-6 justify-center rounded-full px-1.5 py-0.5 text-xs font-medium ${badge.alert ? "bg-red-500 text-white" : "bg-amber-500/20 text-amber-700 dark:text-amber-400"}`}>{badge.n}</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        </nav>

        <div ref={content} className="min-w-0 scroll-mt-4" data-host-view={openId != null ? "trip" : view}>
          {openId != null ? <TripPage key={openId} id={openId} backLabel={`Back to ${LABEL[view]}`} onBack={() => go({ booking: null })} onOpenTuroSync={() => go({ booking: null, view: "turo" })} />
            : view === "calendar" ? <CalendarView onOpenBooking={open} />
            : view === "history" ? <HistoryView tests={tests} setTests={setTests} onOpen={open} />
            : view === "messages" ? <MessagesView tests={tests} onOpen={open} />
            : view === "notifications" ? <NotificationsView tests={tests} onOpen={open} />
            : view === "listings" ? <ListingsView />
            : view === "locations" ? <LocationsView />
            : view === "extras" ? <ExtrasView />
            : view === "earnings" ? <EarningsView />
            : view === "transactions" ? <TransactionsView tests={tests} setTests={setTests} onOpen={open} />
            : view === "terms" ? <TermsView />
            : view === "booking-page" ? <BookingPageView />
            : view === "turo" ? <TuroSyncView onOpenBooking={open} />
            : <BookedView tests={tests} setTests={setTests} onOpen={open} />}
        </div>
      </div>
    </div>
  );
}

/** The old address. Direct bookings now live under Operations; saved links and emails keep working. */
export default function DirectRentalsRedirect() {
  const params = new URLSearchParams(useSearch());
  params.set("tab", "direct-bookings");
  return <Redirect to={`/admin/operations?${params}`} replace />;
}
