import { optionKeywords } from "@/lib/select-search";
import { DISTRIBUTION_ROWS, fleetShareNote, type DistributionField } from "./income-expenses/utils/incomeDistribution";
import React, { useState, useRef, useEffect } from "react";
import { useRoute, useLocation, useSearch } from "wouter";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { AdminLayout } from "@/components/admin/admin-layout";
import { AdminPageLinks } from "@/components/admin/AdminPageLinks";
import { ClientPageLinks } from "@/components/client/ClientPageLinks";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ArrowLeft, ExternalLink, Download, ChevronDown, ChevronRight, ChevronLeft, Loader2, CalendarIcon } from "lucide-react";
import { authMeQueryFn, buildApiUrl } from "@/lib/queryClient";
import { api } from "@/lib/api";
import { CarDetailSkeleton } from "@/components/ui/skeletons";
import { cn } from "@/lib/utils";
import { displaysAsZeroCurrency } from "@/lib/displaysAsZeroCurrency";
import { CO_HOST_EXPENSES_HEADING, GLA_EXPENSES_HEADING, isCoHostExpenseName } from "@/pages/admin/income-expenses/utils/coHostExpenses";

interface CarDetail {
  id: number;
  vin: string;
  makeModel: string;
  licensePlate?: string;
  year?: number;
  mileage: number;
  status: "ACTIVE" | "INACTIVE";
  clientId?: number | null;
  owner?: {
    firstName: string;
    lastName: string;
    email: string | null;
    phone?: string | null;
  } | null;
  turoLink?: string | null;
  adminTuroLink?: string | null;
  fuelType?: string | null;
  tireSize?: string | null;
  oilType?: string | null;
}

const formatCurrency = (value: unknown): string => {
  const num = typeof value === "string" ? parseFloat(value) : Number(value);
  if (!isFinite(num)) return "$ 0.00";
  if (num < 0) {
    return `$ (${Math.abs(num).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`;
  }
  return `$ ${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const formatNumber = (value: unknown): string => {
  if (value === null || value === undefined) return "—";
  const num = typeof value === "string" ? parseFloat(value) : Number(value);
  if (!isFinite(num)) return "0";
  return num.toLocaleString("en-US");
};

interface TotalRowProps {
  label: string;
  value: unknown;
  isCurrency?: boolean;
  bold?: boolean;
  separator?: boolean;
  indent?: boolean;
  negative?: boolean;
  /** Gold highlight, as Trip Income on the I&E page (Cathy, 2026-11-26). */
  highlighted?: boolean;
}

/**
 * Client users don't see income/expense line items whose total shows as $0.00
 * (Jay, 2026-11). Section headers, the bold "Total …" rows and non-currency
 * rows (days rented, trips) always show. Admins and staff see every row.
 */
const HideZeroRowsContext = React.createContext(false);


function TotalRow({ label, value, isCurrency = true, bold, separator, indent, negative, highlighted }: TotalRowProps) {
  const hideZeroRows = React.useContext(HideZeroRowsContext);
  const num = typeof value === "string" ? parseFloat(value as string) : Number(value);
  const isNeg = negative || num < 0;
  if (hideZeroRows && isCurrency && !bold && !separator && displaysAsZeroCurrency(value)) return null;
  return (
    <div className={cn(
      "flex items-center justify-between py-1.5 px-2 rounded-sm min-w-0",
      separator && "border-t border-border pt-3 mt-1",
      bold && "font-semibold",
      indent && "pl-4",
      highlighted && "bg-[#D3BC8D]/20 font-semibold"
    )}>
      <span className={cn(
        "text-sm truncate mr-4 flex-1 min-w-0",
        highlighted ? "text-[#B8860B] font-semibold" : bold ? "text-foreground" : "text-muted-foreground"
      )}>
        {label}
      </span>
      <span className={cn(
        "text-sm font-mono tabular-nums whitespace-nowrap",
        bold ? "font-semibold text-foreground" : "text-foreground",
        highlighted && "font-semibold text-[#B8860B]",
        isNeg && "text-red-600 dark:text-red-400"
      )}>
        {isCurrency ? formatCurrency(value) : formatNumber(value)}
      </span>
    </div>
  );
}

// Custom subcategory rows (I&E "Add Subcategory", e.g. Gas) for a section,
// with the receipts filed to them. Already included in the section total.
function SubcategoryRows({ rows }: { rows?: Array<{ id: number; name: string; amount: number }> }) {
  return <>{(rows ?? []).map((r) => <TotalRow key={r.id} label={r.name} value={r.amount} />)}</>;
}

interface SectionProps {
  title: string;
  totalValue?: unknown;
  totalIsCurrency?: boolean;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

function Section({ title, totalValue, totalIsCurrency = true, defaultOpen = false, children }: SectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-border rounded-lg bg-card overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/50 transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          {open
            ? <ChevronDown className="w-4 h-4 text-primary shrink-0" />
            : <ChevronRight className="w-4 h-4 text-primary shrink-0" />
          }
          <span className="font-medium text-sm text-foreground truncate">{title}</span>
        </div>
        {totalValue !== undefined && (
          <span className="font-semibold text-sm font-mono tabular-nums text-foreground whitespace-nowrap ml-4">
            {totalIsCurrency ? formatCurrency(totalValue) : formatNumber(totalValue)}
          </span>
        )}
      </button>
      {open && (
        <div className="px-4 pb-3 border-t border-border bg-background/50">
          {children}
        </div>
      )}
    </div>
  );
}

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function MonthPicker({ month, year, onChange }: {
  month: number; year: number;
  onChange: (month: number, year: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(year);
  const now = new Date();
  const nowMonth = now.getMonth() + 1;
  const nowYear = now.getFullYear();

  useEffect(() => { setViewYear(year); }, [year]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className={cn(
          "flex items-center gap-2 h-9 px-3 rounded-md border border-border bg-card text-foreground text-sm",
          "hover:bg-muted/50 transition-colors w-full lg:min-w-[160px] lg:w-auto justify-between"
        )}>
          <CalendarIcon className="w-4 h-4 text-muted-foreground shrink-0" />
          <span>{MONTH_FULL[month - 1]} {year}</span>
          <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[260px] p-3" align="start">
        <div className="flex items-center justify-between mb-3">
          <button onClick={() => setViewYear(viewYear - 1)} className="p-1 rounded hover:bg-muted transition-colors">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-semibold text-sm">{viewYear}</span>
          <button onClick={() => setViewYear(viewYear + 1)} className="p-1 rounded hover:bg-muted transition-colors">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
          {MONTH_LABELS.map((label, i) => {
            const m = i + 1;
            const isSelected = m === month && viewYear === year;
            const isCurrent = m === nowMonth && viewYear === nowYear;
            return (
              <button
                key={m}
                onClick={() => { onChange(m, viewYear); setOpen(false); }}
                className={cn(
                  "py-1.5 rounded text-sm transition-colors",
                  isSelected
                    ? "bg-primary text-primary-foreground font-semibold"
                    : isCurrent
                      ? "border border-primary text-primary font-medium hover:bg-primary/10"
                      : "hover:bg-muted text-foreground"
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between mt-3 pt-2 border-t border-border">
          <button
            onClick={() => { onChange(1, nowYear); setOpen(false); }}
            className="text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            Clear
          </button>
          <button
            onClick={() => { onChange(nowMonth, nowYear); setOpen(false); }}
            className="text-xs text-primary font-medium hover:underline"
          >
            This month
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

const QUARTER_LABELS = ["Q1 (Jan–Mar)", "Q2 (Apr–Jun)", "Q3 (Jul–Sep)", "Q4 (Oct–Dec)"];
const QUARTER_SHORT = ["Q1", "Q2", "Q3", "Q4"];

function QuarterPicker({ quarter, year, onChange }: {
  quarter: number; year: number;
  onChange: (quarter: number, year: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(year);
  const now = new Date();
  const nowQ = Math.ceil((now.getMonth() + 1) / 3);
  const nowYear = now.getFullYear();

  useEffect(() => { setViewYear(year); }, [year]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className={cn(
          "flex items-center gap-2 h-9 px-3 rounded-md border border-border bg-card text-foreground text-sm",
          "hover:bg-muted/50 transition-colors w-full lg:min-w-[160px] lg:w-auto justify-between"
        )}>
          <CalendarIcon className="w-4 h-4 text-muted-foreground shrink-0" />
          <span>{QUARTER_SHORT[quarter - 1]} {year}</span>
          <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[260px] p-3" align="start">
        <div className="flex items-center justify-between mb-3">
          <button onClick={() => setViewYear(viewYear - 1)} className="p-1 rounded hover:bg-muted transition-colors">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-semibold text-sm">{viewYear}</span>
          <button onClick={() => setViewYear(viewYear + 1)} className="p-1 rounded hover:bg-muted transition-colors">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {QUARTER_LABELS.map((label, i) => {
            const q = i + 1;
            const isSelected = q === quarter && viewYear === year;
            const isCurrent = q === nowQ && viewYear === nowYear;
            return (
              <button
                key={q}
                onClick={() => { onChange(q, viewYear); setOpen(false); }}
                className={cn(
                  "py-2 px-2 rounded text-sm transition-colors",
                  isSelected
                    ? "bg-primary text-primary-foreground font-semibold"
                    : isCurrent
                      ? "border border-primary text-primary font-medium hover:bg-primary/10"
                      : "hover:bg-muted text-foreground"
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between mt-3 pt-2 border-t border-border">
          <button
            onClick={() => { onChange(1, nowYear); setOpen(false); }}
            className="text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            Clear
          </button>
          <button
            onClick={() => { onChange(nowQ, nowYear); setOpen(false); }}
            className="text-xs text-primary font-medium hover:underline"
          >
            This quarter
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export default function TotalsPage() {
  const [individualRoute, individualParams] = useRoute("/admin/cars/:id/totals");
  const [allCarsRoute] = useRoute("/admin/totals/all");
  const [standaloneTotalsRoute] = useRoute("/admin/totals");
  const [, setLocation] = useLocation();

  const isStandalonePage = !!standaloneTotalsRoute;
  const urlCarId = individualParams?.id ? parseInt(individualParams.id, 10) : null;

  const { data: authData } = useQuery<{
    user?: { isAdmin?: boolean; isClient?: boolean };
  }>({
    queryKey: ["/api/auth/me"],
    queryFn: authMeQueryFn,
    retry: false,
  });
  const isClient = authData?.user?.isClient === true;
  const isAdmin = authData?.user?.isAdmin === true;

  const now = new Date();
  const nowYear = now.getFullYear();
  const nowMonth = now.getMonth() + 1;
  const nowQuarter = Math.ceil(nowMonth / 3);

  // Preserve the report period when opening a source citation from AI Hub.
  const reportQuery = new URLSearchParams(useSearch());
  const linkYear = Number(reportQuery.get("from"));
  const linkFrom = Number(reportQuery.get("fromMonth")), linkTo = Number(reportQuery.get("toMonth"));
  const linkedMonthRange = reportQuery.get("filter") === "Month" && reportQuery.get("from") === reportQuery.get("to")
    && Number.isInteger(linkYear) && linkYear >= 2000 && linkYear <= nowYear
    && Number.isInteger(linkFrom) && Number.isInteger(linkTo) && linkFrom >= 1 && linkTo <= 12 && linkFrom <= linkTo;
  const [filterType, setFilterType] = useState<string>(linkedMonthRange ? "Month" : "Year");
  const [fromYear, setFromYear] = useState<string>(nowYear.toString());
  const [toYear, setToYear] = useState<string>(nowYear.toString());
  // Month mode: "from" month → "to" month (defaults to now)
  const [pickedMonth, setPickedMonth] = useState<number>(linkedMonthRange ? linkFrom : nowMonth);
  const [pickedMonthYear, setPickedMonthYear] = useState<number>(linkedMonthRange ? linkYear : nowYear);
  const [pickedToMonth, setPickedToMonth] = useState<number>(linkedMonthRange ? linkTo : nowMonth);
  const [pickedToMonthYear, setPickedToMonthYear] = useState<number>(linkedMonthRange ? linkYear : nowYear);
  // Quarter mode: "from" quarter → "to" quarter (defaults to now)
  const [pickedQuarter, setPickedQuarter] = useState<number>(nowQuarter);
  const [pickedQuarterYear, setPickedQuarterYear] = useState<number>(nowYear);
  const [pickedToQuarter, setPickedToQuarter] = useState<number>(nowQuarter);
  const [pickedToQuarterYear, setPickedToQuarterYear] = useState<number>(nowYear);

  // Keep from ≤ to: picking a "from" after "to" (or a "to" before "from")
  // moves the other end along, so the range never comes back empty.
  const setMonthFrom = (m: number, y: number) => {
    setPickedMonth(m); setPickedMonthYear(y);
    if (y * 12 + m > pickedToMonthYear * 12 + pickedToMonth) { setPickedToMonth(m); setPickedToMonthYear(y); }
  };
  const setMonthTo = (m: number, y: number) => {
    setPickedToMonth(m); setPickedToMonthYear(y);
    if (y * 12 + m < pickedMonthYear * 12 + pickedMonth) { setPickedMonth(m); setPickedMonthYear(y); }
  };
  const setQuarterFrom = (q: number, y: number) => {
    setPickedQuarter(q); setPickedQuarterYear(y);
    if (y * 4 + q > pickedToQuarterYear * 4 + pickedToQuarter) { setPickedToQuarter(q); setPickedToQuarterYear(y); }
  };
  const setQuarterTo = (q: number, y: number) => {
    setPickedToQuarter(q); setPickedToQuarterYear(y);
    if (y * 4 + q < pickedQuarterYear * 4 + pickedQuarter) { setPickedQuarter(q); setPickedQuarterYear(y); }
  };

  const [selectedCarId, setSelectedCarId] = useState<number | null>(null);

  // Compute the effective from/to values sent to the API based on filter type
  const effectiveFilters = (() => {
    if (filterType === "Month") {
      return {
        filterType: "Month",
        fromYear: pickedMonthYear.toString(),
        toYear: pickedToMonthYear.toString(),
        fromMonth: pickedMonth.toString(),
        toMonth: pickedToMonth.toString(),
      };
    }
    if (filterType === "Quarter") {
      const qStartMonth = (pickedQuarter - 1) * 3 + 1;
      const qEndMonth = pickedToQuarter * 3;
      return {
        filterType: "Quarter",
        fromYear: pickedQuarterYear.toString(),
        toYear: pickedToQuarterYear.toString(),
        fromMonth: qStartMonth.toString(),
        toMonth: qEndMonth.toString(),
      };
    }
    // Year mode
    return {
      filterType: "Year",
      fromYear,
      toYear,
      fromMonth: "1",
      toMonth: "12",
    };
  })();

  // Debounce filter values so rapid dropdown changes don't fire many requests
  const [debouncedFilters, setDebouncedFilters] = useState(effectiveFilters);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    debounceRef.current = setTimeout(() => {
      setDebouncedFilters(effectiveFilters);
    }, 350);
    return () => clearTimeout(debounceRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterType, fromYear, toYear, pickedMonth, pickedMonthYear, pickedToMonth, pickedToMonthYear, pickedQuarter, pickedQuarterYear, pickedToQuarter, pickedToQuarterYear]);

  const isAllCarsReport = !!allCarsRoute || (isStandalonePage && selectedCarId === null);
  const carId = urlCarId || (isStandalonePage ? selectedCarId : null);

  const { data: carsListData } = useQuery<{ data: Array<{ id: number; makeModel: string; vin: string; licensePlate: string | null }> }>({
    queryKey: ["/api/cars", "totals-car-selector"],
    queryFn: async () => {
      return api.get("/api/cars?status=ACTIVE&limit=500", {
        fallbackMessage: "Failed to fetch cars",
      });
    },
    enabled: isStandalonePage,
    staleTime: 1000 * 60 * 5,
  });
  const carsList = carsListData?.data || [];

  const { data, isLoading, error } = useQuery<{ success: boolean; data: CarDetail }>({
    queryKey: ["/api/cars", carId],
    queryFn: async () => {
      if (!carId) throw new Error("Invalid car ID");
      return api.get(`/api/cars/${carId}`, {
        fallbackMessage: "Failed to fetch car",
      });
    },
    enabled: !!carId && !isAllCarsReport,
    retry: false,
  });
  const car: CarDetail | undefined = data?.data;

  const { data: onboardingData } = useQuery<{ success: boolean; data: any }>({
    queryKey: ["/api/onboarding/vin", car?.vin, "onboarding"],
    queryFn: async () => {
      if (!car?.vin) throw new Error("No VIN");
      const response = await fetch(buildApiUrl(`/api/onboarding/vin/${encodeURIComponent(car.vin)}`), { credentials: "include" });
      if (!response.ok) {
        if (response.status === 404) return { success: false, data: null };
        throw new Error("Failed to fetch onboarding");
      }
      return response.json();
    },
    enabled: !!car?.vin,
    retry: false,
  });
  const onboarding = onboardingData?.success ? onboardingData?.data : null;

  const { data: totalsData, isLoading: totalsLoading, isFetching: totalsFetching } = useQuery<{ success: boolean; data: any }>({
    queryKey: isAllCarsReport
      ? ["/api/cars/totals/all", debouncedFilters.filterType, debouncedFilters.fromYear, debouncedFilters.toYear, debouncedFilters.fromMonth, debouncedFilters.toMonth]
      : ["/api/cars", carId, "totals", debouncedFilters.filterType, debouncedFilters.fromYear, debouncedFilters.toYear, debouncedFilters.fromMonth, debouncedFilters.toMonth],
    queryFn: async () => {
      const params = new URLSearchParams({
        filter: debouncedFilters.filterType,
        from: debouncedFilters.fromYear,
        to: debouncedFilters.toYear,
        fromMonth: debouncedFilters.fromMonth,
        toMonth: debouncedFilters.toMonth,
      });
      const url = isAllCarsReport
        ? buildApiUrl(`/api/cars/totals/all?${params.toString()}`)
        : buildApiUrl(`/api/cars/${carId}/totals?${params.toString()}`);
      const response = await fetch(url, { credentials: "include" });
      if (!response.ok) throw new Error("Failed to fetch totals");
      return response.json();
    },
    enabled: isAllCarsReport || !!carId,
    retry: false,
    staleTime: 1000 * 60 * 2,
    placeholderData: keepPreviousData,
  });
  const totals = totalsData?.data || null;

  if ((isLoading || totalsLoading) && !isAllCarsReport && !isStandalonePage) {
    return <AdminLayout><CarDetailSkeleton /></AdminLayout>;
  }

  if (!isAllCarsReport && !isStandalonePage && (error || !car)) {
    return (
      <AdminLayout>
        <div className="flex flex-col items-center justify-center h-full">
          <p className="text-red-700">Failed to load car details</p>
          <button onClick={() => setLocation("/admin/cars")} className="mt-4 text-blue-700 hover:underline">
            Back to Cars
          </button>
        </div>
      </AdminLayout>
    );
  }

  const carName = car ? (car.makeModel || `${car.year || ""} ${car.vin}`.trim()) : "";
  const ownerName = car?.owner ? `${car.owner.firstName} ${car.owner.lastName}` : "N/A";
  const fuelType = onboarding?.fuelType || car?.fuelType || "N/A";
  const tireSize = onboarding?.tireSize || car?.tireSize || "N/A";
  const oilType = onboarding?.oilType || car?.oilType || "N/A";

  return (
    <AdminLayout>
      <div className="flex flex-col h-full overflow-y-auto overflow-x-hidden">
        {/* Page Header */}
        <div className="mb-4">
          {!isAllCarsReport && !isStandalonePage && (
            <button
              onClick={() => isClient ? setLocation("/dashboard") : setLocation(`/admin/view-car/${carId}`)}
              className="text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1 mb-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to View Car</span>
            </button>
          )}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold text-primary leading-tight">
                {isStandalonePage ? "Totals" : isAllCarsReport ? "All Cars Report - Totals" : "Individual Car Report - Totals"}
              </h1>
              {isStandalonePage && (
                <p className="text-sm text-muted-foreground mt-0.5">
                  {selectedCarId === null
                    ? "Aggregated totals for all active cars"
                    : `Showing totals for: ${car?.makeModel || "selected car"}`}
                </p>
              )}
              {!isStandalonePage && !isAllCarsReport && car && (
                <p className="text-sm text-muted-foreground mt-0.5">Car: {car.makeModel}</p>
              )}
            </div>
            <Button variant="outline" className="bg-card border-border text-foreground hover:bg-muted flex items-center gap-2 w-full sm:w-auto">
              <Download className="w-4 h-4" />
              Export
            </Button>
          </div>
        </div>

        {/* Car Selector (standalone page) */}
        {isStandalonePage && (
          <div className="bg-card border border-border rounded-lg p-4 mb-4">
            <label className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-1.5 block">Car</label>
            <Select
              value={selectedCarId === null ? "all" : selectedCarId.toString()}
              onValueChange={(val) => setSelectedCarId(val === "all" ? null : parseInt(val, 10))}
            >
              <SelectTrigger className="bg-card border-border text-foreground max-w-md">
                <SelectValue placeholder="All Cars" />
              </SelectTrigger>
              <SelectContent className="bg-card border-border text-foreground max-h-[300px]">
                <SelectItem value="all">All Cars (Aggregated)</SelectItem>
                {carsList.map((c) => (
                  <SelectItem searchKeywords={optionKeywords(c)} key={c.id} value={c.id.toString()}>
                    {c.makeModel}{c.licensePlate ? ` — #${c.licensePlate}` : ""}{c.vin ? ` (${c.vin.slice(-6)})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {/* Car & Owner Info */}
        {!isAllCarsReport && car && (
          <div className="bg-card border border-border rounded-lg p-4 sm:p-5 mb-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4">
              <div>
                <h3 className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wide">Car Information</h3>
                <div className="space-y-1 text-sm">
                  <div><span className="text-muted-foreground">Name: </span><span className="text-foreground">{carName}</span></div>
                  <div><span className="text-muted-foreground">VIN: </span><span className="text-foreground font-mono text-xs">{car.vin}</span></div>
                  <div><span className="text-muted-foreground">Plate: </span><span className="text-foreground">{car.licensePlate || "N/A"}</span></div>
                </div>
              </div>
              <div>
                <h3 className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wide">Owner Information</h3>
                <div className="space-y-1 text-sm">
                  <div>
                    <span className="text-muted-foreground">Name: </span>
                    {car.clientId ? (
                      <button onClick={() => setLocation(`/admin/clients/${car.clientId}`)} className="text-[#B8860B] hover:underline font-semibold">
                        {ownerName}
                      </button>
                    ) : (
                      <span className="text-foreground">{ownerName}</span>
                    )}
                  </div>
                  <div><span className="text-muted-foreground">Phone: </span><span className="text-foreground">{car.owner?.phone || "N/A"}</span></div>
                  <div><span className="text-muted-foreground">Email: </span><span className="text-foreground break-all">{car.owner?.email || "N/A"}</span></div>
                </div>
              </div>
              <div>
                <h3 className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wide">Specifications</h3>
                <div className="space-y-1 text-sm">
                  <div><span className="text-muted-foreground">Fuel: </span><span className="text-foreground">{fuelType}</span></div>
                  <div><span className="text-muted-foreground">Tires: </span><span className="text-foreground">{tireSize}</span></div>
                  <div><span className="text-muted-foreground">Oil: </span><span className="text-foreground">{oilType}</span></div>
                </div>
              </div>
              <div>
                <h3 className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wide">Turo Links</h3>
                <div className="space-y-1 text-sm">
                  {car.turoLink && (
                    <a href={car.turoLink} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline flex items-center gap-1">
                      Turo Link <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {car.adminTuroLink && (
                    <a href={car.adminTuroLink} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline flex items-center gap-1">
                      Admin Turo Link <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {!car.turoLink && !car.adminTuroLink && <span className="text-muted-foreground">N/A</span>}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="bg-card border border-border rounded-lg p-4 mb-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-end gap-3">
            <div className="col-span-full sm:col-auto">
              <label className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-1.5 block">Filter</label>
              <Select value={filterType} onValueChange={setFilterType}>
                <SelectTrigger className="bg-card border-border text-foreground w-full lg:w-[130px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-card border-border text-foreground">
                  <SelectItem value="Year">Year</SelectItem>
                  <SelectItem value="Month">Month</SelectItem>
                  <SelectItem value="Quarter">Quarter</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Year mode: From Year / To Year */}
            {filterType === "Year" && (
              <>
                <div>
                  <label className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-1.5 block">From Year</label>
                  <Select value={fromYear} onValueChange={setFromYear}>
                    <SelectTrigger className="bg-card border-border text-foreground w-full lg:w-[100px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-card border-border text-foreground">
                      {Array.from({ length: 10 }, (_, i) => nowYear - i).map((y) => (
                        <SelectItem searchKeywords={optionKeywords(y)} key={y} value={y.toString()}>{y}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-1.5 block">To Year</label>
                  <Select value={toYear} onValueChange={setToYear}>
                    <SelectTrigger className="bg-card border-border text-foreground w-full lg:w-[100px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-card border-border text-foreground">
                      {Array.from({ length: 10 }, (_, i) => nowYear - i).map((y) => (
                        <SelectItem searchKeywords={optionKeywords(y)} key={y} value={y.toString()}>{y}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}

            {/* Month mode: From month → To month */}
            {filterType === "Month" && (
              <>
                <div>
                  <label className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-1.5 block">Month</label>
                  <MonthPicker
                    month={pickedMonth}
                    year={pickedMonthYear}
                    onChange={setMonthFrom}
                  />
                </div>
                <div className="hidden lg:flex items-end h-9">
                  <span className="text-sm text-muted-foreground px-2">→</span>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-1.5 block">To</label>
                  <MonthPicker
                    month={pickedToMonth}
                    year={pickedToMonthYear}
                    onChange={setMonthTo}
                  />
                </div>
              </>
            )}

            {/* Quarter mode: From quarter → To quarter */}
            {filterType === "Quarter" && (
              <>
                <div>
                  <label className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-1.5 block">Quarter</label>
                  <QuarterPicker
                    quarter={pickedQuarter}
                    year={pickedQuarterYear}
                    onChange={setQuarterFrom}
                  />
                </div>
                <div className="hidden lg:flex items-end h-9">
                  <span className="text-sm text-muted-foreground px-2">→</span>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-1.5 block">To</label>
                  <QuarterPicker
                    quarter={pickedToQuarter}
                    year={pickedToQuarterYear}
                    onChange={setQuarterTo}
                  />
                </div>
              </>
            )}
          </div>

          {/* Range description */}
          <div className="mt-2 text-xs text-muted-foreground">
            {filterType === "Year" && (
              fromYear === toYear
                ? <span>Showing all months of {fromYear}</span>
                : <span>Showing Jan {fromYear} — Dec {toYear}</span>
            )}
            {filterType === "Month" && (
              <span>
                Showing {MONTH_FULL[pickedMonth - 1]} {pickedMonthYear} — {MONTH_FULL[pickedToMonth - 1]} {pickedToMonthYear}
                {` (${(() => {
                  const totalMonths = (pickedToMonthYear - pickedMonthYear) * 12 + (pickedToMonth - pickedMonth) + 1;
                  return totalMonths === 1 ? "1 month" : `${totalMonths} months`;
                })()})`}
              </span>
            )}
            {filterType === "Quarter" && (
              <span>
                Showing {QUARTER_SHORT[pickedQuarter - 1]} {pickedQuarterYear} — {QUARTER_SHORT[pickedToQuarter - 1]} {pickedToQuarterYear}
              </span>
            )}
          </div>
        </div>

        {/* Loading state for totals — only full spinner on first load */}
        {totalsLoading && !totals && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-primary mr-2" />
            <span className="text-muted-foreground">Loading totals...</span>
          </div>
        )}

        {/* Totals Sections — show stale data with subtle refetch indicator */}
        {(totals || !totalsLoading) && (
          <div className="relative">
            {totalsFetching && totals && (
              <div className="absolute top-0 right-0 z-10 flex items-center gap-1.5 bg-card/90 backdrop-blur-sm px-3 py-1 rounded-bl-lg border-b border-l border-border">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                <span className="text-xs text-muted-foreground">Updating...</span>
              </div>
            )}
          </div>
        )}
        {(totals || (!totalsLoading && !totalsFetching)) && (
          <HideZeroRowsContext.Provider value={isClient}>
          <div className="space-y-2 pb-4">
            {/* 1. Car Management and Car Owner Split */}
            <Section
              title="EXPENSES — CAR MANAGEMENT & OWNER SPLIT"
              totalValue={(Number(totals?.carManagementSplit || 0) + Number(totals?.carOwnerSplit || 0))}
            >
              <TotalRow label="Car Management Split" value={totals?.carManagementSplit} />
              <TotalRow label="Car Owner Split" value={totals?.carOwnerSplit} />
            </Section>

            {/* 2. Income / Profit & Loss */}
            <Section
              title="INCOME / PROFIT & LOSS"
              totalValue={totals?.income?.totalProfit}
            >
              <TotalRow label="Income Car Rentals - Turo (Trip Income)" value={totals?.income?.rentalIncome} highlighted />
              {/* Income Shares (Cathy, 2026-11-26): already part of Trip Income,
                  carved out to show who keeps each piece. A–Z, as on I&E. */}
              <div className="px-2 pt-2 pb-1 text-xs font-semibold text-foreground">Income Shares</div>
              <TotalRow label="Income Car Seats" value={totals?.income?.childSeatIncome} indent />
              <TotalRow label="Income Coolers/Camp Chairs" value={totals?.income?.coolersIncome} indent />
              <TotalRow label="Income Delivery" value={totals?.income?.deliveryIncome} indent />
              <TotalRow label="Income Electric Prepaid" value={totals?.income?.electricPrepaidIncome} indent />
              <TotalRow label="Income Gas Prepaid" value={totals?.income?.gasPrepaidIncome} indent />
              <TotalRow label="Income Gas Prepaid (Owner Share)" value={totals?.income?.gasPrepaidOwnerIncome} indent />
              <TotalRow label="Income Guest Cancellation" value={totals?.income?.guestCancellationIncome} indent />
              <TotalRow label="Income Miles" value={totals?.income?.milesIncome} indent />
              <TotalRow label="Income Other Turo" value={totals?.income?.otherIncome} indent />
              <TotalRow label="Income Ski Racks" value={totals?.income?.skiRacksIncome} indent />
              <TotalRow label="Income Smoking Fines" value={totals?.income?.smokingFines} indent />
              <TotalRow label="Income Turo Claims & Insurance Payments" value={totals?.income?.incomeInsurance} indent />
              {/* Income Other Credit is not part of Trip Income (Cathy, 2026-11-26). */}
              <div className="px-2 pt-2 pb-1 text-xs font-semibold text-foreground">Owner Credit (not in Trip Income)</div>
              <TotalRow label="Income Other Credit" value={totals?.income?.otherCreditIncome} indent />
              {/* Reimbursed Income group, after the A–Z rows (Cathy, 2026-11-26). */}
              <div className="px-2 pt-2 pb-1 text-xs font-semibold text-foreground">Reimbursed Income</div>
              <TotalRow label="Income Gas Reimbursed" value={totals?.income?.gasReimbursementIncome} indent />
              <TotalRow label="Income EV On-Trip Charging Reimbursed" value={totals?.income?.onTripChargingIncome} indent />
              <TotalRow label="Income EV Post-Trip Charging Reimbursed" value={totals?.income?.postTripChargingIncome} indent />
              <TotalRow label="Negative Balance Carry Over" value={0} />
              <TotalRow label="Car Management Total Expenses" value={totals?.income?.carManagementTotalExpenses} separator bold />
              <TotalRow label="Car Owner Total Expenses" value={totals?.income?.carOwnerTotalExpenses} bold />
              <TotalRow label="Total Expenses" value={totals?.income?.totalExpenses} separator bold />
              <TotalRow label="Total Profit" value={totals?.income?.totalProfit} bold />
            </Section>

            {/* 2b. INCOME DISTRIBUTION (Cathy, 2026-11-25): each income row split
                between Car Management and the Car Owner, every car with its
                own % (backend incomeDistribution), before expenses. */}
            {(() => {
              const from = parseInt(debouncedFilters.fromYear, 10);
              const to = parseInt(debouncedFilters.toYear, 10);
              const years = Number.isFinite(from) && Number.isFinite(to) && to >= from
                ? Array.from({ length: to - from + 1 }, (_, i) => from + i)
                : [];
              const dist = totals?.incomeDistribution;
              const sideRows = (side: "mgmt" | "owner") =>
                DISTRIBUTION_ROWS.filter(
                  ({ field }) =>
                    field !== "tripIncome" &&
                    (field !== "gasPrepaidOwnerIncome" || years.some((y) => y >= 2026)) &&
                    years.some((y) => fleetShareNote(field, y, side) !== null),
                );
              const label = (side: "mgmt" | "owner", field: DistributionField, text: string) => {
                // The % is named only when the period is one year.
                if (years.length !== 1) return text;
                const note = fleetShareNote(field, years[0], side);
                if (!note) return text;
                return `${text} (${isAllCarsReport ? note : note.replace("each car's %", "car's %")})`;
              };
              const sideTotal = (side: "mgmt" | "owner") =>
                sideRows(side).reduce((sum, { field }) => sum + (Number(dist?.[side]?.[field]) || 0), 0);
              const block = (side: "mgmt" | "owner", heading: string, totalLabel: string) => (
                <>
                  <div className="pt-3 pb-1 px-2 text-xs font-semibold text-foreground">{heading}</div>
                  {sideRows(side).map(({ field, label: text }) => (
                    <TotalRow key={`${side}-${field}`} label={label(side, field, text)} value={dist?.[side]?.[field] ?? 0} indent />
                  ))}
                  <TotalRow label={totalLabel} value={sideTotal(side)} separator bold />
                </>
              );
              return (
                <Section title="INCOME DISTRIBUTION">
                  {block("mgmt", "Car Management Income", "Total Car Management Income")}
                  {block("owner", "Car Owner Income", "Total Car Owner Income")}
                  <p className="px-2 pt-2 text-xs text-muted-foreground">
                    Income only, before expenses. Each side lists the income rows it receives a share of. Trip income is
                    split in the Car Management and Car Owner Split.
                  </p>
                </Section>
              );
            })()}

            {/* 3. Operating Expenses — Direct Delivery */}
            <Section
              title="OPERATING EXPENSES (Direct Delivery)"
              totalValue={totals?.operatingExpensesDirect?.total}
            >
              {/* Retired rows: listed only when the period has money on them. */}
              {Number(totals?.operatingExpensesDirect?.laborCarCleaning) !== 0 && (
                <TotalRow label="Labor - Car Cleaning" value={totals?.operatingExpensesDirect?.laborCarCleaning} />
              )}
              <TotalRow label="Labor - Driver" value={totals?.operatingExpensesDirect?.laborDriver} />
              <TotalRow label="Parking Airport Reimbursed" value={totals?.operatingExpensesDirect?.parkingAirport} />
              <TotalRow label="Parking Airport Not Reimbursed" value={totals?.operatingExpensesDirect?.parkingAirportNotReimbursed} />
              {Number(totals?.operatingExpensesDirect?.parkingLot) !== 0 && (
                <TotalRow label="Parking - Lot" value={totals?.operatingExpensesDirect?.parkingLot} />
              )}
              <TotalRow label="Taxi/Uber/Lyft/Lime" value={totals?.operatingExpensesDirect?.taxiUberLyftLime} />
              <SubcategoryRows rows={totals?.operatingExpensesDirect?.subcategories} />
              <TotalRow label="Total Operating Expenses (Direct Delivery)" value={totals?.operatingExpensesDirect?.total} separator bold />
            </Section>

            {/* 4. Operating Expenses — COGS Per Vehicle */}
            <Section
              title="OPERATING EXPENSES (COGS — Per Vehicle)"
              totalValue={totals?.expenses?.totalOperatingExpenses}
            >
              <TotalRow label="Auto Body Shop / Wreck" value={totals?.expenses?.autoBodyShop} />
              <TotalRow label="Alignment" value={totals?.expenses?.alignment} />
              <TotalRow label="Battery" value={totals?.expenses?.battery} />
              <TotalRow label="Brakes" value={totals?.expenses?.brakes} />
              <TotalRow label="Car Payment" value={totals?.expenses?.carPayment} />
              <TotalRow label="Car Insurance" value={totals?.expenses?.carInsurance} />
              <TotalRow label="Car Seats" value={totals?.expenses?.carSeats} />
              <TotalRow label="Cleaning Supplies / Tools" value={totals?.expenses?.cleaningSupplies} />
              <TotalRow label="Emissions" value={totals?.expenses?.emissions} />
              <TotalRow label="GPS System" value={totals?.expenses?.gpsSystem} />
              <TotalRow label="Keys & Fob" value={totals?.expenses?.keysFob} />
              <TotalRow label="Labor - Cleaning" value={totals?.expenses?.laborDetailing} />
              <TotalRow label="License & Registration" value={totals?.expenses?.licenseRegistration} />
              <TotalRow label="Mechanic" value={totals?.expenses?.mechanic} />
              <TotalRow label="Oil/Lube" value={totals?.expenses?.oilLube} />
              <TotalRow label="Parts" value={totals?.expenses?.parts} />
              <TotalRow label="Ski Racks" value={totals?.expenses?.skiRacks} />
              <TotalRow label="Tickets & Tolls" value={totals?.expenses?.ticketsTolls} />
              <TotalRow label="Tire Air Station" value={totals?.expenses?.tiredAirStation} />
              <TotalRow label="Tires" value={totals?.expenses?.tires} />
              <TotalRow label="Towing / Impound Fees" value={totals?.expenses?.towingImpoundFees} />
              <TotalRow label="Uber/Lyft/Lime" value={totals?.expenses?.uberLyftLime} />
              <TotalRow label="Windshield" value={totals?.expenses?.windshield} />
              <TotalRow label="Wipers" value={totals?.expenses?.wipers} />
              <SubcategoryRows rows={totals?.expenses?.subcategories} />
              <TotalRow label="Total COGS (Per Vehicle)" value={totals?.expenses?.totalOperatingExpenses} separator bold />
            </Section>

            {/* 5. GLA Parking Fee & Labor Cleaning */}
            <Section
              title="GLA PARKING FEE & LABOR CLEANING"
              totalValue={totals?.gla?.total}
            >
              <TotalRow label="GLA Labor - Cleaning" value={totals?.gla?.laborCleaning} />
              <TotalRow label="GLA Parking Fee" value={totals?.gla?.parkingFee} />
              <SubcategoryRows rows={totals?.gla?.subcategories} />
              <TotalRow label="Total GLA Parking Fee & Labor Cleaning" value={totals?.gla?.total} separator bold />
            </Section>

            {/* 6. Office Support — only for all-cars view */}
            {isAllCarsReport && (
              <Section
                title="OPERATING EXPENSES (Office Support)"
                totalValue={totals?.operatingExpensesOffice?.total}
              >
                <TotalRow label="Accounting & Professional Fees" value={totals?.operatingExpensesOffice?.accountingProfessionalFees} />
                <TotalRow label="Advertising" value={totals?.operatingExpensesOffice?.advertizing} />
                <TotalRow label="Computer & Internet" value={totals?.operatingExpensesOffice?.computerInternet} />
                <TotalRow label="Delivery, Postage & Freight" value={totals?.operatingExpensesOffice?.deliveryPostageFreight} />
                <TotalRow label="Detail Shop Equipment" value={totals?.operatingExpensesOffice?.detailShopEquipment} />
                <TotalRow label="Dues & Subscription" value={totals?.operatingExpensesOffice?.duesSubscription} />
                <TotalRow label="EV Charges" value={totals?.operatingExpensesOffice?.evCharges} />
                <TotalRow label="Labor Outside & Staff Contractors" value={totals?.operatingExpensesOffice?.outsideStaffContractors} />
                <TotalRow label="Labor Selling Cars Commission" value={totals?.operatingExpensesOffice?.laborSellingCarsCommission} />
                <TotalRow label="Labor Staff Cleaning & Detailing" value={totals?.operatingExpensesOffice?.laborStaffCleaningDetailing} />
                <TotalRow label="Labor Staff Commissions" value={totals?.operatingExpensesOffice?.laborStaffCommissions} />
                <TotalRow label="Labor Staff Drivers" value={totals?.operatingExpensesOffice?.laborStaffDrivers} />
                <TotalRow label="Labor Staff Human Resources" value={totals?.operatingExpensesOffice?.laborHumanResources} />
                <TotalRow label="Labor Staff Inspection" value={totals?.operatingExpensesOffice?.laborStaffInspection} />
                <TotalRow label="Labor Staff Marketers" value={totals?.operatingExpensesOffice?.laborMarketing} />
                <TotalRow label="Labor Staff Sales" value={totals?.operatingExpensesOffice?.laborSales} />
                <TotalRow label="Labor Staff Software" value={totals?.operatingExpensesOffice?.laborSoftware} />
                <TotalRow label="Legal & Professional" value={totals?.operatingExpensesOffice?.legalProfessional} />
                <TotalRow label="Office Expense" value={totals?.operatingExpensesOffice?.officeExpense} />
                <TotalRow label="Equipment" value={totals?.operatingExpensesOffice?.equipment} />
                <TotalRow label="Staff Appreciation / Meal" value={totals?.operatingExpensesOffice?.staffAppreciationMeal} />
                <TotalRow label="Office Rent" value={totals?.operatingExpensesOffice?.officeRent} />
                <TotalRow label="Parking & Garage" value={totals?.operatingExpensesOffice?.parknJetBooth} />
                <TotalRow label="Printing" value={totals?.operatingExpensesOffice?.printing} />
                <TotalRow label="Referral" value={totals?.operatingExpensesOffice?.referral} />
                <TotalRow label="Repairs & Maintenance" value={totals?.operatingExpensesOffice?.repairsMaintenance} />
                <TotalRow label="Security Cameras" value={totals?.operatingExpensesOffice?.securityCameras} />
                <TotalRow label="Supplies & Materials" value={totals?.operatingExpensesOffice?.suppliesMaterials} />
                <TotalRow label="Taxes & License" value={totals?.operatingExpensesOffice?.taxesLicense} />
                <TotalRow label="Telephone" value={totals?.operatingExpensesOffice?.telephone} />
                <TotalRow label="Payroll Taxes" value={totals?.operatingExpensesOffice?.payrollTaxes} />
                <TotalRow label="Detail Shop Chemicals" value={totals?.operatingExpensesOffice?.detailShopChemicals} />
                <TotalRow label="Storage Unit" value={totals?.operatingExpensesOffice?.storageUnit} />
                <TotalRow label="Utilities" value={totals?.operatingExpensesOffice?.utilities} />
                <TotalRow label="Furniture" value={totals?.operatingExpensesOffice?.furniture} />
                <TotalRow label="Total Office Support" value={totals?.operatingExpensesOffice?.total} separator bold />
              </Section>
            )}

            {/* 7. Reimbursed Bills — GLA-internal, hidden from clients
                (and from View as Client) so the client-facing Totals page
                matches Earnings. */}
            {isAdmin && (
            <Section
              title="REIMBURSED & NON-REIMBURSED BILLS"
              totalValue={totals?.reimbursedBills?.total}
            >
              {/* GLA / Co-Host Expenses sub-headings (Cathy, 2026-11-26). */}
              <div className="px-2 pt-2 pb-1 text-xs font-semibold text-foreground">{GLA_EXPENSES_HEADING}</div>
              <TotalRow label="Expenses Electric - Reimbursed" value={totals?.reimbursedBills?.electricReimbursed} />
              <TotalRow label="Expenses Electric - Not Reimbursed" value={totals?.reimbursedBills?.electricNotReimbursed} />
              <TotalRow label="Expenses Gas – Charged to Guest" value={totals?.reimbursedBills?.gasReimbursed} />
              <TotalRow label="Expenses Gas – Not Charged to Guest" value={totals?.reimbursedBills?.gasNotReimbursed} />
              <TotalRow label="Expenses Gas - Service Run" value={totals?.reimbursedBills?.gasServiceRun} />
              <TotalRow label="Expenses Parking Airport" value={totals?.reimbursedBills?.parkingAirport} />
              <TotalRow label="Expenses Uber/Lyft/Lime - Reimbursed" value={totals?.reimbursedBills?.uberLyftLimeReimbursed} />
              <TotalRow label="Expenses Uber/Lyft/Lime - Not Reimbursed" value={totals?.reimbursedBills?.uberLyftLimeNotReimbursed} />
              <TotalRow label="Expenses Towing/Impound Fees - Not Reimbursed" value={totals?.reimbursedBills?.towingImpoundFeesNotReimbursed} />
              <TotalRow label="Expenses Oil/Lube - Not Reimbursed" value={totals?.reimbursedBills?.oilLubeNotReimbursed} />
              <TotalRow label="Expenses Credit to Car Owner" value={totals?.reimbursedBills?.creditToCarOwner} />
              <SubcategoryRows rows={totals?.reimbursedBills?.subcategories?.filter((r: { name: string }) => !isCoHostExpenseName(r.name))} />
              {totals?.reimbursedBills?.subcategories?.some((r: { name: string }) => isCoHostExpenseName(r.name)) && (
                <div className="px-2 pt-2 pb-1 text-xs font-semibold text-foreground">{CO_HOST_EXPENSES_HEADING}</div>
              )}
              <SubcategoryRows rows={totals?.reimbursedBills?.subcategories?.filter((r: { name: string }) => isCoHostExpenseName(r.name))} />
              <TotalRow label="Total Reimbursed & Non-Reimbursed Bills" value={totals?.reimbursedBills?.total} separator bold />
            </Section>
            )}

            {/* 8. Vehicle History */}
            <Section
              title="VEHICLE HISTORY"
              totalIsCurrency={false}
            >
              <TotalRow label="Days Rented" value={totals?.history?.daysRented} isCurrency={false} />
              {!isClient && <TotalRow label="Cars Available" value={totals?.history?.carsAvailableForRent} isCurrency={false} />}
              <TotalRow label="Trips Taken" value={totals?.history?.tripsTaken} isCurrency={false} />
            </Section>
          </div>
          </HideZeroRowsContext.Provider>
        )}
      </div>
      <ClientPageLinks />
      <AdminPageLinks />
    </AdminLayout>
  );
}
