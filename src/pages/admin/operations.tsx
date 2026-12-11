import { OperationsFleetProvider } from "./operations/OperationsFleetFilter";
import { useHomeDefaultFilter, useWorkspaceContext } from "@/hooks/use-workspace-location";
import { DriverChartManagementTab } from "./operations/DriverChartManagementTab";
import { useChartManagementAccess } from "@/hooks/use-chart-management-access";
import { optionKeywords } from "@/lib/select-search";
import { lazy, Suspense, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { authMeQueryFn } from "@/lib/queryClient";
import { useLocation, useSearch } from "wouter";
import { AdminLayout } from "@/components/admin/admin-layout";
import { AdminPageLinks } from "@/components/admin/AdminPageLinks";
import { ClientPageLinks } from "@/components/client/ClientPageLinks";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TuroInspectionTab } from "./operations/TuroInspectionTab";
import { CarInspectionsTab } from "./operations/CarInspectionsTab";
import { ClaimsTab } from "./operations/ClaimsTab";
import { RecallTab } from "./operations/RecallTab";
import { TicketViolationTab } from "./operations/TicketViolationTab";
import { TowingImpoundTab } from "./operations/TowingImpoundTab";
import { MaintenanceTab } from "./operations/MaintenanceTab";
import { ServiceDueTab } from "./operations/ServiceDueTab";
import { NoCarIssuesTab } from "./operations/NoCarIssuesTab";
import { CarRepairedTab } from "./operations/CarRepairedTab";
import { CarBlockOffTab } from "./operations/CarBlockOffTab";
import { DayScheduleTab } from "./operations/DayScheduleTab";
import {
  OPERATION_LOCATION_OPTIONS,
  OperationLocationFilter,
  OperationLocationFilterProvider,
} from "./operations/OperationLocationFilter";
import { useCoHostLocationTags } from "@/hooks/use-co-host";
import { WorkScheduleNavigation } from "@/components/shared/WorkScheduleNavigation";

// Loaded only when opened: it is admin-only and carries the booking, agreement and Turo screens.
const DirectBookingsTab = lazy(() => import("./direct-rentals").then(module => ({ default: module.DirectBookingsTab })));
const OneWayRentalsTab = lazy(() => import("./one-way-rentals").then(module => ({ default: module.OneWayRentalsTab })));
const CarsForSaleTab = lazy(() => import("./cars-for-sale").then(module => ({ default: module.CarsForSaleTab })));
/** Sections only Golden Luxury Auto's own administrators see: no fleet filter, and hidden from co-hosts and employees. */
const ADMIN_ONLY_TABS: readonly string[] = ["direct-bookings", "one-way-rentals", "cars-for-sale"];

const TAB_IDS = ["day-schedule", "turo-inspection", "inspections", "claims", "recall", "ticket-violation", "towing-impound", "maintenance", "service-due", "completed", "car-repaired", "car-block-off", "direct-bookings", "one-way-rentals", "cars-for-sale", "chart-management"] as const;
type TabId = typeof TAB_IDS[number];
const TAB_LABELS: Record<TabId, string> = {
  "turo-inspection": "Turo Messages", inspections: "Car Issues",
  claims: "Claims", recall: "Recall", "ticket-violation": "Ticket Violation", "towing-impound": "Towing & Impound",
  maintenance: "Maintenance", "service-due": "Service Due", completed: "No Car Issues",
  "car-repaired": "Car Repaired", "car-block-off": "Car Block Off",
  "day-schedule": "Day Schedule", "chart-management": "Chart Management", "direct-bookings": "Direct Bookings", "one-way-rentals": "One-Way Rentals", "cars-for-sale": "Cars for Sale",
};

// Renders a tab's content only after it has been activated for the first time,
// then keeps it mounted (hidden) so state and cache are preserved on re-visit.
function LazyTab({ value, activeTab, mountedTabs, children }: {
  value: TabId;
  activeTab: TabId;
  mountedTabs: Set<TabId>;
  children: React.ReactNode;
}) {
  if (!mountedTabs.has(value)) return null;
  return (
    <TabsContent value={value} className={value !== activeTab ? "hidden" : ""} forceMount>
      {children}
    </TabsContent>
  );
}

function tabFromSearch(search: string): TabId {
  const t = new URLSearchParams(search).get("tab");
  if (t === 'tv-timeline') return 'day-schedule';
  return t && (TAB_IDS as readonly string[]).includes(t) ? (t as TabId) : "day-schedule";
}

export default function OperationsPage() {
  const chartAccess = useChartManagementAccess();
  // Direct bookings hold renters' licenses, insurance and payments: administrators only, never a co-host or an employee view.
  const me = useQuery({ queryKey: ["/api/auth/me"], queryFn: authMeQueryFn, staleTime: 60_000 }).data?.user;
  const canDirectBookings = !!me?.isAdmin && !me?.isCoHost && !me?.viewAsCoHost?.coHostId && !me?.viewAsEmployee?.employeeId;
  // The URL is the single source of truth for which tab is open. The tabs are
  // now sidebar sub-items (see OPERATIONS_TABS in admin-layout), and wouter's
  // <Link> pushes history WITHOUT firing popstate — so the old
  // useState+popstate pairing silently ignored every sidebar click. Reading
  // wouter's own search hook makes those navigations drive the page.
  const search = useSearch();
  const [, setLocation] = useLocation();
  useEffect(() => {
    const params = new URLSearchParams(search);
    if (!['tv-timeline','trips'].includes(params.get('tab') || '')) return;
    params.set('tab', 'day-schedule');
    setLocation(`/admin/operations?${params.toString()}`, { replace: true });
  }, [search, setLocation]);
  const activeTab = tabFromSearch(search);
  const [mountedTabs, setMountedTabs] = useState<Set<TabId>>(() => new Set([tabFromSearch(search)]));
  const [locationFilter, setLocationFilter] = useHomeDefaultFilter<OperationLocationFilter>(home => home, "all");
  const workspace = useWorkspaceContext();

  // A co-host may only filter by the locations their OWN cars sit in. Offering
  // the full list tells them which other cities GLA operates in, and lets them
  // select a location where they have no vehicles at all.
  const coHostLocationTags = useCoHostLocationTags();
  const locationOptions = workspace.data?.coHostScoped
    ? OPERATION_LOCATION_OPTIONS.filter(o => o.value !== 'all' && workspace.data!.allowedLocations.includes(o.value))
    : coHostLocationTags === null ? OPERATION_LOCATION_OPTIONS
      : OPERATION_LOCATION_OPTIONS.filter(o => o.value !== 'all' && coHostLocationTags.includes(o.value));

  // If the co-host's fleet doesn't cover the selected location (e.g. the
  // default "all"), snap to the first one they can actually see.
  useEffect(() => {
    if (locationOptions.some((o) => o.value === locationFilter)) return;
    const first = locationOptions[0];
    if (first) setLocationFilter(first.value);
  }, [locationOptions, locationFilter]);

  const handleTabChange = (value: string) => {
    const tab = value as TabId;
    const params = new URLSearchParams(search);
    params.set("tab", tab);
    const qs = params.toString();
    setLocation(`/admin/operations${qs ? `?${qs}` : ""}`);
  };

  // Keep a tab mounted (hidden) once visited, preserving its state and cache.
  useEffect(() => {
    setMountedTabs((prev) => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
  }, [activeTab]);

  return (
    <AdminLayout>
      <div className="flex min-w-0 flex-col">
        <div className={activeTab === "day-schedule" ? "sr-only sm:not-sr-only sm:mb-6" : "mb-3 sm:mb-6"}>
          <h1 className="text-xl font-semibold text-foreground sm:text-2xl">Operations</h1>
          <p className="hidden text-sm text-muted-foreground mt-1 sm:block">
            Vehicle operations workflow — trips, tasks, inspections, and maintenance.
          </p>
        </div>

        <OperationLocationFilterProvider value={locationFilter} onReset={()=>setLocationFilter("all")}>
        <OperationsFleetProvider activeOnly={activeTab === "service-due"} showFilter={activeTab !== "chart-management" && !ADMIN_ONLY_TABS.includes(activeTab)}>
        <Tabs value={activeTab} onValueChange={handleTabChange}>
          {activeTab === "day-schedule" && <WorkScheduleNavigation className="mb-3" />}
          <div className={`mb-3 gap-2 sm:mb-4 sm:flex sm:items-center sm:justify-between ${activeTab === "day-schedule" ? "flex justify-end" : "grid grid-cols-2"}`}>
            <div className={activeTab === "day-schedule" ? "hidden" : "min-w-0 sm:hidden"}>
              <label className="sr-only">Section</label>
              <Select value={activeTab} onValueChange={handleTabChange}>
                <SelectTrigger aria-label="Operations section" className="h-11 w-full min-w-0 rounded-xl bg-card text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TAB_IDS.filter(tab => (tab !== "chart-management" || chartAccess.data?.canManage) && (!ADMIN_ONLY_TABS.includes(tab) || canDirectBookings)).map((tab) => (
                    <SelectItem key={tab} value={tab}>{TAB_LABELS[tab]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className={`min-w-0 sm:ml-auto ${activeTab === "day-schedule" ? "w-44 sm:w-auto" : ""}`}>
            <label className="sr-only">Location</label>
            <Select value={locationFilter} onValueChange={(value) => setLocationFilter(value as OperationLocationFilter)}>
              <SelectTrigger aria-label="Operations location" className="h-11 w-full min-w-0 rounded-xl bg-card text-xs sm:h-9 sm:w-48 sm:text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {locationOptions.map((option) => (
                  <SelectItem searchKeywords={optionKeywords(option)} key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            </div>
          </div>

          {/* No tab strip: every tab is already a sidebar item under
              Operations, so the horizontal row was a duplicate set of controls.
              <Tabs> stays as the state container — ?tab= still selects the
              panel, and the sidebar links are what switch it. */}

          <LazyTab value="turo-inspection" activeTab={activeTab} mountedTabs={mountedTabs}>
            <TuroInspectionTab />
          </LazyTab>
          <LazyTab value="inspections" activeTab={activeTab} mountedTabs={mountedTabs}>
            <CarInspectionsTab />
          </LazyTab>
          <LazyTab value="claims" activeTab={activeTab} mountedTabs={mountedTabs}>
            <ClaimsTab />
          </LazyTab>
          <LazyTab value="recall" activeTab={activeTab} mountedTabs={mountedTabs}>
            <RecallTab />
          </LazyTab>
          <LazyTab value="ticket-violation" activeTab={activeTab} mountedTabs={mountedTabs}>
            <TicketViolationTab />
          </LazyTab>
          <LazyTab value="towing-impound" activeTab={activeTab} mountedTabs={mountedTabs}>
            <TowingImpoundTab />
          </LazyTab>
          <LazyTab value="maintenance" activeTab={activeTab} mountedTabs={mountedTabs}>
            <MaintenanceTab />
          </LazyTab>
          <LazyTab value="service-due" activeTab={activeTab} mountedTabs={mountedTabs}>
            <ServiceDueTab />
          </LazyTab>
          <LazyTab value="completed" activeTab={activeTab} mountedTabs={mountedTabs}>
            <NoCarIssuesTab />
          </LazyTab>
          <LazyTab value="car-repaired" activeTab={activeTab} mountedTabs={mountedTabs}>
            <CarRepairedTab />
          </LazyTab>
          <LazyTab value="car-block-off" activeTab={activeTab} mountedTabs={mountedTabs}>
            <CarBlockOffTab />
          </LazyTab>
          <LazyTab value="day-schedule" activeTab={activeTab} mountedTabs={mountedTabs}>
            <DayScheduleTab />
          </LazyTab>
          <LazyTab value="direct-bookings" activeTab={activeTab} mountedTabs={mountedTabs}>
            {canDirectBookings
              ? <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading direct bookings…</p>}><DirectBookingsTab /></Suspense>
              : me ? <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">Direct bookings are managed by administrators.</p> : null}
          </LazyTab>
          {/* One-way relocations hold drivers' licenses and payments too: the same administrators-only rule. */}
          <LazyTab value="one-way-rentals" activeTab={activeTab} mountedTabs={mountedTabs}>
            {canDirectBookings
              ? <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading One-Way Rentals…</p>}><OneWayRentalsTab /></Suspense>
              : me ? <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">One-Way Rentals is managed by administrators.</p> : null}
          </LazyTab>
          {/* GLA's own cars for sale: co-hosts sign in as admins of their own fleet and must not edit them. */}
          <LazyTab value="cars-for-sale" activeTab={activeTab} mountedTabs={mountedTabs}>
            {canDirectBookings
              ? <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading Cars for Sale…</p>}><CarsForSaleTab /></Suspense>
              : me ? <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">Cars for sale are managed by administrators.</p> : null}
          </LazyTab>
          <LazyTab value="chart-management" activeTab={activeTab} mountedTabs={mountedTabs}><DriverChartManagementTab /></LazyTab>
        </Tabs>
        </OperationsFleetProvider>
        </OperationLocationFilterProvider>
      </div>
      <ClientPageLinks />
      <AdminPageLinks />
    </AdminLayout>
  );
}
