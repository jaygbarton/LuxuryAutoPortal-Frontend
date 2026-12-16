import {reportSectionId,reportSections} from '@/lib/report-navigation';
import { DISTRIBUTION_ROWS, distributeIncomeMonth, fleetShareNote, percentNote, type DistributionField } from "../utils/incomeDistribution";
import { rentalAveragePerKnownTrip, rentalMetric } from "@/lib/rentalReportMetrics";
import React, { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Plus,
  Pencil,
  Trash2,
  Sparkles,
  Link2,
} from "lucide-react";
import { useIncomeExpense } from "../context/IncomeExpenseContext";
import { notifyIncomeExpenseChanged } from "@/lib/incomeExpenseSync";
import EditableCell, { FORM_AWARE_CATEGORIES } from "./EditableCell";
import ReceiptViewerModal from "./ReceiptViewerModal";
import { cn } from "@/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { buildApiUrl } from "@/lib/queryClient";
import { api } from "@/lib/api";
import type { IncomeExpenseData } from "../types";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import {
  findStandardCategoryMatch,
  normalizeName,
} from "../utils/standardCategoryNames";
import { CO_HOST_EXPENSES_HEADING, GLA_EXPENSES_HEADING, isCoHostExpenseName } from "../utils/coHostExpenses";
import { ebitdaIncome, ebitdaExpenses, ebitdaPerCar,
  ebitdaPerCarForYear, ebitdaCarInsuranceIncome, ebitdaGpsIncome,
  ebitdaInvoiceMarkupIncome, ebitdaSplitPayments, averageCarsAvailable, parkingAirportNoReceipts,
  carEbitda, carEbitdaIncome, carEbitdaExpenses, type CarEbitdaInputs } from "../utils/ebitda";
import {
  useIsEmployeeView,
  isSectionAllowedForEmployee,
  isRowAllowedForEmployee,
} from "../utils/employeeView";
import {
  buildExpenseFormUrl,
  dynamicFieldValue,
  type ExpenseFormCategory,
} from "../utils/expenseFormLink";
import { computeOwnerSplit } from "@/lib/ownerSplit";
import { incomeShareNote, type IncomeShareField } from "../utils/incomeShareNotes";
import {
  computeAnnualSplitPercent,
  annualSplitPercentTooltip,
  type AnnualSplitPercentResult,
} from "@/lib/annualSplitPercent";
import { formatAmount } from "@/lib/formatAmount";

/** I&E category types that have a matching Expense Receipt form. parkingFeeLabor
 *  has no form submission target (the expense_form_submission table only accepts
 *  these three + income), so we don't offer a form link for it. */
const FORM_BACKED_CATEGORIES = new Set(["directDelivery", "cogs", "reimbursedBills"]);

interface IncomeExpenseTableProps {
  year: string;
  isFromRoute?: boolean; // True when accessed from individual car page (View Car → Income and Expense)
  showParkingAirportQB?: boolean; // True to show PARKING AIRPORT AVERAGE PER TRIP - QB section
  isAllCarsView?: boolean; // True when "All Cars" is selected
}

/** Rendered wherever a figure could not be computed. Never a number. */
const UNAVAILABLE_DASH = "\u2014";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

// Round a number to 2 decimals using PHP-style round-half-away-from-zero,
// matching GLA-V3's `number_format((float)$x, 2, ".", "")` used to store
// split amounts in the DB before they are re-fetched, summed, and displayed.
//
// IEEE-754 representation means values like 314.755 are actually held as
// 314.7549999999..., and both JS `Math.round` and `.toFixed(2)` then round
// DOWN to 314.75 even though PHP rounds UP to 314.76. Using `Number.EPSILON`
// (~2.22e-16) is useless at this magnitude because float precision near
// 31475 is only ~7e-12. We add a fixed 1e-9 nudge that is WAY below one cent
// (so it can't change values that aren't already on a half-cent boundary)
// but is large enough to clear float noise and push real ties upward.
//
// Applied to every monthly Car Management Split / Car Owner Split result so
// the per-month cell AND the yearly total match GLA-V3 to the cent.
const roundToPhp2Dp = (value: number): number => {
  if (!isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(value) * 100 + 1e-9)) / 100;
};

// ── Legacy I&E rows (pending client approval to remove) ─────────────────────
// Cathy asked to drop these standard rows from Direct Delivery / COGS /
// Reimbursed Bills but hasn't gotten client sign-off, so this is fully
// recoverable: flip SHOW_LEGACY_IE_ROWS back to `true` and they reappear
// exactly as before. The underlying DB columns are NEVER touched — values
// stay in the database. While hidden, these fields are also excluded from
// every total (section TOTAL rows AND the getTotal*ForMonth helpers that feed
// Car Management/Owner Split, Net Income, EBITDA) so the page stays
// internally consistent: visible rows always sum to the displayed total.
const SHOW_LEGACY_IE_ROWS = false;

// Fields hidden (and excluded from totals) when SHOW_LEGACY_IE_ROWS is false.
const LEGACY_HIDDEN_FIELDS: {
  directDelivery: string[];
  cogs: string[];
  reimbursedBills: string[];
} = {
  directDelivery: [],
  cogs: [],
  reimbursedBills: [],
};

// True when a given section/field is a legacy row that should currently be
// hidden + excluded from totals.
const isLegacyHidden = (
  section: keyof typeof LEGACY_HIDDEN_FIELDS,
  field: string,
): boolean =>
  !SHOW_LEGACY_IE_ROWS && (LEGACY_HIDDEN_FIELDS[section] || []).includes(field);

export default function IncomeExpenseTable({
  year,
  isFromRoute = false,
  showParkingAirportQB = false,
  isAllCarsView = false,
}: IncomeExpenseTableProps) {
  const [location] = useLocation();
  const isEmployeeView = useIsEmployeeView();
  // Employees get a fully read-only filtered view (no Add Subcategory / edit /
  // delete), regardless of which I&E route they're on.
  const isReadOnly =
    isEmployeeView || location.startsWith("/admin/income-expenses");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const {
    data,
    isLoading,
    monthModes,
    toggleMonthMode,
    isSavingMode,
    skiRacksOwner,
    toggleSkiRacksOwner,
    isSavingSkiRacksOwner,
    splitTypeByMonth,
    toggleSplitType,
    isSavingSplitType,
    dynamicSubcategories,
    addDynamicSubcategory,
    updateDynamicSubcategoryName,
    deleteDynamicSubcategory,
    updateDynamicSubcategoryValue,
    clearCategoryRow,
    isStandardRowHidden,
    hideStandardRow,
    unhideStandardRow,
    hiddenRows,
    setEditingCell,
    carId,
    isAllCars,
    getCategoryMonthFormTotal,
    getFormAmount,
    formAmounts,
    receiptViewer,
    closeReceipts,
    receiptViewerImages,
    isReceiptViewerLoading,
  } = useIncomeExpense();

  // Who gets each add-on income, for the year's formula (see incomeShareNotes).
  const shareNote = (field: IncomeShareField) =>
    incomeShareNote(field, parseInt(year, 10), monthModes);

  // ── Co-Hosting: tri-state ownership selector (drives the split formula) ──
  // Seeded from the I&E read (data.ownership); persisted via the
  // /api/income-expense/gla-owned endpoint. Admin/co-host view only.
  //  • 'gla'   → Managed/Owned by GLA      → Co-Host Split active (GLA formula)
  //  • 'other' → Owned by another person   → Co-Host Split active
  //  • 'none'  → nothing selected          → Co-Host Split DEACTIVATED (zero).
  //              Car Management/Owner Split still computes as normal.
  type Ownership = "none" | "gla" | "other";
  const seedOwnership = (d: any): Ownership => {
    const o = String(d?.ownership ?? "").trim();
    if (o === "gla" || o === "other" || o === "none") return o;
    // Back-compat: old payloads only had the boolean isGlaOwned.
    return d?.isGlaOwned ? "gla" : "none";
  };
  const [ownership, setOwnership] = useState<Ownership>(seedOwnership(data));
  const [savingGlaOwned, setSavingGlaOwned] = useState(false);
  React.useEffect(() => {
    setOwnership(seedOwnership(data));
  }, [(data as any)?.ownership, (data as any)?.isGlaOwned]);

  // ── Co-Hosting note (free-text, per-car). Shown next to the Ownership
  // selector; for co-hosting context only — does not affect any formula. ──
  const [coHostNote, setCoHostNote] = useState<string>(
    String((data as any)?.coHostNote ?? ""),
  );
  const [savingCoHostNote, setSavingCoHostNote] = useState(false);
  const lastSavedNote = React.useRef<string>(String((data as any)?.coHostNote ?? ""));
  React.useEffect(() => {
    const next = String((data as any)?.coHostNote ?? "");
    setCoHostNote(next);
    lastSavedNote.current = next;
  }, [(data as any)?.coHostNote]);
  const saveCoHostNote = async () => {
    if (isReadOnly || isAllCars) return;
    if (coHostNote === lastSavedNote.current) return; // no change
    const prev = lastSavedNote.current;
    setSavingCoHostNote(true);
    try {
      await api.post("/api/income-expense/cohost-note", { carId, note: coHostNote }, {
        fallbackMessage: "save failed",
      });
lastSavedNote.current = coHostNote;
    } catch {
      setCoHostNote(prev); // revert on failure
    } finally {
      setSavingCoHostNote(false);
    }
  };
  // GLA-owned drives the existing GLA-owned formula branch + per-month CH/MO
  // toggle; only the 'gla' selection counts as GLA-owned.
  const isGlaOwned = ownership === "gla";
  const handleSetOwnership = async (next: Ownership) => {
    if (isReadOnly || isAllCars) return;
    const prev = ownership;
    setOwnership(next); // optimistic
    setSavingGlaOwned(true);
    try {
      await api.post("/api/income-expense/gla-owned", { carId, ownership: next }, {
        fallbackMessage: "save failed",
      });
      // Ownership gates the MGMT / Owner / Co-Host splits the dashboard shows.
      queryClient.invalidateQueries({ queryKey: ["/api/income-expense/all-cars", year] });
      queryClient.invalidateQueries({ queryKey: ["/api/income-expense/car-performance", year] });
      notifyIncomeExpenseChanged();
} catch {
      setOwnership(prev); // revert on failure
    } finally {
      setSavingGlaOwned(false);
    }
  };

  // Fetch previous year December data for January calculation
  const previousYear = String(parseInt(year) - 1);
  const { data: previousYearData } = useQuery<{
    success: boolean;
    data: IncomeExpenseData;
  }>({
    queryKey: isAllCars
      ? ["/api/income-expense/all-cars", previousYear]
      : ["/api/income-expense", carId, previousYear],
    queryFn: async () => {
      const url = isAllCars
        ? buildApiUrl(`/api/income-expense/all-cars/${previousYear}`)
        : buildApiUrl(`/api/income-expense/${carId}/${previousYear}`);
      const response = await fetch(url, { credentials: "include" });
      if (!response.ok) {
        // If previous year data doesn't exist, return empty data
        return { success: true, data: null as any };
      }
      return response.json();
    },
    retry: false,
    enabled: (isAllCars || !!carId) && !!year, // Fetch if we have carId (or isAllCars) and year
  });

  const prevYearDecData = previousYearData?.data;

  // Fetch previous year's dynamic subcategories separately (they might not be in the main API response)
  const { data: prevYearDynamicSubcategories } = useQuery<{
    directDelivery: any[];
    cogs: any[];
    parkingFeeLabor: any[];
    reimbursedBills: any[];
  }>({
    queryKey: isAllCars
      ? ["/api/income-expense/dynamic-subcategories/all-cars", previousYear]
      : ["/api/income-expense/dynamic-subcategories", carId, previousYear],
    queryFn: async () => {
      if ((!isAllCars && !carId) || !previousYear)
        return {
          directDelivery: [],
          cogs: [],
          parkingFeeLabor: [],
          reimbursedBills: [],
        };

      const categories: Array<
        "directDelivery" | "cogs" | "parkingFeeLabor" | "reimbursedBills"
      > = ["directDelivery", "cogs", "parkingFeeLabor", "reimbursedBills"];

      const promises = categories.map(async (categoryType) => {
        try {
          const url = isAllCars
            ? buildApiUrl(
                `/api/income-expense/dynamic-subcategories/all-cars/${previousYear}/${categoryType}`,
              )
            : buildApiUrl(
                `/api/income-expense/dynamic-subcategories/${carId}/${previousYear}/${categoryType}`,
              );
          const response = await fetch(url, { credentials: "include" });
          if (response.ok) {
            const result = await response.json();
            return { categoryType, data: result.data || [] };
          }
          return { categoryType, data: [] };
        } catch (error) {
          console.error(
            `Error fetching previous year ${categoryType} subcategories:`,
            error,
          );
          return { categoryType, data: [] };
        }
      });

      const results = await Promise.all(promises);
      const subcategories: any = {
        directDelivery: [],
        cogs: [],
        parkingFeeLabor: [],
        reimbursedBills: [],
      };

      results.forEach(({ categoryType, data }) => {
        subcategories[categoryType] = data;
      });

      return subcategories;
    },
    retry: false,
    enabled: (isAllCars || !!carId) && !!year && !!previousYearData?.data, // Only fetch if we have previous year data
  });

  const [addSubcategoryModal, setAddSubcategoryModal] = useState<{
    open: boolean;
    categoryType: string;
    name: string;
    /** Set after a successful add for a form-backed category: the shareable
     *  receipt-form link for the brand-new sub-category, shown with a copy
     *  button so the user can hand it out right away. */
    createdLink?: { name: string; url: string } | null;
  }>({ open: false, categoryType: "", name: "", createdLink: null });

  const [editSubcategoryModal, setEditSubcategoryModal] = useState<{
    open: boolean;
    categoryType: string;
    metadataId: number;
    currentName: string;
    newName: string;
  }>({
    open: false,
    categoryType: "",
    metadataId: 0,
    currentName: "",
    newName: "",
  });

  const [expandedSections, setExpandedSections] = useState({
    coHostingSplit: true,
    managementOwner: true,
    incomeExpenses: true,
    incomeDistribution: true,
    directDelivery: true,
    cogs: true,
    parkingFeeLabor: true,
    reimbursedBills: true,
    officeSupport: false,
    incomeExpenseSummary: false,
    ebitda: false,
    infoBoxDelivery: true,
    infoBoxCogs: true,
    history: true,
    rentalValue: true,
    parkingAverageGLA: false,
    parkingAverageQB: false,
  });

  const requestedSection=new URLSearchParams(window.location.search).get('section');
  React.useEffect(()=>{
    if(requestedSection&&requestedSection in reportSections){
      setExpandedSections(previous=>({...previous,[requestedSection]:true}));
      const frame=requestAnimationFrame(()=>document.getElementById(`report-${requestedSection}`)?.scrollIntoView({block:'start'}));
      return ()=>cancelAnimationFrame(frame);
    }
  },[requestedSection,year,isLoading]);

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => ({
      ...prev,
      [section]: !prev[section as keyof typeof prev],
    }));
  };

  // ---- Edit / clear handlers for standard (fixed) category rows ----
  // Called by the ✏️ icon → focuses the first month's cell for editing.
  const handleEditRow = (
    category: string,
    field: string,
    firstValue: number,
  ) => {
    if (isReadOnly) return;
    setEditingCell({ category, field, month: 1, value: firstValue });
  };

  // Called by the 🗑️ icon → hides the standard sub-category row for this car.
  // The backend blocks hiding when the row has recorded data (409); we then
  // offer to clear the row's values so it can be hidden.
  const handleHideRow = async (
    category: string,
    field: string,
    label: string,
  ) => {
    if (isReadOnly) return;
    if (
      !window.confirm(
        `Hide the "${label}" sub-category for this car?\n\nYou can restore it later from "Show hidden sub-categories".`,
      )
    )
      return;
    try {
      await hideStandardRow(category, field);
    } catch (err: any) {
      if (err?.status === 409) {
        const formatted =
          err.totalValue != null
            ? new Intl.NumberFormat("en-US", {
                style: "currency",
                currency: "USD",
              }).format(err.totalValue)
            : "non-zero";
        const ok = window.confirm(
          `"${label}" has recorded data totaling ${formatted} this year.\n\nA sub-category with data can't be hidden. Reset all its monthly values to $0 and hide it now?`,
        );
        if (ok) {
          await clearCategoryRow(category, field);
          try {
            await hideStandardRow(category, field, true);
          } catch (e: any) {
            toast({
              title: "Hide failed",
              description: e?.message || "Failed to hide row",
              variant: "destructive",
            });
          }
        }
      }
    }
  };

  // Convenience factory: returns onEdit + onHide props for a standard
  // CategoryRow so each row doesn't need to repeat the full handler inline.
  // Only produces handlers when NOT in read-only mode.
  type AffordedSection =
    | "directDelivery"
    | "cogs"
    | "parkingFeeLabor"
    | "reimbursedBills";
  const rowActions = (
    section: AffordedSection,
    field: string,
    label: string,
  ) => ({
    hidden: isStandardRowHidden(section, field),
    onEdit: isReadOnly
      ? undefined
      : () =>
          handleEditRow(
            section,
            field,
            getMonthValue((data as any)[section], 1, field),
          ),
    onHide: isReadOnly ? undefined : () => handleHideRow(section, field, label),
  });

  // Humanize a camelCase field key for the "hidden sub-categories" restore
  // chips, e.g. "autoBodyShopWreck" → "Auto Body Shop Wreck".
  const humanizeField = (field: string): string =>
    field
      .replace(/([A-Z])/g, " $1")
      .replace(/^./, (c) => c.toUpperCase())
      .trim();

  // Renders a "Show hidden" toolbar entry for a section: one restore chip per
  // hidden standard row. Empty (renders nothing) when the section has none.
  const HiddenRowsRestore = ({ section }: { section: AffordedSection }) => {
    const fields: string[] = (hiddenRows as any)?.[section] || [];
    if (isReadOnly || fields.length === 0) return null;
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-muted-foreground">
          Hidden sub-categories:
        </span>
        {fields.map((field) => (
          <button
            key={field}
            onClick={() => unhideStandardRow(section, field)}
            className="flex items-center gap-1 text-xs text-[#B8860B] hover:text-[#9A7209] border border-[#B8860B]/40 rounded px-2 py-0.5 transition-colors"
            title="Restore this sub-category"
          >
            <Plus className="w-3 h-3" />
            {humanizeField(field)}
          </button>
        ))}
      </div>
    );
  };

  // ---- Duplicate cleanup helpers ----
  // Find dynamic subcategories whose names duplicate a standard row in the
  // same section (case- and punctuation-insensitive match).
  const getDuplicatesForSection = (categoryType: string): any[] => {
    const list = (dynamicSubcategories as any)?.[categoryType] || [];
    return list.filter(
      (s: any) => findStandardCategoryMatch(categoryType, s.name) != null,
    );
  };

  // ---- Orphaned approved form submissions ----
  // A `db_<id>` field on an APPROVED submission whose subcategory metadata row
  // was later deleted has no row to render into: the standard COGS rows key by
  // plain field names (carInsurance, …), and the dynamic-subcategory list no
  // longer contains the deleted id. Its amount still lands in the category
  // subtotal (getCategoryMonthFormTotal sums ALL approved form amounts), so the
  // grand totals look right but every visible row shows $0.00 — the money
  // "disappears" from the grid. This helper recovers those orphans directly
  // from the approved-form map (formAmounts) so they can be rendered as their
  // own rows. Returns [{ field, monthly: number[12], total }].
  const getOrphanFormRows = (
    categoryType: string,
  ): { field: string; monthly: number[]; total: number }[] => {
    if (!FORM_BACKED_CATEGORIES.has(categoryType)) return [];
    // Field ids that ARE rendered as dynamic subcategory rows.
    const renderedDynamicFields = new Set<string>(
      ((dynamicSubcategories as any)?.[categoryType] || []).map((s: any) =>
        dynamicFieldValue(s.id),
      ),
    );
    // Collect db_<id> fields present in the approved-form map for this category.
    const byField = new Map<string, number[]>();
    const prefix = `${categoryType}-`;
    for (const [key, entry] of Object.entries(formAmounts)) {
      if (!key.startsWith(prefix)) continue;
      // key = `${category}-${field}-${month}` — field may itself contain '-',
      // so split off the leading category and the trailing month explicitly.
      const rest = key.slice(prefix.length);
      const lastDash = rest.lastIndexOf("-");
      if (lastDash < 0) continue;
      const field = rest.slice(0, lastDash);
      const month = Number(rest.slice(lastDash + 1));
      if (!/^db_\d+$/i.test(field)) continue; // only dynamic-id fields orphan
      if (renderedDynamicFields.has(field)) continue; // has a real row already
      if (!month || month < 1 || month > 12) continue;
      const arr = byField.get(field) ?? Array(12).fill(0);
      arr[month - 1] += entry.amount;
      byField.set(field, arr);
    }
    return Array.from(byField.entries())
      .map(([field, monthly]) => ({
        field,
        monthly,
        total: monthly.reduce((s, v) => s + v, 0),
      }))
      .filter((r) => r.total !== 0)
      .sort((a, b) => a.field.localeCompare(b.field));
  };

  // Delete every dynamic subcategory in `categoryType` whose name matches a
  // standard row. The backend rejects deletion if a subcategory has a
  // non-zero total, so those failures are surfaced in the result toast.
  const cleanUpDuplicatesForSection = async (categoryType: string) => {
    const duplicates = getDuplicatesForSection(categoryType);
    if (duplicates.length === 0) {
      toast({
        title: "No duplicates found",
        description:
          "This section has no subcategories that duplicate standard rows.",
      });
      return;
    }

    const ok = window.confirm(
      `Delete ${duplicates.length} duplicate subcategor${duplicates.length === 1 ? "y" : "ies"} that match standard rows?\n\nNote: subcategories whose total isn't $0 cannot be deleted — those will be skipped.`,
    );
    if (!ok) return;

    let deletedCount = 0;
    const failed: { name: string; reason: string }[] = [];

    for (const subcat of duplicates) {
      try {
        await deleteDynamicSubcategory(categoryType, subcat.id);
        deletedCount++;
      } catch (err: any) {
        failed.push({
          name: subcat.name,
          reason: err?.message || "Unknown error",
        });
      }
    }

    if (failed.length === 0) {
      toast({
        title: "Duplicates removed",
        description: `Deleted ${deletedCount} duplicate subcategor${deletedCount === 1 ? "y" : "ies"}.`,
      });
    } else {
      toast({
        title: `Removed ${deletedCount} of ${duplicates.length} duplicates`,
        description: `${failed.length} could not be deleted (their total isn't $0).`,
        variant:
          failed.length === duplicates.length ? "destructive" : undefined,
      });
    }
  };

  // Delete a dynamic subcategory with a force-delete fallback.
  // If the backend returns 409 (non-zero total), prompt the admin to force-delete.
  const handleDeleteSubcategory = async (categoryType: string, subcatId: number, subcatName: string) => {
    if (!confirm(`Are you sure you want to delete "${subcatName}"?`)) return;
    try {
      await deleteDynamicSubcategory(categoryType, subcatId);
    } catch (err: any) {
      if (err?.status === 409) {
        const formatted = err.totalValue != null
          ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(err.totalValue)
          : "non-zero";
        const ok = confirm(
          `"${subcatName}" has a total of ${formatted} across all cars.\n\nThis may be from a bad import. Force-delete anyway? This will permanently remove it and all its values from every car.`
        );
        if (ok) {
          try {
            await deleteDynamicSubcategory(categoryType, subcatId, true);
          } catch (e: any) {
            toast({ title: "Delete failed", description: e.message || "Failed to force-delete subcategory", variant: "destructive" });
          }
        }
      }
    }
  };

  // Helper to get value by month - checks if data exists and returns actual value or 0
  const getMonthValue = (arr: any[], month: number, field: string): number => {
    if (!arr || !Array.isArray(arr)) return 0;
    const item = arr.find((x) => x && x.month === month);
    if (!item) return 0;
    const value = item[field];
    // Check if value exists (not null, not undefined)
    if (value === null || value === undefined) return 0;
    const numValue = Number(value);
    return isNaN(numValue) ? 0 : numValue;
  };

  // A month's trip count, null when it is unknown (needs review). getMonthValue
  // would read that as 0 trips, which counts the month's money in an average
  // with no trips to divide it by.
  const monthTrips = (month: number): number | null =>
    rentalMetric(data.history?.find((row) => row && row.month === month)?.tripsTaken);

  // Reimbursed Parking Airport as the row above shows it (manual + approved
  // form amount). The GLA average section must read the same number, or it
  // drops to $0 for every month entered through the receipt form.
  const getParkingAirportForMonth = (month: number): number =>
    getMonthValue(data.reimbursedBills, month, "parkingAirport") +
    getFormAmount("reimbursedBills", "parkingAirport", month);

  // INFO BOX – Direct Delivery (summary only), All Cars (Cathy, 2026-12-16).
  // Same rows as the INFO BOX on the Golden Master Sheet's EBITDASoftware tab.
  // Every figure is already counted above; nothing here feeds a total or the
  // EBITDA.
  const ddField = (field: string, month: number): number =>
    getMonthValue(data.directDelivery, month, field) +
    getFormAmount("directDelivery", field, month);
  const getInfoLaborDeliveryForMonth = (month: number): number =>
    ddField("laborDelivery", month);
  // Direct Delivery parking + Reimburse bills › Expenses Parking Airport.
  const getInfoParkingAirportForMonth = (month: number): number =>
    ddField("parkingAirport", month) +
    ddField("parkingAirportNotReimbursed", month) +
    getParkingAirportForMonth(month);
  // Direct Delivery Uber/Lyft/Lime + both Uber/Lyft/Lime rows in Reimburse bills.
  const getInfoUberForMonth = (month: number): number =>
    ddField("uberLyftLime", month) +
    getMonthValue(data.reimbursedBills, month, "uberLyftLimeReimbursed") +
    getFormAmount("reimbursedBills", "uberLyftLimeReimbursed", month) +
    getMonthValue(data.reimbursedBills, month, "uberLyftLimeNotReimbursed") +
    getFormAmount("reimbursedBills", "uberLyftLimeNotReimbursed", month);
  // Total delivery receipts on cars = TOTAL OPERATING EXPENSE (Direct
  // Delivery) + the airport parking and Uber/Lyft/Lime receipts in Reimburse
  // and Non-Reimburse Bills.
  const getInfoDeliveryReceiptsForMonth = (month: number): number =>
    getTotalDirectDeliveryForMonth(month) +
    getParkingAirportForMonth(month) +
    (getInfoUberForMonth(month) - ddField("uberLyftLime", month));
  // The rest of Direct Delivery (gas receipts and any other row), so the
  // box's lines add up to its total.
  const getInfoGasAndOtherForMonth = (month: number): number =>
    getInfoDeliveryReceiptsForMonth(month) -
    getInfoLaborDeliveryForMonth(month) -
    getInfoParkingAirportForMonth(month) -
    getInfoUberForMonth(month);
  // Driver pay = Office Support › Labor Staff Drivers, as that row shows it.
  const getInfoDriverPayForMonth = (month: number): number =>
    getMonthValue(data.officeSupport, month, "laborStaffDrivers") +
    getFormAmount("officeSupport", "laborStaffDrivers", month);
  const getInfoDeliveryCostForMonth = (month: number): number =>
    getInfoDeliveryReceiptsForMonth(month) + getInfoDriverPayForMonth(month);

  // Helper function to calculate total income for a month (sum all income items)
  // This is reactive to data.incomeExpenses changes - recalculates on every render
  // when income data is updated (via React Query invalidation after saves)
  //
  // NOTE: Per the Form/Manual separation spec, every category total must
  // include approved-form-submission contributions so that downstream rows
  // (Car Management Split, Net Income, EBITDA, etc.) stay consistent with
  // the per-cell totals shown in <EditableCell>. The form contribution is
  // sourced from useFormAmounts via the IncomeExpense context.
  const getTotalIncomeForMonth = (month: number): number => {
    return (
      getMonthValue(data.incomeExpenses, month, "rentalIncome") +
      getMonthValue(data.incomeExpenses, month, "deliveryIncome") +
      getMonthValue(data.incomeExpenses, month, "electricPrepaidIncome") +
      getMonthValue(data.incomeExpenses, month, "smokingFines") +
      getMonthValue(data.incomeExpenses, month, "gasPrepaidIncome") +
      getMonthValue(data.incomeExpenses, month, "skiRacksIncome") +
      getMonthValue(data.incomeExpenses, month, "milesIncome") +
      getMonthValue(data.incomeExpenses, month, "childSeatIncome") +
      getMonthValue(data.incomeExpenses, month, "coolersIncome") +
      getMonthValue(data.incomeExpenses, month, "insuranceWreckIncome") +
      getMonthValue(data.incomeExpenses, month, "otherIncome") +
      getCategoryMonthFormTotal("income", month)
    );
  };

  // True when a standard row is hidden — either a build-time legacy row
  // (SHOW_LEGACY_IE_ROWS) or one an admin hid for this car via the 🗑️ icon.
  // Hidden rows are excluded from rendering AND from every total below so the
  // visible rows always sum to the displayed total.
  const isRowHidden = (section: string, field: string): boolean =>
    isLegacyHidden(section as any, field) || isStandardRowHidden(section, field);

  // Helper to get total operating expense (Direct Delivery) for a month (including dynamic subcategories)
  const getTotalDirectDeliveryForMonth = (month: number): number => {
    // Hidden legacy rows are excluded from the total (see SHOW_LEGACY_IE_ROWS).
    const dd = (field: string) =>
      isRowHidden("directDelivery", field)
        ? 0
        : getMonthValue(data.directDelivery, month, field);
    const fixedTotal =
      dd("laborCarCleaning") +
      dd("laborDelivery") +
      dd("parkingAirport") +
      dd("parkingAirportNotReimbursed") +
      dd("parkingLot") +
      dd("uberLyftLime");
    const dynamicTotal = dynamicSubcategories.directDelivery.reduce(
      (sum, subcat) => {
        const monthValue = subcat.values.find((v: any) => v.month === month);
        return sum + (monthValue?.value || 0);
      },
      0,
    );
    return (
      fixedTotal +
      dynamicTotal +
      getCategoryMonthFormTotal("directDelivery", month)
    );
  };

  // Helper to get total operating expense (COGS) for a month (including dynamic subcategories)
  const getTotalCogsForMonth = (month: number): number => {
    // Hidden legacy rows are excluded from the total (see SHOW_LEGACY_IE_ROWS).
    const cg = (field: string) =>
      isRowHidden("cogs", field)
        ? 0
        : getMonthValue(data.cogs, month, field);
    const fixedTotal =
      cg("autoBodyShopWreck") +
      cg("alignment") +
      cg("battery") +
      cg("brakes") +
      cg("carPayment") +
      cg("carInsurance") +
      cg("carSeats") +
      cg("cleaningSuppliesTools") +
      cg("emissions") +
      cg("gpsSystem") +
      cg("keyFob") +
      cg("laborCleaning") +
      cg("licenseRegistration") +
      cg("mechanic") +
      cg("oilLube") +
      cg("parts") +
      cg("skiRacks") +
      cg("tickets") +
      cg("tiredAirStation") +
      cg("tires") +
      cg("towingImpoundFees") +
      cg("uberLyftLime") +
      cg("windshield") +
      cg("wipers");
    const dynamicTotal = dynamicSubcategories.cogs.reduce((sum, subcat) => {
      const monthValue = subcat.values.find((v: any) => v.month === month);
      return sum + (monthValue?.value || 0);
    }, 0);
    return fixedTotal + dynamicTotal + getCategoryMonthFormTotal("cogs", month);
  };

  // Helper to get total reimbursed bills for a month (including dynamic subcategories)
  const getTotalReimbursedBillsForMonth = (month: number): number => {
    // Hidden legacy rows are excluded from the total (see SHOW_LEGACY_IE_ROWS).
    const rb = (field: string) =>
      isRowHidden("reimbursedBills", field)
        ? 0
        : getMonthValue(data.reimbursedBills, month, field);
    const fixedTotal =
      rb("electricReimbursed") +
      rb("electricNotReimbursed") +
      rb("gasReimbursed") +
      rb("gasNotReimbursed") +
      rb("gasServiceRun") +
      rb("parkingAirport") +
      rb("uberLyftLimeNotReimbursed") +
      rb("uberLyftLimeReimbursed") +
      rb("towingImpoundFeesNotReimbursed") +
      rb("oilLubeNotReimbursed") +
      rb("creditToCarOwner");
    const dynamicTotal = dynamicSubcategories.reimbursedBills.reduce(
      (sum, subcat) => {
        const monthValue = subcat.values.find((v: any) => v.month === month);
        return sum + (monthValue?.value || 0);
      },
      0,
    );
    return (
      fixedTotal +
      dynamicTotal +
      getCategoryMonthFormTotal("reimbursedBills", month)
    );
  };

  // Helper to get total parking fee & labor cleaning for a month (including dynamic subcategories)
  const getTotalParkingFeeLaborForMonth = (month: number): number => {
    const pf = (field: string) =>
      isRowHidden("parkingFeeLabor", field)
        ? 0
        : getMonthValue(data.parkingFeeLabor, month, field);
    const fixedTotal = pf("glaParkingFee") + pf("laborCleaning");
    const dynamicTotal = dynamicSubcategories.parkingFeeLabor.reduce(
      (sum, subcat) => {
        const monthValue = subcat.values.find((v: any) => v.month === month);
        return sum + (monthValue?.value || 0);
      },
      0,
    );
    return fixedTotal + dynamicTotal;
  };

  // EBITDA expense "Parking Airport - No receipts uploaded": QuickBooks airport
  // parking (QB section below) minus Reimbursed Bills › Expenses Parking
  // Airport on the cars. Direct Delivery › Parking Airport Reimbursed is not
  // GLA parking airport expense, so it is not subtracted. Calculated, so it
  // sits in EBITDA, not Office Support; empty until the month's Turo rental
  // income is entered (Cathy, 2026-12-03). See parkingAirportNoReceipts in
  // ../utils/ebitda.ts.
  // A month counts once its Turo rental income is entered (Kath finalizes it).
  const isParkingMonthFinalized = (month: number): boolean =>
    getMonthValue(data.incomeExpenses, month, "rentalIncome") !== 0;
  const getParkingAirportNoReceiptsForMonth = (month: number): number =>
    parkingAirportNoReceipts(
      getMonthValue(data.parkingAirportQB || [], month, "totalParkingAirport"),
      getParkingAirportForMonth(month),
      getMonthValue(data.incomeExpenses, month, "rentalIncome"),
    );

  // Helper function to calculate total office support expenses for a month
  const getTotalOfficeSupportForMonth = (month: number): number => {
    if (!data.officeSupport || !Array.isArray(data.officeSupport)) return 0;
    return (
      getMonthValue(data.officeSupport, month, "accountingProfessionalFees") +
      getMonthValue(data.officeSupport, month, "advertizing") +
      // QuickBooks Bank & Credit Card Merchant Fees, Interest left out (Cathy, 2026-12-15).
      getMonthValue(data.officeSupport, month, "bankCharges") +
      getMonthValue(data.officeSupport, month, "computerInternet") +
      getMonthValue(data.officeSupport, month, "deliveryPostageFreight") +
      getMonthValue(data.officeSupport, month, "detailShopEquipment") +
      getMonthValue(data.officeSupport, month, "duesSubscription") +
      getMonthValue(data.officeSupport, month, "evCharges") +
      getMonthValue(data.officeSupport, month, "laborSales") +
      getMonthValue(data.officeSupport, month, "laborSoftware") +
      getMonthValue(data.officeSupport, month, "laborMarketing") +
      getMonthValue(data.officeSupport, month, "laborHumanResources") +
      getMonthValue(data.officeSupport, month, "laborSellingCarsCommission") +
      getMonthValue(data.officeSupport, month, "laborStaffCleaningDetailing") +
      getMonthValue(data.officeSupport, month, "laborStaffCommissions") +
      getMonthValue(data.officeSupport, month, "laborStaffDrivers") +
      getMonthValue(data.officeSupport, month, "laborStaffInspection") +
      getMonthValue(data.officeSupport, month, "legalProfessional") +
      getMonthValue(data.officeSupport, month, "officeExpense") +
      getMonthValue(data.officeSupport, month, "equipment") +
      getMonthValue(data.officeSupport, month, "staffAppreciationMeal") +
      getMonthValue(data.officeSupport, month, "officeRent") +
      // Owner Distributions are part of Office Support (Jay; Cathy, 2026-12-15).
      getMonthValue(data.officeSupport, month, "ownerDistributions") +
      getMonthValue(data.officeSupport, month, "outsideStaffContractors") +
      getMonthValue(data.officeSupport, month, "parkNJetBooth") +
      getMonthValue(data.officeSupport, month, "printing") +
      getMonthValue(data.officeSupport, month, "quickbooksPaymentsFees") +
      getMonthValue(data.officeSupport, month, "referral") +
      getMonthValue(data.officeSupport, month, "repairsMaintenance") +
      getMonthValue(data.officeSupport, month, "securityCameras") +
      getMonthValue(data.officeSupport, month, "shippingFreightDelivery") +
      getMonthValue(data.officeSupport, month, "suppliesMaterials") +
      getMonthValue(data.officeSupport, month, "taxesLicense") +
      getMonthValue(data.officeSupport, month, "telephone") +
      getMonthValue(data.officeSupport, month, "payrollTaxes") +
      getMonthValue(data.officeSupport, month, "detailShopChemicals") +
      getMonthValue(data.officeSupport, month, "storageUnit") +
      getMonthValue(data.officeSupport, month, "utilities") +
      // Jay's W-2 pay, QuickBooks Wages - Owner (Cathy, 2026-12-15).
      getMonthValue(data.officeSupport, month, "wagesOwner") +
      getMonthValue(data.officeSupport, month, "furniture") +
      // Approved Office Support receipts (car_id 0), shown on top of the
      // manual value in each row above.
      getCategoryMonthFormTotal("officeSupport", month)
      // NOTE: EBITDA-only fields (vehicleLoanInterestExpense, cardBankInterestExpense, depreciationExpense,
      // vehicleDepreciationExpense, amortizationExpense, ebitdaTaxes) are
      // intentionally excluded here. They are manual entries on the EBITDA
      // card and must not feed the "Totals OPERATING EXPENSE (Office Support)"
      // row, which only reflects the rendered Office Support rows.
    );
  };

  // Sum of the five EBITDA manual entries (Vehicle Loan Interest + Card & Bank
  // Interest + Taxes + Depreciation + Amortization). These are tracked separately from OPERATING EXPENSES
  // (OFFICE SUPPORT) so they don't pollute that total, but they still need to
  // be subtracted from Net Income (and added back to get EBITDA). See the
  // Total Expenses / Net Income / EBITDA rows in the EBITDA section below.
  const getEbitdaAddBacksForMonth = (month: number): number => {
    if (!data.officeSupport || !Array.isArray(data.officeSupport)) return 0;
    return (
      getMonthValue(data.officeSupport, month, "vehicleLoanInterestExpense") +
      getMonthValue(data.officeSupport, month, "cardBankInterestExpense") +
      getMonthValue(data.officeSupport, month, "ebitdaTaxes") +
      getMonthValue(data.officeSupport, month, "depreciationExpense") +
      getMonthValue(data.officeSupport, month, "amortizationExpense")
    );
  };

  // EBITDA (All Cars) — formula and reasoning in ../utils/ebitda.ts.
  const monthRowOf = (rows: any[] | undefined, month: number) =>
    (rows || []).find((r: any) => r && r.month === month);
  // GLA Parking Fee & Labor Cleaning collected from car owners — an EBITDA
  // income line (same figure as Total Parking Fee & Labor Cleaning).
  const getEbitdaGlaFeeIncomeForMonth = (month: number): number =>
    getTotalParkingFeeLaborForMonth(month);
  // Car Insurance: $140/car charged to owners (COGS Car Insurance) vs the
  // QuickBooks Insurance Car Fleet bill entered under EBITDA.
  const getEbitdaInsuranceChargedForMonth = (month: number): number =>
    getMonthValue(data.cogs, month, "carInsurance");
  const getEbitdaInsurancePaidForMonth = (month: number): number =>
    getMonthValue(data.officeSupport, month, "carInsurancePaid");
  const getEbitdaInsuranceIncomeForMonth = (month: number): number =>
    ebitdaCarInsuranceIncome(
      getEbitdaInsuranceChargedForMonth(month),
      getEbitdaInsurancePaidForMonth(month),
    );
  // GPS System: COGS GPS System charged to owners vs what GLA paid for GPS
  // in QuickBooks (Bouncie, and Bouncie trackers bought on Amazon), entered
  // under EBITDA (Cathy, 2026-12-03).
  const getEbitdaGpsChargedForMonth = (month: number): number =>
    getMonthValue(data.cogs, month, "gpsSystem");
  const getEbitdaGpsPaidBouncieForMonth = (month: number): number =>
    getMonthValue(data.officeSupport, month, "gpsPaidBouncie");
  const getEbitdaGpsPaidAmazonForMonth = (month: number): number =>
    getMonthValue(data.officeSupport, month, "gpsPaidAmazon");
  const getEbitdaGpsIncomeForMonth = (month: number): number =>
    ebitdaGpsIncome(
      getEbitdaGpsChargedForMonth(month),
      getEbitdaGpsPaidBouncieForMonth(month),
      getEbitdaGpsPaidAmazonForMonth(month),
    );
  // Invoice Markup: Retail charged to car owners vs Wholesale (the original
  // amount the shop charged us), from the Golden Master Sheet's Commisions:
  // Invoice tab, entered under EBITDA (Cathy, 2026-12-08).
  const getEbitdaInvoiceMarkupChargedForMonth = (month: number): number =>
    getMonthValue(data.officeSupport, month, "invoiceMarkupCharged");
  const getEbitdaInvoiceMarkupPaidForMonth = (month: number): number =>
    getMonthValue(data.officeSupport, month, "invoiceMarkupPaid");
  const getEbitdaInvoiceMarkupIncomeForMonth = (month: number): number =>
    ebitdaInvoiceMarkupIncome(
      getEbitdaInvoiceMarkupChargedForMonth(month),
      getEbitdaInvoiceMarkupPaidForMonth(month),
    );
  // Labor – Delivery: what car owners pay GLA when GLA delivers or picks up
  // their car for personal use (Direct Delivery → Labor - Delivery on the
  // cars). The driver's pay is already in Office Support, so this is GLA
  // income (Cathy, 2026-12-10).
  const getEbitdaLaborDeliveryIncomeForMonth = (month: number): number =>
    getMonthValue(data.directDelivery, month, "laborDelivery");
  // Income Turo Claims: Turo claim payments for damage paid to GLA, from the
  // Golden Master Sheet's Claims Income tab; total loss left out. Entered on
  // the All Cars row (Cathy, 2026-12-16).
  const getEbitdaTuroClaimsIncomeForMonth = (month: number): number =>
    getMonthValue(data.officeSupport, month, "turoClaimsIncome");
  // Income Lot Sublease: lot space rented to Eric Kwan and Jared Cook, from
  // QuickBooks (Billable Expense + Consulting + Sub Leasing, cash basis).
  // Entered on the All Cars row (Cathy, 2026-12-16).
  const getEbitdaLotSubleaseIncomeForMonth = (month: number): number =>
    getMonthValue(data.officeSupport, month, "lotSubleaseIncome");
  const getEbitdaIncomeForMonth = (month: number): number =>
    ebitdaIncome(
      monthRowOf(data.incomeExpenses, month),
      getEbitdaGlaFeeIncomeForMonth(month),
      getEbitdaInsuranceIncomeForMonth(month),
      getEbitdaGpsIncomeForMonth(month),
      getEbitdaInvoiceMarkupIncomeForMonth(month),
      getEbitdaLaborDeliveryIncomeForMonth(month),
      getEbitdaTuroClaimsIncomeForMonth(month),
      getEbitdaLotSubleaseIncomeForMonth(month),
    );
  const getEbitdaExpensesForMonth = (month: number): number =>
    ebitdaExpenses(
      monthRowOf(data.incomeExpenses, month),
      monthRowOf(data.cogs, month),
      getTotalOfficeSupportForMonth(month),
    ) +
    ebitdaSplitPayments(monthRowOf(data.incomeExpenses, month)) +
    getParkingAirportNoReceiptsForMonth(month);
  const getEbitdaForMonth = (month: number): number =>
    getEbitdaIncomeForMonth(month) - getEbitdaExpensesForMonth(month);

  // EBITDA for one vehicle (single-car view): only this car's own numbers in
  // the software; fleet-wide lines are left out (Cathy, 2026-12-15). Formula
  // in ../utils/ebitda.ts (carEbitda).
  const getCarEbitdaInputsForMonth = (month: number): CarEbitdaInputs => ({
    tripIncome: getMonthValue(data.incomeExpenses, month, "rentalIncome"),
    reimbursedIncome:
      getMonthValue(data.incomeExpenses, month, "gasReimbursementIncome") +
      getMonthValue(data.incomeExpenses, month, "onTripChargingIncome") +
      getMonthValue(data.incomeExpenses, month, "postTripChargingIncome"),
    glaParkingFeeLabor: getTotalParkingFeeLaborForMonth(month),
    laborDelivery: getMonthValue(data.directDelivery, month, "laborDelivery"),
    carManagementExpenses: getComputedMgmtTotalExpensesFromApi(month) ?? 0,
    carOwnerExpenses: calculateCarOwnerTotalExpenses(month),
    carOwnerSplit: getComputedOwnerSplitFromApi(month) ?? 0,
    coHostSplit: isCoHostActive(month) ? roundToPhp2Dp(calculateCoHostSplit(month)) : 0,
    carPayment: getMonthValue(data.cogs, month, "carPayment"),
  });

  // Helper to get value from previous year data by month
  const getPrevYearValue = (
    arr: any[],
    month: number,
    field: string,
  ): number => {
    if (!arr || !Array.isArray(arr)) return 0;
    const item = arr.find((x) => x && x.month === month);
    if (!item) return 0;
    const value = item[field];
    // Check if value exists (not null, not undefined)
    if (value === null || value === undefined) return 0;
    const numValue = Number(value);
    return isNaN(numValue) ? 0 : numValue;
  };

  // Helper to get total from previous year for Direct Delivery by month (including dynamic subcategories)
  const getPrevYearTotalDirectDelivery = (month: number): number => {
    if (!prevYearDecData) return 0;
    const data = prevYearDecData;
    const fixedTotal =
      getPrevYearValue(data.directDelivery || [], month, "laborCarCleaning") +
      getPrevYearValue(data.directDelivery || [], month, "laborDelivery") +
      getPrevYearValue(data.directDelivery || [], month, "parkingAirport") +
      getPrevYearValue(data.directDelivery || [], month, "parkingAirportNotReimbursed") +
      getPrevYearValue(data.directDelivery || [], month, "parkingLot") +
      getPrevYearValue(data.directDelivery || [], month, "uberLyftLime");
    // Include dynamic subcategories from previous year (use fetched data or fallback to API response)
    const prevYearDynamic =
      prevYearDynamicSubcategories?.directDelivery ||
      data.dynamicSubcategories?.directDelivery ||
      [];
    const dynamicTotal = prevYearDynamic.reduce((sum, subcat) => {
      const monthValue = subcat.values?.find((v: any) => v.month === month);
      const value = monthValue?.value;
      if (value === null || value === undefined) return sum;
      const numValue = Number(value);
      return sum + (isNaN(numValue) ? 0 : numValue);
    }, 0);
    return fixedTotal + dynamicTotal;
  };

  // Helper to get total from previous year for COGS by month (including dynamic subcategories)
  const getPrevYearTotalCogs = (month: number): number => {
    if (!prevYearDecData) return 0;
    const data = prevYearDecData;
    const fixedTotal =
      getPrevYearValue(data.cogs || [], month, "autoBodyShopWreck") +
      getPrevYearValue(data.cogs || [], month, "alignment") +
      getPrevYearValue(data.cogs || [], month, "battery") +
      getPrevYearValue(data.cogs || [], month, "brakes") +
      getPrevYearValue(data.cogs || [], month, "carPayment") +
      getPrevYearValue(data.cogs || [], month, "carInsurance") +
      getPrevYearValue(data.cogs || [], month, "carSeats") +
      getPrevYearValue(data.cogs || [], month, "cleaningSuppliesTools") +
      getPrevYearValue(data.cogs || [], month, "emissions") +
      getPrevYearValue(data.cogs || [], month, "gpsSystem") +
      getPrevYearValue(data.cogs || [], month, "keyFob") +
      getPrevYearValue(data.cogs || [], month, "laborCleaning") +
      getPrevYearValue(data.cogs || [], month, "licenseRegistration") +
      getPrevYearValue(data.cogs || [], month, "mechanic") +
      getPrevYearValue(data.cogs || [], month, "oilLube") +
      getPrevYearValue(data.cogs || [], month, "parts") +
      getPrevYearValue(data.cogs || [], month, "skiRacks") +
      getPrevYearValue(data.cogs || [], month, "tickets") +
      getPrevYearValue(data.cogs || [], month, "tiredAirStation") +
      getPrevYearValue(data.cogs || [], month, "tires") +
      getPrevYearValue(data.cogs || [], month, "towingImpoundFees") +
      getPrevYearValue(data.cogs || [], month, "uberLyftLime") +
      getPrevYearValue(data.cogs || [], month, "windshield") +
      getPrevYearValue(data.cogs || [], month, "wipers");
    // Include dynamic subcategories from previous year (use fetched data or fallback to API response)
    const prevYearDynamic =
      prevYearDynamicSubcategories?.cogs ||
      data.dynamicSubcategories?.cogs ||
      [];
    const dynamicTotal = prevYearDynamic.reduce((sum, subcat) => {
      const monthValue = subcat.values?.find((v: any) => v.month === month);
      const value = monthValue?.value;
      if (value === null || value === undefined) return sum;
      const numValue = Number(value);
      return sum + (isNaN(numValue) ? 0 : numValue);
    }, 0);
    return fixedTotal + dynamicTotal;
  };

  // Calculate negative balance carry over for previous year (recursive)
  // Uses the same formulas as calculateNegativeBalanceCarryOver but for previous year data
  // Uses CURRENT month's mode (not previous month's mode)
  const calculatePrevYearNegativeBalance = (month: number): number => {
    if (!prevYearDecData) return 0;

    const prevYear = parseInt(year, 10) - 1;

    // Year 2019: Always 0
    if (prevYear === 2019) {
      return 0;
    }

    // Negative balance always carries across a calendar-year boundary the
    // same as any other month-to-month transition — no special reset (see
    // calculateNegativeBalanceCarryOver above). This function only has ONE
    // year of prior data (prevYearDecData, i.e. year - 1), so January of
    // prevYear still bottoms out at 0 here — that's a real data-availability
    // limit (no year-2-back payload fetched), not an intentional reset.
    if (month === 1 && prevYear > 2019) {
      return 0; // data wall — no year-2-back payload available
    }

    // Get the CURRENT month's mode from previous year's formulaSetting (not previous month's mode)
    const currentMonthMode: 50 | 70 =
      prevYearDecData?.formulaSetting?.monthModes?.[month] || 50;

    // For months 2-12, calculate from previous month
    const prevMonth = month - 1;
    const prevRentalIncome = getPrevYearValue(
      prevYearDecData.incomeExpenses || [],
      prevMonth,
      "rentalIncome",
    );
    const prevDeliveryIncome = getPrevYearValue(
      prevYearDecData.incomeExpenses || [],
      prevMonth,
      "deliveryIncome",
    );
    const prevElectricPrepaidIncome = getPrevYearValue(
      prevYearDecData.incomeExpenses || [],
      prevMonth,
      "electricPrepaidIncome",
    );
    const prevSmokingFines = getPrevYearValue(
      prevYearDecData.incomeExpenses || [],
      prevMonth,
      "smokingFines",
    );
    const prevGasPrepaidIncome = getPrevYearValue(
      prevYearDecData.incomeExpenses || [],
      prevMonth,
      "gasPrepaidIncome",
    );
    const prevSkiRacksIncome = getPrevYearValue(
      prevYearDecData.incomeExpenses || [],
      prevMonth,
      "skiRacksIncome",
    );
    // Gas Prepaid Income (100% Owner Share, 2026+) is carved out of Rental Income and paid wholly
    // to the owner, exactly like Miles Income, so the formulas carry it inside the miles term.
    const prevMilesIncome = getPrevYearValue(
      prevYearDecData.incomeExpenses || [],
      prevMonth,
      "milesIncome",
    ) +
    getPrevYearValue(
      prevYearDecData.incomeExpenses || [],
      prevMonth,
      "gasPrepaidOwnerIncome",
    );
    const prevChildSeatIncome = getPrevYearValue(
      prevYearDecData.incomeExpenses || [],
      prevMonth,
      "childSeatIncome",
    );
    const prevCoolersIncome = getPrevYearValue(
      prevYearDecData.incomeExpenses || [],
      prevMonth,
      "coolersIncome",
    );
    const prevInsuranceWreckIncome = getPrevYearValue(
      prevYearDecData.incomeExpenses || [],
      prevMonth,
      "insuranceWreckIncome",
    );
    const prevOtherIncome = getPrevYearValue(
      prevYearDecData.incomeExpenses || [],
      prevMonth,
      "otherIncome",
    );
    // Guest Cancellation is carved out of Rental Income like Miles Income
    // (subtracted from the rental pool, kept 100% by the owner); Other Credit
    // is an owner item outside Rental Income.
    const prevGuestCancellationCarveOut = getPrevYearValue(
      prevYearDecData.incomeExpenses || [],
      prevMonth,
      "guestCancellationIncome",
    );
    const prevGuestCancellationIncome = prevGuestCancellationCarveOut +
      getPrevYearValue(prevYearDecData.incomeExpenses || [], prevMonth, "otherCreditIncome");
    const prevNegativeBalanceCarryOver =
      calculatePrevYearNegativeBalance(prevMonth);
    const prevTotalDirectDelivery = getPrevYearTotalDirectDelivery(prevMonth);
    const prevTotalCogs = getPrevYearTotalCogs(prevMonth);
    const prevTotalParkingFeeLabor = getPrevYearTotalParkingFeeLabor(prevMonth);

    // Get car owner split percentage from previous year data.
    // getPrevYearValue answers 0 both for "no row / no value" and for a real
    // 0, so treat 0 as unset and fall back to the configured percent (50 if
    // none). `|| 0` here silently paid the owner 0% on any month whose split
    // was never recorded — the same bug already fixed in the two sibling
    // call sites below and in earnings.tsx.
    const prevYearOwnerRaw = getPrevYearValue(
      prevYearDecData.incomeExpenses || [],
      prevMonth,
      "carOwnerSplit",
    );
    const prevCarOwnerSplitPercent =
      prevYearOwnerRaw !== 0
        ? prevYearOwnerRaw
        : (prevYearDecData?.formulaSetting?.carOwnerSplitPercent ??
           data.formulaSetting?.carOwnerSplitPercent ??
           50);
    const prevCarOwnerSplitDecimal = prevCarOwnerSplitPercent / 100;

    let calculation: number;

    if (currentMonthMode === 70) {
      // 30:70 Mode Formula
      // =IF(
      //   (Miles Income + (Smoking Fines × 10%))
      //   - TOTAL OPERATING EXPENSE (Direct Delivery)
      //   - TOTAL OPERATING EXPENSE (COGS - Per Vehicle)
      //   - Total Parking Fee & Labor Cleaning
      //   + Negative Balance Carry Over
      //   + (Rental Income - Delivery Income - Electric Prepaid Income
      //      - Smoking Fines - Gas Prepaid Income - Miles Income
      //      - Ski Racks Income - Child Seat Income - Coolers Income
      //      - Insurance Wreck Income - Other Income)
      //    × Car Owner Split% > 0,
      //   0,
      //   (Miles Income + (Smoking Fines × 10%))
      //   - TOTAL OPERATING EXPENSE (Direct Delivery)
      //   - TOTAL OPERATING EXPENSE (COGS - Per Vehicle)
      //   - Total Parking Fee & Labor Cleaning
      //   + Negative Balance Carry Over
      //   + (Rental Income - Delivery Income - Electric Prepaid Income
      //      - Smoking Fines - Gas Prepaid Income - Miles Income
      //      - Ski Racks Income - Child Seat Income - Coolers Income
      //      - Insurance Wreck Income - Other Income)
      //    × Car Owner Split%)
      // Guest Cancellation Income is carved out of Rental Income like Miles
      // Income: it sits with the owner's direct items in part1 and is
      // subtracted from part2's rental pool (Other Credit is part1 only).
      // Mirrors calculateNegativeBalanceCarryOver in the backend.
      const part1 = prevMilesIncome + prevGuestCancellationIncome + prevSmokingFines * 0.1;
      const part2 =
        prevRentalIncome -
        prevGuestCancellationCarveOut -
        prevDeliveryIncome -
        prevElectricPrepaidIncome -
        prevSmokingFines -
        prevGasPrepaidIncome -
        prevMilesIncome -
        prevSkiRacksIncome -
        prevChildSeatIncome -
        prevCoolersIncome -
        prevInsuranceWreckIncome -
        prevOtherIncome;

      // Calculate with Total Parking Fee & Labor Cleaning
      calculation =
        part1 -
        prevTotalDirectDelivery -
        prevTotalCogs -
        prevTotalParkingFeeLabor +
        prevNegativeBalanceCarryOver +
        part2 * prevCarOwnerSplitDecimal;

      // IF result > 0, return 0; otherwise return calculation
      return calculation > 0 ? 0 : calculation;
    } else {
      // 50:50 Mode Formula
      // =IF(
      //   Rental Income - Delivery Income - Electric Prepaid Income - Gas Prepaid Income - Smoking Fines
      //   - Miles Income - Ski Racks Income - Child Seat Income - Coolers Income - Insurance Wreck Income - Other Income
      //   - TOTAL OPERATING EXPENSE (Direct Delivery) - TOTAL OPERATING EXPENSE (COGS - Per Vehicle)
      //   + Negative Balance Carry Over > 0,
      //   0,
      //   [return calculation]
      // )
      calculation =
        prevRentalIncome -
        prevGuestCancellationCarveOut -
        prevDeliveryIncome -
        prevElectricPrepaidIncome -
        prevGasPrepaidIncome -
        prevSmokingFines -
        prevMilesIncome -
        prevSkiRacksIncome -
        prevChildSeatIncome -
        prevCoolersIncome -
        prevInsuranceWreckIncome -
        prevOtherIncome -
        prevTotalDirectDelivery -
        prevTotalCogs +
        prevNegativeBalanceCarryOver;

      // If calculation > 0, return 0; otherwise return calculation
      return calculation > 0 ? 0 : calculation;
    }
  };

  // Helper to get total parking fee & labor cleaning from previous year by month (including dynamic subcategories)
  const getPrevYearTotalParkingFeeLabor = (month: number): number => {
    if (!prevYearDecData) return 0;
    const data = prevYearDecData;
    const fixedTotal =
      getPrevYearValue(data.parkingFeeLabor || [], month, "glaParkingFee") +
      getPrevYearValue(data.parkingFeeLabor || [], month, "laborCleaning");
    // Include dynamic subcategories from previous year (use fetched data or fallback to API response)
    const prevYearDynamic =
      prevYearDynamicSubcategories?.parkingFeeLabor ||
      data.dynamicSubcategories?.parkingFeeLabor ||
      [];
    const dynamicTotal = prevYearDynamic.reduce((sum, subcat) => {
      const monthValue = subcat.values?.find((v: any) => v.month === month);
      const value = monthValue?.value;
      if (value === null || value === undefined) return sum;
      const numValue = Number(value);
      return sum + (isNaN(numValue) ? 0 : numValue);
    }, 0);
    return fixedTotal + dynamicTotal;
  };

  // Calculate Negative Balance Carry Over:
  // Uses different formulas based on mode (30:70 or 50:50)
  // Year 2019: Always 0
  // January of other years (2020+): Uses December of previous year
  // All other months: Uses previous month
  // Uses CURRENT month's mode (not previous month's mode)
  const calculateNegativeBalanceCarryOver = (month: number): number => {
    const currentYear = parseInt(year, 10);

    // Year 2019: Always 0
    if (currentYear === 2019) {
      return 0;
    }

    // January year-boundary: the negative balance ALWAYS carries across the
    // calendar-year boundary, same as any other month-to-month transition —
    // no special year-end reset. (Previously this returned 0 for 50/50
    // Decembers, based on a misreading of what the legacy v3 app showed; v3's
    // own `glav1_car_year_end_reconciliation` table records a real carried
    // year-end balance for both a 50/50 car (GMC 1GKS2KE73CR155280: v3 shows
    // -$110 for 2025, not $0) and a 30/70 car (Audi WA1G2AFY3L2048638), so v3
    // never reset either mode. Confirmed by owner 2026-07 for Chevy Suburban
    // 1GNSKHKC3LR284756, whose v3 year-end amount is -$668.50.)
    // Within a year it always compounds month-to-month below; January falls
    // through to the branch below, which pulls prior-year December.

    // Get the CURRENT month's mode (not previous month's mode)
    const currentMonthMode: 50 | 70 = monthModes[month] || 50;

    // Get all data from previous month (or December of previous year for January)
    let prevRentalIncome: number;
    let prevDeliveryIncome: number;
    let prevElectricPrepaidIncome: number;
    let prevSmokingFines: number;
    let prevGasPrepaidIncome: number;
    let prevSkiRacksIncome: number;
    let prevMilesIncome: number;
    let prevChildSeatIncome: number;
    let prevCoolersIncome: number;
    let prevInsuranceWreckIncome: number;
    let prevOtherIncome: number;
    let prevGuestCancellationIncome: number;
    let prevGuestCancellationCarveOut: number;
    let prevNegativeBalanceCarryOver: number;
    let prevTotalDirectDelivery: number;
    let prevTotalCogs: number;
    let prevTotalParkingFeeLabor: number;
    let prevCarOwnerSplitPercent: number;

    // January of other years (2020+): Use December of previous year
    if (month === 1 && currentYear > 2019) {
      const prevDec = 12;
      // Get all December data from previous year
      prevRentalIncome = getPrevYearValue(
        prevYearDecData?.incomeExpenses || [],
        prevDec,
        "rentalIncome",
      );
      prevDeliveryIncome = getPrevYearValue(
        prevYearDecData?.incomeExpenses || [],
        prevDec,
        "deliveryIncome",
      );
      prevElectricPrepaidIncome = getPrevYearValue(
        prevYearDecData?.incomeExpenses || [],
        prevDec,
        "electricPrepaidIncome",
      );
      prevSmokingFines = getPrevYearValue(
        prevYearDecData?.incomeExpenses || [],
        prevDec,
        "smokingFines",
      );
      prevGasPrepaidIncome = getPrevYearValue(
        prevYearDecData?.incomeExpenses || [],
        prevDec,
        "gasPrepaidIncome",
      );
      prevSkiRacksIncome = getPrevYearValue(
        prevYearDecData?.incomeExpenses || [],
        prevDec,
        "skiRacksIncome",
      );
      // Gas Prepaid Income (100% Owner Share, 2026+) is carved out of Rental Income and paid wholly
      // to the owner, exactly like Miles Income, so the formulas carry it inside the miles term.
      prevMilesIncome = getPrevYearValue(
        prevYearDecData?.incomeExpenses || [],
        prevDec,
        "milesIncome",
      ) +
      getPrevYearValue(
        prevYearDecData?.incomeExpenses || [],
        prevDec,
        "gasPrepaidOwnerIncome",
      );
      prevChildSeatIncome = getPrevYearValue(
        prevYearDecData?.incomeExpenses || [],
        prevDec,
        "childSeatIncome",
      );
      prevCoolersIncome = getPrevYearValue(
        prevYearDecData?.incomeExpenses || [],
        prevDec,
        "coolersIncome",
      );
      prevInsuranceWreckIncome = getPrevYearValue(
        prevYearDecData?.incomeExpenses || [],
        prevDec,
        "insuranceWreckIncome",
      );
      prevOtherIncome = getPrevYearValue(
        prevYearDecData?.incomeExpenses || [],
        prevDec,
        "otherIncome",
      );
      prevGuestCancellationCarveOut = getPrevYearValue(
        prevYearDecData?.incomeExpenses || [],
        prevDec,
        "guestCancellationIncome",
      );
      prevGuestCancellationIncome = prevGuestCancellationCarveOut +
        getPrevYearValue(prevYearDecData?.incomeExpenses || [], prevDec, "otherCreditIncome");

      prevTotalDirectDelivery = getPrevYearTotalDirectDelivery(prevDec);
      prevTotalCogs = getPrevYearTotalCogs(prevDec);
      prevTotalParkingFeeLabor = getPrevYearTotalParkingFeeLabor(prevDec);
      const prevYearOwnerRaw = getPrevYearValue(
          prevYearDecData?.incomeExpenses || [],
          prevDec,
          "carOwnerSplit",
        );
      prevCarOwnerSplitPercent = (prevYearOwnerRaw != null && prevYearOwnerRaw !== 0)
        ? prevYearOwnerRaw
        : (prevYearDecData?.formulaSetting?.carOwnerSplitPercent ?? data.formulaSetting?.carOwnerSplitPercent ?? 50);

      // Calculate previous year December's negative balance carry over
      // The function will use December's mode internally
      prevNegativeBalanceCarryOver = calculatePrevYearNegativeBalance(prevDec);
    } else {
      // All other months (Feb-Dec): Use previous month
      const prevMonth = month - 1;
      prevRentalIncome = getMonthValue(
        data.incomeExpenses,
        prevMonth,
        "rentalIncome",
      );
      prevDeliveryIncome = getMonthValue(
        data.incomeExpenses,
        prevMonth,
        "deliveryIncome",
      );
      prevElectricPrepaidIncome = getMonthValue(
        data.incomeExpenses,
        prevMonth,
        "electricPrepaidIncome",
      );
      prevSmokingFines = getMonthValue(
        data.incomeExpenses,
        prevMonth,
        "smokingFines",
      );
      prevGasPrepaidIncome = getMonthValue(
        data.incomeExpenses,
        prevMonth,
        "gasPrepaidIncome",
      );
      prevSkiRacksIncome = getMonthValue(
        data.incomeExpenses,
        prevMonth,
        "skiRacksIncome",
      );
      // Gas Prepaid Income (100% Owner Share, 2026+) is carved out of Rental Income and paid wholly
      // to the owner, exactly like Miles Income, so the formulas carry it inside the miles term.
      prevMilesIncome = getMonthValue(
        data.incomeExpenses,
        prevMonth,
        "milesIncome",
      ) +
      getMonthValue(
        data.incomeExpenses,
        prevMonth,
        "gasPrepaidOwnerIncome",
      );
      prevChildSeatIncome = getMonthValue(
        data.incomeExpenses,
        prevMonth,
        "childSeatIncome",
      );
      prevCoolersIncome = getMonthValue(
        data.incomeExpenses,
        prevMonth,
        "coolersIncome",
      );
      prevInsuranceWreckIncome = getMonthValue(
        data.incomeExpenses,
        prevMonth,
        "insuranceWreckIncome",
      );
      prevOtherIncome = getMonthValue(
        data.incomeExpenses,
        prevMonth,
        "otherIncome",
      );
      // Manual + approved form amount, as computeCarMonthSplits counts it.
      // Guest Cancellation is carved out of Rental Income like Miles Income;
      // Income Other Credit is 100% owner, outside Rental Income.
      prevGuestCancellationCarveOut =
        getMonthValue(data.incomeExpenses, prevMonth, "guestCancellationIncome") +
        getFormAmount("income", "guestCancellationIncome", prevMonth);
      prevGuestCancellationIncome = prevGuestCancellationCarveOut +
        getMonthValue(data.incomeExpenses, prevMonth, "otherCreditIncome") +
        getFormAmount("income", "otherCreditIncome", prevMonth);

      // Use the calculated value from previous month (recursive call)
      prevNegativeBalanceCarryOver =
        calculateNegativeBalanceCarryOver(prevMonth);

      prevTotalDirectDelivery = getTotalDirectDeliveryForMonth(prevMonth);
      prevTotalCogs = getTotalCogsForMonth(prevMonth);
      prevTotalParkingFeeLabor = getTotalParkingFeeLaborForMonth(prevMonth);
      const prevMonthOwnerRaw = data.incomeExpenses?.find((x: any) => x && x.month === prevMonth)?.carOwnerSplit;
      prevCarOwnerSplitPercent = (prevMonthOwnerRaw != null)
        ? Number(prevMonthOwnerRaw)
        : (data.formulaSetting?.carOwnerSplitPercent ?? 50);
    }

    const prevCarOwnerSplitDecimal = prevCarOwnerSplitPercent / 100;

    let calculation: number;

    if (currentMonthMode === 70) {
      // 30:70 Mode Formula
      // =IF(
      //   (Miles Income + (Smoking Fines × 10%))
      //   - TOTAL OPERATING EXPENSE (Direct Delivery)
      //   - TOTAL OPERATING EXPENSE (COGS - Per Vehicle)
      //   - Total Parking Fee & Labor Cleaning
      //   + Negative Balance Carry Over
      //   + (Rental Income - Delivery Income - Electric Prepaid Income
      //      - Smoking Fines - Gas Prepaid Income - Miles Income
      //      - Ski Racks Income - Child Seat Income - Coolers Income
      //      - Insurance Wreck Income - Other Income)
      //    × Car Owner Split% > 0,
      //   0,
      //   (Miles Income + (Smoking Fines × 10%))
      //   - TOTAL OPERATING EXPENSE (Direct Delivery)
      //   - TOTAL OPERATING EXPENSE (COGS - Per Vehicle)
      //   - Total Parking Fee & Labor Cleaning
      //   + Negative Balance Carry Over
      //   + (Rental Income - Delivery Income - Electric Prepaid Income
      //      - Smoking Fines - Gas Prepaid Income - Miles Income
      //      - Ski Racks Income - Child Seat Income - Coolers Income
      //      - Insurance Wreck Income - Other Income)
      //    × Car Owner Split%)
      // Guest Cancellation Income is carved out of Rental Income like Miles
      // Income: it sits with the owner's direct items in part1 and is
      // subtracted from part2's rental pool (Other Credit is part1 only).
      // Mirrors calculateNegativeBalanceCarryOver in the backend.
      const part1 = prevMilesIncome + prevGuestCancellationIncome + prevSmokingFines * 0.1;
      const part2 =
        prevRentalIncome -
        prevGuestCancellationCarveOut -
        prevDeliveryIncome -
        prevElectricPrepaidIncome -
        prevSmokingFines -
        prevGasPrepaidIncome -
        prevMilesIncome -
        prevSkiRacksIncome -
        prevChildSeatIncome -
        prevCoolersIncome -
        prevInsuranceWreckIncome -
        prevOtherIncome;

      // Calculate with Total Parking Fee & Labor Cleaning
      calculation =
        part1 -
        prevTotalDirectDelivery -
        prevTotalCogs -
        prevTotalParkingFeeLabor +
        prevNegativeBalanceCarryOver +
        part2 * prevCarOwnerSplitDecimal;

      // IF result > 0, return 0; otherwise return calculation
      return calculation > 0 ? 0 : calculation;
    } else {
      // 50:50 Mode Formula
      // =IF(
      //   Rental Income - Delivery Income - Electric Prepaid Income - Gas Prepaid Income - Smoking Fines
      //   - Miles Income - Ski Racks Income - Child Seat Income - Coolers Income - Insurance Wreck Income - Other Income
      //   - TOTAL OPERATING EXPENSE (Direct Delivery) - TOTAL OPERATING EXPENSE (COGS - Per Vehicle)
      //   + Negative Balance Carry Over > 0,
      //   0,
      //   [return calculation]
      // )
      calculation =
        prevRentalIncome -
        prevGuestCancellationCarveOut -
        prevDeliveryIncome -
        prevElectricPrepaidIncome -
        prevGasPrepaidIncome -
        prevSmokingFines -
        prevMilesIncome -
        prevSkiRacksIncome -
        prevChildSeatIncome -
        prevCoolersIncome -
        prevInsuranceWreckIncome -
        prevOtherIncome -
        prevTotalDirectDelivery -
        prevTotalCogs +
        prevNegativeBalanceCarryOver;

      // If calculation > 0, return 0; otherwise return calculation
      return calculation > 0 ? 0 : calculation;
    }
  };

  // Calculate Car Management Split based on formula.
  // `percentOverride` (0–100) lets the GLA-owned Co-Host Split reuse this exact
  // formula with the co-host % in place of the management %, so the GLA-owned
  // split mirrors the Car Management / Car Owner Split structure (including the
  // %-independent part1 income components) rather than a naive base × pct.
  // KEPT DELIBERATELY, unlike its Total-Expenses sibling which was deleted in
  // favour of the server's computedCarManagementTotalExpenses.
  //
  // Three callers below derive the Co-Host and GLA Splits FROM this function
  // (getCoHostPercent × mgmt split, and the mgmt-split remainder), and the
  // server exposes no per-row coHostSplit/glaSplit — computeCarMonthSplits
  // returns them but admin-routes.ts assigns only the mgmt/owner pair. So this
  // formula has no server-side equivalent for those two rows.
  //
  // Migrating them too ("option (b)") is deferred pending the hidden-rows
  // decision: the client excludes admin-hidden rows from its totals via
  // isStandardRowHidden / car_hidden_ie_rows and the server has no equivalent,
  // so server-sourced figures would silently diverge the moment an admin hides
  // a row holding a nonzero value. See the memory note on that gate.
  const calculateCarManagementSplitFormula = (month: number, percentOverride?: number): number => {
    // Use stored per-month %, fall back to the car's formulaSetting default
    const monthRow = data.incomeExpenses?.find((x: any) => x && x.month === month);
    const rawStored = monthRow?.carManagementSplit;
    const defaultPct = data.formulaSetting?.carManagementSplitPercent ?? 50;
    const storedPercent = (percentOverride != null)
      ? percentOverride
      : (rawStored != null)
        ? Number(rawStored)
        : defaultPct;
    const mgmtPercent = storedPercent / 100; // Split percentage for management

    // The rental pool: Income Guest Cancellation (manual + approved form) is
    // carved out of Rental Income like Miles Income and paid 100% to the
    // owner, so Car Management never gets a % of it (Cathy, 2026-11-26).
    const rentalIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "rentalIncome",
    ) -
      getMonthValue(data.incomeExpenses, month, "guestCancellationIncome") -
      getFormAmount("income", "guestCancellationIncome", month);
    const deliveryIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "deliveryIncome",
    );
    const electricPrepaidIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "electricPrepaidIncome",
    );
    const smokingFines = getMonthValue(
      data.incomeExpenses,
      month,
      "smokingFines",
    );
    const gasPrepaidIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "gasPrepaidIncome",
    );
    const skiRacksIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "skiRacksIncome",
    );
    // Gas Prepaid Income (100% Owner Share, 2026+) is carved out of Rental Income and paid wholly
    // to the owner, exactly like Miles Income, so the formulas carry it inside the miles term.
    const milesIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "milesIncome",
    ) +
    getMonthValue(
      data.incomeExpenses,
      month,
      "gasPrepaidOwnerIncome",
    );
    const childSeatIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "childSeatIncome",
    );
    const coolersIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "coolersIncome",
    );
    const insuranceWreckIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "insuranceWreckIncome",
    );
    const otherIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "otherIncome",
    );
    // Use calculated Negative Balance Carry Over (January 2019 will be 0, other Januaries use previous year's December)
    const negativeBalanceCarryOver = calculateNegativeBalanceCarryOver(month);
    const totalDirectDelivery = getTotalDirectDeliveryForMonth(month);
    const totalCogs = getTotalCogsForMonth(month);
    const totalReimbursedBills = getTotalReimbursedBillsForMonth(month);
    const totalParkingFeeLabor = getTotalParkingFeeLaborForMonth(month);

    const currentYear = parseInt(year, 10);
    const mode = monthModes[month] || 50;
    const isYear2026OrLater = currentYear >= 2026;
    const isYear2019To2025 = currentYear >= 2019 && currentYear <= 2025;

    // Year >= 2026
    if (isYear2026OrLater) {
      // 50:50 mode
      if (mode === 50) {
        // A) No ski racks income
        if (skiRacksIncome === 0) {
          const part1 =
            deliveryIncome +
            electricPrepaidIncome +
            gasPrepaidIncome +
            childSeatIncome +
            coolersIncome +
            insuranceWreckIncome +
            otherIncome +
            (smokingFines * 0.9 + skiRacksIncome * mgmtPercent) -
            totalReimbursedBills;
          const part2 =
            (rentalIncome +
              negativeBalanceCarryOver -
              deliveryIncome -
              electricPrepaidIncome -
              gasPrepaidIncome -
              smokingFines -
              milesIncome -
              skiRacksIncome -
              childSeatIncome -
              coolersIncome -
              insuranceWreckIncome -
              otherIncome -
              totalDirectDelivery -
              totalCogs) *
            mgmtPercent;
          const calculation = part1 + part2;
          return calculation >= 0 ? calculation : 0;
        }
        // B) If Car Management (GLA) is ski racks owner
        else if ((skiRacksOwner[month] || "GLA") === "GLA") {
          const part1 =
            deliveryIncome +
            electricPrepaidIncome +
            gasPrepaidIncome +
            childSeatIncome +
            coolersIncome +
            insuranceWreckIncome +
            otherIncome +
            skiRacksIncome +
            smokingFines * 0.9 -
            totalReimbursedBills;
          const part2 =
            (rentalIncome +
              negativeBalanceCarryOver -
              deliveryIncome -
              electricPrepaidIncome -
              gasPrepaidIncome -
              smokingFines -
              milesIncome -
              skiRacksIncome -
              childSeatIncome -
              coolersIncome -
              insuranceWreckIncome -
              otherIncome -
              totalDirectDelivery -
              totalCogs) *
            mgmtPercent;
          const calculation = part1 + part2;
          return calculation >= 0 ? calculation : 0;
        }
        // C) If Car Owner is ski racks owner
        else {
          const part1 =
            deliveryIncome +
            electricPrepaidIncome +
            gasPrepaidIncome +
            childSeatIncome +
            coolersIncome +
            insuranceWreckIncome +
            otherIncome +
            smokingFines * 0.9 -
            totalReimbursedBills;
          const part2 =
            (rentalIncome +
              negativeBalanceCarryOver -
              deliveryIncome -
              electricPrepaidIncome -
              gasPrepaidIncome -
              smokingFines -
              milesIncome -
              skiRacksIncome -
              childSeatIncome -
              coolersIncome -
              insuranceWreckIncome -
              otherIncome -
              totalDirectDelivery -
              totalCogs) *
            mgmtPercent;
          const calculation = part1 + part2;
          return calculation >= 0 ? calculation : 0;
        }
      }
      // 70:30 mode
      else {
        // A) No ski racks income
        if (skiRacksIncome === 0) {
          const part1 =
            deliveryIncome +
            electricPrepaidIncome +
            gasPrepaidIncome +
            skiRacksIncome * mgmtPercent +
            childSeatIncome +
            coolersIncome +
            insuranceWreckIncome +
            smokingFines * 0.9 +
            otherIncome -
            totalReimbursedBills +
            totalParkingFeeLabor;
          const part2 =
            (rentalIncome -
              deliveryIncome -
              electricPrepaidIncome -
              gasPrepaidIncome -
              milesIncome -
              skiRacksIncome -
              childSeatIncome -
              coolersIncome -
              insuranceWreckIncome -
              smokingFines -
              otherIncome) *
            mgmtPercent;
          const calculation = part1 + part2;
          return calculation >= 0 ? calculation : 0;
        }
        // B) If Car Management (GLA) is ski racks owner
        else if ((skiRacksOwner[month] || "GLA") === "GLA") {
          const part1 =
            deliveryIncome +
            electricPrepaidIncome +
            gasPrepaidIncome +
            skiRacksIncome +
            childSeatIncome +
            coolersIncome +
            insuranceWreckIncome +
            smokingFines * 0.9 +
            otherIncome -
            totalReimbursedBills +
            totalParkingFeeLabor;
          const part2 =
            (rentalIncome -
              deliveryIncome -
              electricPrepaidIncome -
              gasPrepaidIncome -
              milesIncome -
              skiRacksIncome -
              childSeatIncome -
              coolersIncome -
              insuranceWreckIncome -
              smokingFines -
              otherIncome) *
            mgmtPercent;
          const calculation = part1 + part2;
          return calculation >= 0 ? calculation : 0;
        }
        // C) If Car Owner is ski racks owner
        else {
          const part1 =
            deliveryIncome +
            electricPrepaidIncome +
            gasPrepaidIncome +
            childSeatIncome +
            coolersIncome +
            insuranceWreckIncome +
            smokingFines * 0.9 +
            otherIncome -
            totalReimbursedBills +
            totalParkingFeeLabor;
          const part2 =
            (rentalIncome -
              deliveryIncome -
              electricPrepaidIncome -
              gasPrepaidIncome -
              milesIncome -
              skiRacksIncome -
              childSeatIncome -
              coolersIncome -
              insuranceWreckIncome -
              smokingFines -
              otherIncome) *
            mgmtPercent;
          const calculation = part1 + part2;
          return calculation >= 0 ? calculation : 0;
        }
      }
    }
    // Year 2019-2025
    else if (isYear2019To2025) {
      // 50:50 mode
      if (mode === 50) {
        const part1 =
          deliveryIncome +
          electricPrepaidIncome +
          gasPrepaidIncome +
          smokingFines +
          (skiRacksIncome * mgmtPercent +
            childSeatIncome * mgmtPercent +
            coolersIncome * mgmtPercent +
            insuranceWreckIncome * mgmtPercent +
            otherIncome * mgmtPercent) -
          totalReimbursedBills;
        const part2 =
          (rentalIncome +
            negativeBalanceCarryOver -
            deliveryIncome -
            electricPrepaidIncome -
            gasPrepaidIncome -
            smokingFines -
            milesIncome -
            skiRacksIncome -
            childSeatIncome -
            coolersIncome -
            insuranceWreckIncome -
            otherIncome -
            totalDirectDelivery -
            totalCogs) *
          mgmtPercent;
        const calculation = part1 + part2;
        return calculation >= 0 ? calculation : 0;
      }
      // 70:30 mode
      else {
        const part1 =
          deliveryIncome +
          electricPrepaidIncome +
          gasPrepaidIncome +
          skiRacksIncome +
          childSeatIncome +
          coolersIncome +
          insuranceWreckIncome +
          smokingFines * 0.9 +
          otherIncome -
          totalReimbursedBills +
          totalParkingFeeLabor;
        const part2 =
          (rentalIncome -
            deliveryIncome -
            electricPrepaidIncome -
            gasPrepaidIncome -
            milesIncome -
            skiRacksIncome -
            childSeatIncome -
            coolersIncome -
            insuranceWreckIncome -
            smokingFines -
            otherIncome) *
          mgmtPercent;
        const calculation = part1 + part2;
        return calculation >= 0 ? calculation : 0;
      }
    }

    // Default (should not reach here, but return 0 for safety)
    return 0;
  };

  // Gas Reimbursement Income — 100% Host Share, NOT part of Rental Income. The
  // full amount is ADDED to the Car Management Split after the formula's $0
  // floor (2019+, where a split formula exists) and never pooled, so the Car
  // Owner Split does not move. Mirrors computeCarMonthSplits in the backend.
  const calculateCarManagementSplit = (month: number, percentOverride?: number): number => {
    const split = calculateCarManagementSplitFormula(month, percentOverride);
    if (!(parseInt(year, 10) >= 2019)) return split;
    // Gas Reimbursement + On-Trip + Post-Trip Charging Income: all 100% Host Share.
    const hostShareAddOnIncome = (["gasReimbursementIncome", "onTripChargingIncome", "postTripChargingIncome"] as const)
      .reduce(
        (sum, field) =>
          sum +
          (Number(getMonthValue(data.incomeExpenses, month, field)) || 0) +
          // Approved form amounts count too (as in computeCarMonthSplits).
          getFormAmount("income", field, month),
        0,
      );
    return split + hostShareAddOnIncome;
  };

  // Car Owner Split (no percent override) is computed server-side
  // (computeCarMonthSplits, the sole remaining implementation of the
  // formula) and returned per month on the I&E row as `computedCarOwnerSplit`
  // — read it directly instead of recomputing. Returns undefined if the
  // field is absent (the backend's own try/catch around this computation
  // failed), distinguished from a genuine 0 so a computation error doesn't
  // silently render as $0.00.
  //
  // NOTE: calculateCarOwnerSplit (below) is NOT fully replaced by this — the
  // GLA Split row (calculateGlaSplit, for GLA-owned cars) still needs the
  // owner formula run with an arbitrary percentOverride (the independently-
  // editable GLA %, not necessarily equal to the stored carOwnerSplit). The
  // backend's computedCarOwnerSplit only covers the stored-percent case; there
  // is no server-side equivalent for an arbitrary override, so
  // calculateCarOwnerSplit + src/lib/ownerSplit.ts stay in place to serve
  // that one remaining caller.
  const getComputedOwnerSplitFromApi = (month: number): number | undefined => {
    const monthRow = data.incomeExpenses?.find((x: any) => x && x.month === month);
    // The backend flags a month whose split computation threw. Treat that as
    // explicitly unavailable rather than inferring it from a missing field.
    if ((monthRow as any)?.splitsUnavailable === true) return undefined;
    const value = monthRow?.computedCarOwnerSplit;
    return typeof value === "number" ? value : undefined;
  };

  /**
   * Server-computed Car Management Split for a month, or undefined when the
   * backend could not compute it. Mirrors getComputedOwnerSplitFromApi.
   */
  const getComputedMgmtSplitFromApi = (month: number): number | undefined => {
    const monthRow = data.incomeExpenses?.find((x: any) => x && x.month === month);
    if ((monthRow as any)?.splitsUnavailable === true) return undefined;
    const value = (monthRow as any)?.computedCarManagementSplit;
    return typeof value === "number" ? value : undefined;
  };

  /**
   * Server-computed Car Management Total Expenses for a month, or undefined
   * when the backend could not compute it. This REPLACES the former local
   * calculateCarManagementTotalExpenses: the server now honours
   * mgmtTotalOverride (commit 59d7706) so the two agreed on all 240 rows of a
   * live parity check, and keeping a second copy of the formula only invited
   * the drift that produced that override bug in the first place.
   */
  const getComputedMgmtTotalExpensesFromApi = (month: number): number | undefined => {
    const monthRow = data.incomeExpenses?.find((x: any) => x && x.month === month);
    if ((monthRow as any)?.splitsUnavailable === true) return undefined;
    const value = (monthRow as any)?.computedCarManagementTotalExpenses;
    return typeof value === "number" ? value : undefined;
  };

  // Calculate Car Owner Split based on formula.
  // `percentOverride` (0–100) lets the GLA-owned GLA Split reuse this exact
  // formula with the GLA remainder % (100 − coHost%) in place of the owner %,
  // mirroring the Car Management / Car Owner Split structure.
  const calculateCarOwnerSplit = (month: number, percentOverride?: number): number => {
    // Use stored per-month %, fall back to the car's formulaSetting default
    const monthRow = data.incomeExpenses?.find((x: any) => x && x.month === month);
    const rawStored = monthRow?.carOwnerSplit;
    const defaultPct = data.formulaSetting?.carOwnerSplitPercent ?? 50;
    const storedPercent = (percentOverride != null)
      ? percentOverride
      : (rawStored != null)
        ? Number(rawStored)
        : defaultPct;
    const ownerPercent = storedPercent / 100; // Split percentage for owner

    const rentalIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "rentalIncome",
    );
    const deliveryIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "deliveryIncome",
    );
    const electricPrepaidIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "electricPrepaidIncome",
    );
    const smokingFines = getMonthValue(
      data.incomeExpenses,
      month,
      "smokingFines",
    );
    const gasPrepaidIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "gasPrepaidIncome",
    );
    const skiRacksIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "skiRacksIncome",
    );
    // Gas Prepaid Income (100% Owner Share, 2026+) is carved out of Rental Income and paid wholly
    // to the owner, exactly like Miles Income, so the formulas carry it inside the miles term.
    const milesIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "milesIncome",
    ) +
    getMonthValue(
      data.incomeExpenses,
      month,
      "gasPrepaidOwnerIncome",
    );
    const childSeatIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "childSeatIncome",
    );
    const coolersIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "coolersIncome",
    );
    const insuranceWreckIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "insuranceWreckIncome",
    );
    const otherIncome = getMonthValue(
      data.incomeExpenses,
      month,
      "otherIncome",
    );
    // Manual + approved form amount, as computeCarMonthSplits counts it.
    // Guest Cancellation is carved out of Rental Income like Miles Income
    // (computeOwnerSplit subtracts it from the rental pool and pays it 100% to
    // the owner); Income Other Credit is 100% owner, outside Rental Income.
    const guestCancellationIncome =
      getMonthValue(data.incomeExpenses, month, "guestCancellationIncome") +
      getFormAmount("income", "guestCancellationIncome", month);
    const otherCreditIncome =
      getMonthValue(data.incomeExpenses, month, "otherCreditIncome") +
      getFormAmount("income", "otherCreditIncome", month);
    // Use calculated Negative Balance Carry Over (January 2019 will be 0, other Januaries use previous year's December)
    const negativeBalanceCarryOver = calculateNegativeBalanceCarryOver(month);
    const totalDirectDelivery = getTotalDirectDeliveryForMonth(month);
    const totalCogs = getTotalCogsForMonth(month);
    const totalParkingFeeLabor = getTotalParkingFeeLaborForMonth(month);

    const currentYear = parseInt(year, 10);
    const mode = monthModes[month] || 50;

    return computeOwnerSplit({
      year: currentYear,
      mode,
      ownerPercent,
      skiRacksOwner: (skiRacksOwner[month] || "GLA") === "GLA" ? "GLA" : "CAR_OWNER",
      rentalIncome,
      deliveryIncome,
      electricPrepaidIncome,
      smokingFines,
      gasPrepaidIncome,
      skiRacksIncome,
      milesIncome,
      childSeatIncome,
      coolersIncome,
      insuranceWreckIncome,
      otherIncome,
      guestCancellationIncome,
      otherCreditIncome,
      negativeBalanceCarryOver,
      totalDirectDelivery,
      totalCogs,
      totalParkingFeeLabor,
    });
  };

  // ===== CO-HOSTING SPLIT (per PM rule) =====
  const getCarOwnerPercent = (month: number): number => {
    const monthRow = data.incomeExpenses?.find((x: any) => x && x.month === month);
    const stored = monthRow?.carOwnerSplit;
    const def = data.formulaSetting?.carOwnerSplitPercent ?? 50;
    return stored != null ? Number(stored) : Number(def);
  };

  const getCarManagementPercent = (month: number): number => {
    const monthRow = data.incomeExpenses?.find((x: any) => x && x.month === month);
    const stored = monthRow?.carManagementSplit;
    const def = data.formulaSetting?.carManagementSplitPercent ?? 50;
    return stored != null ? Number(stored) : Number(def);
  };

  // Co-Host % — its OWN editable per-month field (`coHostSplit`), independent of
  // the Car Management Split %. Per @Jin, for a GLA-owned car the Co-Host Split
  // uses the SAME formula as the CAR MANAGEMENT Split, but the % must be
  // separately editable — so the default seeds from the Car Management % when
  // GLA-owned (else the car/year `coHostSplitPercent`, then 0) and the admin can
  // override it per month without touching the Car Management Split row.
  const getCoHostPercent = (month: number): number => {
    const monthRow = data.incomeExpenses?.find((x: any) => x && x.month === month);
    const stored = monthRow?.coHostSplit;
    if (stored != null) return Number(stored);
    if (isGlaOwned) return getCarManagementPercent(month);
    return Number((data as any).formulaSetting?.coHostSplitPercent ?? 0);
  };

  // GLA % — its OWN editable per-month field (`glaSplit`) ONLY for a GLA-owned
  // car, where the GLA Split uses the SAME formula as the CAR OWNER Split (so
  // it defaults to the Car Owner %). For an externally-owned car, GLA % is
  // ALWAYS the derived remainder of the co-host % — never read from the
  // `glaSplit` column. Editing GLA Split there redirects the save to
  // `coHostSplit = 100 - value` (see ModalEditIncomeExpense's
  // convertGlaToCoHost) and never writes/clears `glaSplit` itself, so a
  // pre-existing (now-stale) glaSplit value from before that redirect existed
  // would otherwise silently override a freshly-saved co-host % forever —
  // exactly the "changed % to 0 but it still shows the old %" bug (Cathy,
  // 2026-07, Kia Rio 2019).
  const getGlaSplitPercent = (month: number): number => {
    if (!isGlaOwned) return 100 - getCoHostPercent(month);
    const monthRow = data.incomeExpenses?.find((x: any) => x && x.month === month);
    const stored = monthRow?.glaSplit;
    if (stored != null) return Number(stored);
    return getCarOwnerPercent(month);
  };

  // Per-month split-type selector (GLA-owned cars only). When a month is set to
  // "coHost", the Car Management/Owner Split rows show $0 for that month; when
  // "mgmtOwner" (default), the Co-Host/GLA Split rows show $0. For non-GLA-owned
  // cars there is no toggle — both pairs compute as before.
  const getSplitType = (month: number): "coHost" | "mgmtOwner" =>
    (splitTypeByMonth?.[month] as "coHost" | "mgmtOwner") || "mgmtOwner";
  // Is the Co-Hosting Split active (non-zero) for this month?
  //  • ownership 'none'  → DEACTIVATED (zero) — no ownership selected.
  //  • ownership 'other' → active (external co-hosting account).
  //  • ownership 'gla'   → active only when the month is set to "coHost".
  const isCoHostActive = (month: number): boolean => {
    if (ownership === "none") return false;
    if (isGlaOwned) return getSplitType(month) === "coHost";
    return true; // 'other'
  };
  // Is the Car Management/Owner Split active (non-zero) for this month?
  // Unchanged: always active unless a GLA-owned car's month is set to "coHost".
  // (For 'none'/'other' there is no per-month toggle, so it stays active.)
  const isMgmtOwnerActive = (month: number): boolean =>
    !isGlaOwned || getSplitType(month) === "mgmtOwner";
  // Owned by another person: the co-host manages the car, so the whole
  // Car Management Split is shown through the Co-Host/GLA rows above. The
  // Car Management Split row itself displays $0 (display only — the Co-Host
  // and GLA splits are still derived from the real management amount).
  const isMgmtRowShown = (month: number): boolean =>
    ownership !== "other" && isMgmtOwnerActive(month);

  // Co-Host Split amount for a month.
  //  • GLA-owned car: SAME formula as the CAR MANAGEMENT Split, driven by the
  //    independently-editable co-host % (via percentOverride).
  //  • Owned by another person: cohost% × Car Management Split.
  const calculateCoHostSplit = (month: number): number => {
    if (isGlaOwned) {
      return calculateCarManagementSplit(month, getCoHostPercent(month));
    }
    const coHostPct = getCoHostPercent(month);
    return calculateCarManagementSplit(month) * (coHostPct / 100);
  };

  // GLA Split amount.
  //  • GLA-owned car: SAME formula as the CAR OWNER Split, driven by the
  //    independently-editable GLA % (via percentOverride).
  //  • Owned by another person: remainder of the Car Management Split.
  const calculateGlaSplit = (month: number): number => {
    if (isGlaOwned) {
      return calculateCarOwnerSplit(month, getGlaSplitPercent(month));
    }
    const coHostPct = getCoHostPercent(month);
    return calculateCarManagementSplit(month) * (1 - coHostPct / 100);
  };

  // Car Management Total Expenses is no longer computed here — the five call
  // sites read the server's computedCarManagementTotalExpenses via
  // getComputedMgmtTotalExpensesFromApi above. The local copy was deleted once
  // the server started honouring mgmtTotalOverride (commit 59d7706), which was
  // the one divergence a 240-row live parity check had found; keeping a second
  // implementation of the same money formula is what allowed that drift.

  // Calculate Car Owner Total Expenses:
  // In 30:70 mode: "TOTAL OPERATING EXPENSE (Direct Delivery)" + "TOTAL OPERATING EXPENSE (COGS - Per Vehicle)" + "Total Parking Fee & Labor Cleaning"
  // In 50:50 mode: ("TOTAL OPERATING EXPENSE (Direct Delivery)" + "TOTAL OPERATING EXPENSE (COGS - Per Vehicle)") * "Car Owner Split %"
  const calculateCarOwnerTotalExpenses = (month: number): number => {
    // Use manually-entered override when present (matches v3 behaviour)
    const override = Number(getMonthValue(data.incomeExpenses, month, "ownerTotalOverride"));
    if (override > 0) return override;

    const totalDirectDelivery = getTotalDirectDeliveryForMonth(month);
    const totalCogs = getTotalCogsForMonth(month);

    // Get the mode for this month
    const mode = monthModes[month] || 50;

    if (mode === 70) {
      // 30:70 mode: Direct Delivery + COGS + Total Parking Fee & Labor Cleaning
      const totalParkingFeeLabor = getTotalParkingFeeLaborForMonth(month);
      return totalDirectDelivery + totalCogs + totalParkingFeeLabor;
    } else {
      // 50:50 mode: (Direct Delivery + COGS) * Car Owner Split %
      // Unset falls back to the car's default — the same rule the server's
      // mgmt-expenses computation applies (admin-routes.ts, the computed*
      // block); the local mgmt copy that used to carry this comment was
      // deleted in favour of computedCarManagementTotalExpenses.
      const ownerRow = data.incomeExpenses?.find((x: any) => x && x.month === month);
      const rawOwnerStored = ownerRow?.carOwnerSplit;
      const storedOwnerPercent =
        rawOwnerStored != null
          ? Number(rawOwnerStored)
          : (data.formulaSetting?.carOwnerSplitPercent ?? 50);
      const ownerPercent = storedOwnerPercent / 100; // Convert percentage to decimal
      return (totalDirectDelivery + totalCogs) * ownerPercent;
    }
  };

  // Helper function to get split for a specific month
  const getSplitForMonth = (month: number) => {
    const mode = monthModes[month];
    if (mode === 70) {
      return { mgmt: 30, owner: 70 }; // 70 mode = 30:70 split (Car Management : Car Owner)
    }
    return { mgmt: 50, owner: 50 }; // 50 mode = 50:50 split
  };

  return (
    // `min-w-0` + `w-full` guarantee this wrapper fills—but never exceeds—the
    // width of whatever flex/grid ancestor it's dropped into. Without it, the
    // table's intrinsic min-width (Category + 12 months + Total) would push the
    // wrapper wider than its parent, cascading horizontal overflow up to the
    // window and making the sticky Category/Total columns scroll off-screen.
    //
    // IMPORTANT: we intentionally do NOT set `overflow-hidden` on this outer
    // wrapper. Doing so would create a second sticky-scroll-container above the
    // inner scroll div, which (together with `border-collapse: collapse`) causes
    // Chrome to anchor sticky <td>s to this outer wrapper—so they scroll away
    // with the content instead of pinning. We let the inner scroll container
    // own both the clipping and the sticky positioning.
    <div className="w-full min-w-0 bg-card border border-border rounded-lg">
      <nav aria-label="Financial report sections" className="flex flex-wrap gap-2 border-b p-3">
        {Object.entries(reportSections).filter(([key,section]) =>
          (key !== 'officeSupport' || isAllCarsView) && (!isEmployeeView || isSectionAllowedForEmployee(section.title))
        ).map(([key,section]) => <button key={key} type="button" className="rounded-md border px-3 py-2 text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary"
          onClick={() => {setExpandedSections(previous=>({...previous,[key]:true}));requestAnimationFrame(()=>document.getElementById(`report-${key}`)?.scrollIntoView({block:'start'}));}}>{section.label}</button>)}
      </nav>
      {/* Co-Hosting: tri-state ownership selector (per-car only). The Co-Host
          Split formula is only active when an ownership option is selected; if
          NONE is selected the Co-Host Split is deactivated (zero). */}
      {!isAllCars && (
        <div className="flex flex-wrap items-center gap-3 px-3 py-2 border-b border-border">
          <span className="text-sm font-medium">Ownership:</span>
          <span className="text-xs italic text-muted-foreground">(for Co-Hosting only)</span>
          {([
            { value: "gla", label: "Owned by GLA" },
            { value: "other", label: "Owned by another person" },
            { value: "none", label: "None" },
          ] as { value: Ownership; label: string }[]).map((opt) => (
            <label
              key={opt.value}
              className={cn(
                "flex items-center gap-1.5 text-sm select-none",
                isReadOnly || savingGlaOwned
                  ? "cursor-not-allowed opacity-60"
                  : "cursor-pointer",
              )}
            >
              <input
                type="radio"
                name={`car-ownership-${carId}`}
                checked={ownership === opt.value}
                disabled={isReadOnly || savingGlaOwned}
                onChange={() => handleSetOwnership(opt.value)}
              />
              <span>{opt.label}</span>
            </label>
          ))}
          <span
            className={cn(
              "text-xs px-2 py-0.5 rounded-full font-medium",
              ownership === "gla"
                ? "bg-green-100 text-green-700"
                : ownership === "other"
                  ? "bg-amber-100 text-amber-700"
                  : "bg-gray-100 text-gray-600",
            )}
          >
            {ownership === "gla"
              ? "GLA-Owned"
              : ownership === "other"
                ? "Owned by another person"
                : "Co-Host Split inactive"}
          </span>
          {savingGlaOwned && <span className="text-xs text-muted-foreground">saving…</span>}
          {/* Co-Hosting note — free-text, for co-hosting context only. Saves on
              blur / Enter; does not affect any split formula. */}
          <div className="flex items-center gap-1.5 ml-auto min-w-0">
            <span className="text-sm font-medium whitespace-nowrap">Co-Host Note:</span>
            <input
              type="text"
              value={coHostNote}
              disabled={isReadOnly || savingCoHostNote}
              onChange={(e) => setCoHostNote(e.target.value)}
              onBlur={saveCoHostNote}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              }}
              placeholder="Add a note for co-hosting…"
              className={cn(
                "text-sm px-2 py-1 rounded border border-border bg-background",
                "w-64 max-w-full",
                isReadOnly || savingCoHostNote
                  ? "cursor-not-allowed opacity-60"
                  : "",
              )}
            />
            {savingCoHostNote && (
              <span className="text-xs text-muted-foreground">saving…</span>
            )}
          </div>
        </div>
      )}
      {/*
        Single scroll container for both axes with a bounded height so that
        position: sticky on the header row (top), the Category column (left),
        and the Total column (right) all have a real scrolling ancestor.
        `rounded-lg` here keeps the card's rounded corners clipping the table
        now that the outer wrapper no longer uses `overflow-hidden`.
      */}
      <div className="overflow-auto max-h-[calc(100vh-180px)] rounded-lg">
        <table className="w-full border-collapse text-xs">
          {/* Table Header */}
          {/*
            `md:sticky` — the column/row freeze only activates on desktop widths
            (md breakpoint = 768 px). On smaller/mobile screens the header row
            and Category/Total columns scroll normally with the table.
          */}
          <thead className="md:sticky md:top-0 md:z-40 bg-muted">
            <tr>
              <th className="md:sticky md:left-0 md:z-50 bg-muted border-r border-border px-2 py-1.5 text-left text-foreground min-w-[150px] max-w-[180px]">
                Category
              </th>
              {MONTHS.map((month, index) => {
                const monthNum = index + 1;
                const currentYear = parseInt(year, 10);
                const showSkiRacksToggle = currentYear >= 2026;
                const currentMode = monthModes[monthNum] || 50;
                const currentSkiRacksOwner = skiRacksOwner[monthNum] || "GLA";
                const hasSkiRacksIncome =
                  getMonthValue(
                    data.incomeExpenses,
                    monthNum,
                    "skiRacksIncome",
                  ) > 0;
                return (
                  <th
                    key={month}
                    className="border-l border-border px-1 py-1.5 text-center min-w-[75px]"
                  >
                    <div className="flex flex-col items-center gap-1">
                      <span className="text-foreground text-[10px]">
                        {month} {year}
                      </span>
                      {/* Split-mode / ski-racks-owner toggles are editing controls.
                          Hide them entirely on the read-only /admin/income-expenses
                          page per UX: users only need to see values there. They
                          remain available in editable contexts (e.g. view-car). */}
                      {!isReadOnly && (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => toggleMonthMode(monthNum)}
                            disabled={isSavingMode}
                            className={cn(
                              "px-2 py-0.5 rounded-full text-[10px] font-semibold transition-all duration-200",
                              "disabled:opacity-50 disabled:cursor-not-allowed",
                              currentMode === 50
                                ? "bg-green-600 text-white hover:bg-green-700 active:bg-green-800 shadow-lg shadow-green-600/50"
                                : "bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800 shadow-lg shadow-blue-600/50",
                              isSavingMode && "animate-pulse",
                            )}
                            title={
                              isSavingMode
                                ? "Saving mode change..."
                                : `Click to toggle between 50:50 (green) and 30:70 (blue) split`
                            }
                          >
                            {isSavingMode ? "..." : currentMode}
                          </button>
                          {/* Per-month Co-Host (CH) vs Management/Owner (MO)
                              selector — GLA-owned cars only. CH → only the
                              Co-Hosting Split rows carry value that month;
                              MO → only the Car Management/Owner Split rows. */}
                          {isGlaOwned && (
                            <button
                              onClick={() => toggleSplitType(monthNum)}
                              disabled={isSavingSplitType}
                              className={cn(
                                "px-2 py-0.5 rounded-full text-[10px] font-semibold transition-all duration-200 min-w-[26px]",
                                "disabled:opacity-50 disabled:cursor-not-allowed",
                                getSplitType(monthNum) === "coHost"
                                  ? "bg-teal-600 text-white hover:bg-teal-700 active:bg-teal-800 shadow-lg shadow-teal-600/50"
                                  : "bg-slate-600 text-white hover:bg-slate-700 active:bg-slate-800 shadow-lg shadow-slate-600/50",
                                isSavingSplitType && "animate-pulse",
                              )}
                              title={
                                isSavingSplitType
                                  ? "Saving split type..."
                                  : getSplitType(monthNum) === "coHost"
                                    ? "This month uses the Co-Hosting Split (click to switch to Management/Owner). Car Management & Car Owner show $0."
                                    : "This month uses the Car Management/Owner Split (click to switch to Co-Host). Co-Host & GLA show $0."
                              }
                            >
                              {isSavingSplitType ? "..." : getSplitType(monthNum) === "coHost" ? "CH" : "MO"}
                            </button>
                          )}
                          {showSkiRacksToggle && hasSkiRacksIncome && (
                            <button
                              onClick={() => toggleSkiRacksOwner(monthNum)}
                              disabled={isSavingSkiRacksOwner}
                              className={cn(
                                "px-2 py-0.5 rounded-full text-xs font-semibold transition-all duration-200 min-w-[24px]",
                                "disabled:opacity-50 disabled:cursor-not-allowed",
                                currentSkiRacksOwner === "GLA"
                                  ? "bg-purple-600 text-white hover:bg-purple-700 active:bg-purple-800 shadow-lg shadow-purple-600/50"
                                  : "bg-orange-600 text-white hover:bg-orange-700 active:bg-orange-800 shadow-lg shadow-orange-600/50",
                                isSavingSkiRacksOwner && "animate-pulse",
                              )}
                              title={
                                isSavingSkiRacksOwner
                                  ? "Saving ski racks owner..."
                                  : `Click to toggle ski racks owner: ${currentSkiRacksOwner === "GLA" ? "Management/GLA (purple)" : "Owner (orange)"}`
                              }
                            >
                              {isSavingSkiRacksOwner
                                ? "..."
                                : currentSkiRacksOwner === "GLA"
                                  ? "M"
                                  : "O"}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </th>
                );
              })}
              <th className="md:sticky md:right-0 md:z-50 border-l border-border px-1 py-1.5 text-center text-foreground min-w-[75px] bg-card font-bold">
                Total
              </th>
            </tr>
          </thead>

          <tbody>
            {/* CO-HOSTING SPLIT — visual scaffold per PM (calculation logic TBD).
                Admin + co-host only: this IncomeExpenseTable is the admin/co-host
                view; regular clients use client/_components/IncomeExpensesSection,
                so this section is naturally hidden from clients. Rows mirror the
                Car Management / Car Owner split layout. Amounts are placeholders
                (0) until the PM confirms the formula; percentages read from the
                stored co-host split fields when present. */}
            <CategorySection
              title="CO-HOSTING SPLIT"
              isExpanded={expandedSections.coHostingSplit}
              onToggle={() => toggleSection("coHostingSplit")}
            >
              {/* Co-Host Split — listed first per client. Same amount FORMULA as
                  the CAR MANAGEMENT Split (GLA-owned) / cohost% × Car Mgmt Split
                  (else), but the % is its OWN editable field (`coHostSplit`) so it
                  can be set independently of the Car Management Split %. Editable
                  in both ownership cases (the percent default seeds from the
                  Car Management %). */}
              <CategoryRow
                label="Co-Host Split"
                values={MONTHS.map((_, i) => {
                  const monthNum = i + 1;
                  // All-Cars view: the per-car co-host formula can't be re-run on
                  // aggregated inputs, so use the backend-summed `coHostIncome`
                  // (sum of each car's computed co-host split).
                  if (isAllCarsView)
                    return getMonthValue(data.incomeExpenses, monthNum, "coHostIncome");
                  return isCoHostActive(monthNum) ? roundToPhp2Dp(calculateCoHostSplit(monthNum)) : 0;
                })}
                percentageValues={MONTHS.map((_, i) =>
                  isCoHostActive(i + 1) ? getCoHostPercent(i + 1) : 0,
                )}
                category="income"
                field="coHostSplit"
                isEditablePerMonth={() => !isReadOnly && !isAllCarsView}
                formatType={isAllCarsView ? undefined : "managementSplit"}
                monthModes={monthModes}
                showAmountAndPercentage={!isAllCarsView}
                // Rental income is the denominator for all four split rows, so
                // the percentages are comparable side by side and Co-Host does
                // not inherit a dash whenever management is unavailable.
                annualPercentOverride={
                  isAllCarsView
                    ? undefined
                    : computeAnnualSplitPercent(
                        MONTHS.map((_, i) =>
                          isCoHostActive(i + 1)
                            ? roundToPhp2Dp(calculateCoHostSplit(i + 1))
                            : 0,
                        ),
                        MONTHS.map((_, i) =>
                          getMonthValue(data.incomeExpenses, i + 1, "rentalIncome"),
                        ),
                      )
                }
              />
              {/* GLA Split — same FORMULA as the CAR OWNER Split (GLA-owned) /
                  remainder of Car Mgmt Split (else). Editable in BOTH ownership
                  cases via its own field (`glaSplit`). For an externally-owned car
                  the GLA % and Co-Host % are the two halves of one split, so the
                  modal's handleSave writes the inverse to `coHostSplit`
                  (GLA% + coHost% = 100) and the Co-Host row re-derives from it. */}
              <CategoryRow
                label="GLA Split"
                values={MONTHS.map((_, i) => {
                  const monthNum = i + 1;
                  // All-Cars view: use the backend-summed `glaIncome`.
                  if (isAllCarsView)
                    return getMonthValue(data.incomeExpenses, monthNum, "glaIncome");
                  return isCoHostActive(monthNum) ? roundToPhp2Dp(calculateGlaSplit(monthNum)) : 0;
                })}
                percentageValues={MONTHS.map((_, i) =>
                  isCoHostActive(i + 1) ? getGlaSplitPercent(i + 1) : 0,
                )}
                category="income"
                field="glaSplit"
                isEditablePerMonth={() => !isReadOnly && !isAllCarsView}
                formatType={isAllCarsView ? undefined : "ownerSplit"}
                monthModes={monthModes}
                showAmountAndPercentage={!isAllCarsView}
                annualPercentOverride={
                  isAllCarsView
                    ? undefined
                    : computeAnnualSplitPercent(
                        MONTHS.map((_, i) =>
                          isCoHostActive(i + 1)
                            ? roundToPhp2Dp(calculateGlaSplit(i + 1))
                            : 0,
                        ),
                        MONTHS.map((_, i) =>
                          getMonthValue(data.incomeExpenses, i + 1, "rentalIncome"),
                        ),
                      )
                }
              />
            </CategorySection>

            {/* CAR MANAGEMENT - OWNER SPLIT */}
            <CategorySection
              title="CAR MANAGEMENT - OWNER SPLIT"
              isExpanded={expandedSections.managementOwner}
              onToggle={() => toggleSection("managementOwner")}
            >
              {/* Car Management Split - Shows calculated amount + percentage.
                  Follow GLA-V3 decimal handling: each month's computed split
                  is rounded to 2dp at the source (same as GLA-V3's PHP
                  `number_format((float)$x, 2, ".", "")` before saving to DB),
                  so the per-month cells and the yearly total are computed
                  from identical 2dp values. CategoryRow's summedTotal then
                  sums these exact 2dp values - no sub-cent drift.

                  In All Cars mode the per-car formula cannot be re-run on
                  aggregated inputs (each car has its own split %, mode, and
                  ski-racks owner), so use the backend-precomputed
                  `mgmtIncome` / `ownerIncome` — these are summed per-car
                  results matching GLA-V3's SUM-of-stored-splits semantics. */}
              <CategoryRow
                label="Car Management Split"
                values={MONTHS.map((_, i) => {
                  const monthNum = i + 1;
                  // GLA-owned month set to Co-Host → this row is unused ($0).
                  if (!isMgmtRowShown(monthNum)) return 0;
                  return isAllCarsView
                    ? getMonthValue(data.incomeExpenses, monthNum, "mgmtIncome")
                    : getComputedMgmtSplitFromApi(monthNum) ?? null;
                })}
                percentageValues={MONTHS.map((_, i) => {
                  const monthNum = i + 1;
                  if (!isMgmtRowShown(monthNum)) return 0;
                  // Stored % or the car's default — the same % the amount above
                  // is computed with. getMonthValue showed 0% for months with no
                  // saved split while the dollars used the default.
                  return getCarManagementPercent(monthNum);
                })}
                category="income"
                field="carManagementSplit"
                isEditablePerMonth={(m) => !isReadOnly && isMgmtOwnerActive(m)}
                formatType={isAllCarsView ? undefined : "managementSplit"}
                monthModes={monthModes}
                showAmountAndPercentage={!isAllCarsView}
                // undefined from getComputedMgmtSplitFromApi means the backend
                // could not compute that month — passed through as-is so the
                // annual figure dashes rather than summing what did compute.
                annualPercentOverride={
                  isAllCarsView
                    ? undefined
                    : computeAnnualSplitPercent(
                        MONTHS.map((_, i) =>
                          isMgmtRowShown(i + 1)
                            ? getComputedMgmtSplitFromApi(i + 1)
                            : 0,
                        ),
                        MONTHS.map((_, i) =>
                          getMonthValue(data.incomeExpenses, i + 1, "rentalIncome"),
                        ),
                      )
                }
              />
              {/* Car Owner Split - Same treatment as Car Management Split. */}
              <CategoryRow
                label="Car Owner Split"
                values={MONTHS.map((_, i) => {
                  const monthNum = i + 1;
                  // GLA-owned month set to Co-Host → this row is unused ($0).
                  if (!isMgmtOwnerActive(monthNum)) return 0;
                  return isAllCarsView
                    ? getMonthValue(
                        data.incomeExpenses,
                        monthNum,
                        "ownerIncome",
                      )
                    : getComputedOwnerSplitFromApi(monthNum) ?? null;
                })}
                percentageValues={MONTHS.map((_, i) => {
                  const monthNum = i + 1;
                  if (!isMgmtOwnerActive(monthNum)) return 0;
                  return getCarOwnerPercent(monthNum);
                })}
                category="income"
                field="carOwnerSplit"
                isEditablePerMonth={(m) => !isReadOnly && isMgmtOwnerActive(m)}
                formatType={isAllCarsView ? undefined : "ownerSplit"}
                monthModes={monthModes}
                showAmountAndPercentage={!isAllCarsView}
                isLoading={isLoading}
                annualPercentOverride={
                  isAllCarsView
                    ? undefined
                    : computeAnnualSplitPercent(
                        MONTHS.map((_, i) =>
                          isMgmtOwnerActive(i + 1)
                            ? getComputedOwnerSplitFromApi(i + 1)
                            : 0,
                        ),
                        MONTHS.map((_, i) =>
                          getMonthValue(data.incomeExpenses, i + 1, "rentalIncome"),
                        ),
                      )
                }
              />
            </CategorySection>

            {/* INCOME & EXPENSES */}
            <CategorySection
              title="INCOME"
              isExpanded={expandedSections.incomeExpenses}
              onToggle={() => toggleSection("incomeExpenses")}
            >
              <CategoryRow
                label="Income Car Rentals - Turo (Trip Income)"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.incomeExpenses, i + 1, "rentalIncome"),
                )}
                category="income"
                field="rentalIncome"
                isHighlighted
              />
              {/* Income Shares (Cathy, 2026-11-26): these rows are already part
                  of Trip Income, carved out of it to show who keeps each piece.
                  Sub-categories A–Z. */}
              <tr className="bg-muted/60">
                <td colSpan={14} className="md:sticky md:left-0 px-2 py-1.5 text-xs font-semibold text-foreground">
                  Income Shares
                </td>
              </tr>
              <CategoryRow
                label="Income Car Seats"
                splitLabel={shareNote("childSeatIncome")}
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.incomeExpenses, i + 1, "childSeatIncome"),
                )}
                category="income"
                field="childSeatIncome"
              />
              <CategoryRow
                label="Income Coolers/Camp Chairs"
                splitLabel={shareNote("coolersIncome")}
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.incomeExpenses, i + 1, "coolersIncome"),
                )}
                category="income"
                field="coolersIncome"
              />
              <CategoryRow
                label="Income Delivery"
                splitLabel={shareNote("deliveryIncome")}
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.incomeExpenses, i + 1, "deliveryIncome"),
                )}
                category="income"
                field="deliveryIncome"
              />
              <CategoryRow
                label="Income Electric Prepaid"
                splitLabel={shareNote("electricPrepaidIncome")}
                values={MONTHS.map((_, i) =>
                  getMonthValue(
                    data.incomeExpenses,
                    i + 1,
                    "electricPrepaidIncome",
                  ),
                )}
                category="income"
                field="electricPrepaidIncome"
              />
              <CategoryRow
                label="Income Gas Prepaid"
                splitLabel={shareNote("gasPrepaidIncome")}
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.incomeExpenses, i + 1, "gasPrepaidIncome"),
                )}
                category="income"
                field="gasPrepaidIncome"
              />
              {/* Gas Prepaid Income — 100% Owner Share takes effect from 2026. */}
              {parseInt(year, 10) >= 2026 && (
                <CategoryRow
                  label="Income Gas Prepaid"
                  splitLabel={shareNote("gasPrepaidOwnerIncome")}
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.incomeExpenses, i + 1, "gasPrepaidOwnerIncome"),
                  )}
                  category="income"
                  field="gasPrepaidOwnerIncome"
                />
              )}
              <CategoryRow
                label="Income Guest Cancellation"
                splitLabel={shareNote("guestCancellationIncome")}
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.incomeExpenses, i + 1, "guestCancellationIncome"),
                )}
                category="income"
                field="guestCancellationIncome"
              />
              <CategoryRow
                label="Income Miles"
                splitLabel={shareNote("milesIncome")}
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.incomeExpenses, i + 1, "milesIncome"),
                )}
                category="income"
                field="milesIncome"
              />
              <CategoryRow
                label="Income Other Turo"
                splitLabel={shareNote("otherIncome")}
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.incomeExpenses, i + 1, "otherIncome"),
                )}
                category="income"
                field="otherIncome"
              />
              <CategoryRow
                label="Income Ski Racks"
                splitLabel={shareNote("skiRacksIncome")}
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.incomeExpenses, i + 1, "skiRacksIncome"),
                )}
                category="income"
                field="skiRacksIncome"
              />
              <CategoryRow
                label="Income Smoking Fines"
                splitLabel={shareNote("smokingFines")}
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.incomeExpenses, i + 1, "smokingFines"),
                )}
                category="income"
                field="smokingFines"
              />
              <CategoryRow
                label="Income Turo Claims & Insurance Payments"
                splitLabel={shareNote("insuranceWreckIncome")}
                values={MONTHS.map((_, i) =>
                  getMonthValue(
                    data.incomeExpenses,
                    i + 1,
                    "insuranceWreckIncome",
                  ),
                )}
                category="income"
                field="insuranceWreckIncome"
              />
              {/* Income Other Credit is NOT part of Trip Income: a credit GLA
                  pays the car owner (Cathy, 2026-11-26). */}
              <tr className="bg-muted/60">
                <td colSpan={14} className="md:sticky md:left-0 px-2 py-1.5 text-xs font-semibold text-foreground">
                  Owner Credit (not in Trip Income)
                </td>
              </tr>
              <CategoryRow
                label="Income Other Credit"
                splitLabel={shareNote("otherCreditIncome")}
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.incomeExpenses, i + 1, "otherCreditIncome"),
                )}
                category="income"
                field="otherCreditIncome"
              />
              {/* Reimbursed Income (Cathy, 2026-11-26): the 100% Host Share
                  reimbursement rows, grouped under their own sub-heading. */}
              <tr className="bg-muted/60">
                <td colSpan={14} className="md:sticky md:left-0 px-2 py-1.5 text-xs font-semibold text-foreground">
                  Reimbursed Income
                </td>
              </tr>
              <CategoryRow
                label="Income Gas Reimbursed"
                splitLabel={shareNote("gasReimbursementIncome")}
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.incomeExpenses, i + 1, "gasReimbursementIncome"),
                )}
                category="income"
                field="gasReimbursementIncome"
              />
              <CategoryRow
                label="Income EV On-Trip Charging Reimbursed"
                splitLabel={shareNote("onTripChargingIncome")}
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.incomeExpenses, i + 1, "onTripChargingIncome"),
                )}
                category="income"
                field="onTripChargingIncome"
              />
              <CategoryRow
                label="Income EV Post-Trip Charging Reimbursed"
                splitLabel={shareNote("postTripChargingIncome")}
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.incomeExpenses, i + 1, "postTripChargingIncome"),
                )}
                category="income"
                field="postTripChargingIncome"
              />
              {/* Car Management Other Income (Cathy, 2026-12-08): what GLA
                  earns on the charges it passes to car owners, with the
                  charged/paid lines each one comes from. All Cars only — the
                  paid amounts are entered once for the whole fleet. The EBITDA
                  section below lists the four main lines. */}
              {isAllCarsView && (
                <>
                  <tr className="bg-muted/60">
                    <td colSpan={14} className="md:sticky md:left-0 px-2 py-1.5 text-xs font-semibold text-foreground">
                      Car Management Other Income
                    </td>
                  </tr>
                  <CategoryRow
                    label="Income Car Insurance (charged to car owners minus paid)"
                    values={MONTHS.map((_, i) => getEbitdaInsuranceIncomeForMonth(i + 1))}
                    isEditable={false}
                  />
                  <CategoryRow
                    label={"\u00A0\u00A0\u00A0\u00A0Charged to car owners ($140 per car)"}
                    // Same as COGS Car Insurance; shown to explain the line above.
                    values={MONTHS.map((_, i) => getEbitdaInsuranceChargedForMonth(i + 1))}
                    isEditable={false}
                  />
                  <CategoryRow
                    label={"\u00A0\u00A0\u00A0\u00A0Paid (QuickBooks Insurance Car Fleet)"}
                    // Manual entry from QuickBooks, stored on the All Cars row.
                    values={MONTHS.map((_, i) => getEbitdaInsurancePaidForMonth(i + 1))}
                    category="officeSupport"
                    field="carInsurancePaid"
                    isEditable={true}
                    alwaysEditable
                  />
                  <CategoryRow
                    label="Income GPS System (charged to car owners minus paid)"
                    values={MONTHS.map((_, i) => getEbitdaGpsIncomeForMonth(i + 1))}
                    isEditable={false}
                  />
                  <CategoryRow
                    label={"\u00A0\u00A0\u00A0\u00A0Charged to car owners (GPS System in our software)"}
                    // Same as COGS GPS System; shown to explain the line above.
                    values={MONTHS.map((_, i) => getEbitdaGpsChargedForMonth(i + 1))}
                    isEditable={false}
                  />
                  <CategoryRow
                    label={"\u00A0\u00A0\u00A0\u00A0Paid (QuickBooks Bouncie)"}
                    // Manual entry from QuickBooks GPS System, vendor Bouncie.
                    values={MONTHS.map((_, i) => getEbitdaGpsPaidBouncieForMonth(i + 1))}
                    category="officeSupport"
                    field="gpsPaidBouncie"
                    isEditable={true}
                    alwaysEditable
                  />
                  <CategoryRow
                    label={"\u00A0\u00A0\u00A0\u00A0Paid (QuickBooks Amazon - Bouncie trackers)"}
                    // Manual entry from QuickBooks GPS System, vendor Amazon.
                    values={MONTHS.map((_, i) => getEbitdaGpsPaidAmazonForMonth(i + 1))}
                    category="officeSupport"
                    field="gpsPaidAmazon"
                    isEditable={true}
                    alwaysEditable
                  />
                  <CategoryRow
                    label="Income Wholesale to Retail"
                    values={MONTHS.map((_, i) => getEbitdaInvoiceMarkupIncomeForMonth(i + 1))}
                    isEditable={false}
                  />
                  <CategoryRow
                    label={"\u00A0\u00A0\u00A0\u00A0Charged to car owners"}
                    // Manual entry: the month's Retail total on the Golden
                    // Master Sheet's Commisions: Invoice tab.
                    values={MONTHS.map((_, i) => getEbitdaInvoiceMarkupChargedForMonth(i + 1))}
                    category="officeSupport"
                    field="invoiceMarkupCharged"
                    isEditable={true}
                    alwaysEditable
                  />
                  <CategoryRow
                    label={"\u00A0\u00A0\u00A0\u00A0Paid invoice"}
                    // Manual entry: the month's Wholesale (original amount) total.
                    values={MONTHS.map((_, i) => getEbitdaInvoiceMarkupPaidForMonth(i + 1))}
                    category="officeSupport"
                    field="invoiceMarkupPaid"
                    isEditable={true}
                    alwaysEditable
                  />
                  <CategoryRow
                    label="Income GLA Parking Fee & Labor Cleaning"
                    // $125/car taken from car owners and kept by GLA. It is also
                    // in Car Owner expenses below, so the two cancel.
                    values={MONTHS.map((_, i) => getEbitdaGlaFeeIncomeForMonth(i + 1))}
                    isEditable={false}
                  />
                  <CategoryRow
                    label="Income Labor - Delivery"
                    // Labor - Delivery on the cars: car owners pay GLA for a
                    // delivery or pickup for personal use.
                    values={MONTHS.map((_, i) => getEbitdaLaborDeliveryIncomeForMonth(i + 1))}
                    isEditable={false}
                  />
                  <CategoryRow
                    label="Income Turo Claims (paid to GLA; total loss left out)"
                    // Manual entry: the month's Turo claim payments for damage
                    // on the Golden Master Sheet's Claims Income tab.
                    values={MONTHS.map((_, i) => getEbitdaTuroClaimsIncomeForMonth(i + 1))}
                    category="officeSupport"
                    field="turoClaimsIncome"
                    isEditable={true}
                    alwaysEditable
                  />
                  <CategoryRow
                    label="Income Lot Sublease (Eric Kwan, Jared Cook)"
                    // Manual entry: the month's QuickBooks Billable Expense +
                    // Consulting + Sub Leasing (cash basis).
                    values={MONTHS.map((_, i) => getEbitdaLotSubleaseIncomeForMonth(i + 1))}
                    category="officeSupport"
                    field="lotSubleaseIncome"
                    isEditable={true}
                    alwaysEditable
                  />
                </>
              )}
              <CategoryRow
                label="Negative Balance Carry Over"
                values={MONTHS.map((_, i) =>
                  calculateNegativeBalanceCarryOver(i + 1),
                )}
                category="income"
                field="negativeBalanceCarryOver"
                isEditable={false} // All months are calculated (January is always 0, not editable)
                hideTotal={true} // Hide total column
              />
              <CategoryRow
                label="Car Management Total Expenses"
                values={MONTHS.map((_, i) => {
                  const monthNum = i + 1;
                  // In All Cars mode, use backend-provided pre-computed values (frontend formula breaks with aggregated split percentages)
                  return isAllCarsView
                    ? getMonthValue(
                        data.incomeExpenses,
                        monthNum,
                        "carManagementTotalExpenses",
                      )
                    : getComputedMgmtTotalExpensesFromApi(monthNum) ?? null;
                })}
                category="income"
                field="carManagementTotalExpenses"
                isEditable={false}
              />
              <CategoryRow
                label="Car Owner Total Expenses"
                values={MONTHS.map((_, i) => {
                  const monthNum = i + 1;
                  // In All Cars mode, use backend-provided pre-computed values
                  return isAllCarsView
                    ? getMonthValue(
                        data.incomeExpenses,
                        monthNum,
                        "carOwnerTotalExpenses",
                      )
                    : calculateCarOwnerTotalExpenses(monthNum);
                })}
                category="income"
                field="carOwnerTotalExpenses"
                isEditable={false}
              />
              <CategoryRow
                label="Total Car Expenses"
                values={MONTHS.map((_, i) => {
                  const monthNum = i + 1;
                  const mgmt = isAllCarsView
                    ? getMonthValue(
                        data.incomeExpenses,
                        monthNum,
                        "carManagementTotalExpenses",
                      )
                    : getComputedMgmtTotalExpensesFromApi(monthNum) ?? null;
                  const owner = isAllCarsView
                    ? getMonthValue(
                        data.incomeExpenses,
                        monthNum,
                        "carOwnerTotalExpenses",
                      )
                    : calculateCarOwnerTotalExpenses(monthNum);
                  // `null` means the server could not compute the mgmt figure.
                  // `null + owner` would coerce to just `owner`, silently
                  // treating an unavailable value as 0 — the collapse fixed in
                  // 6c08a49. Propagate the unavailability instead.
                  return mgmt === null ? null : mgmt + owner;
                })}
                isEditable={false}
              />
              <CategoryRow
                label="Total Car Profit"
                values={MONTHS.map((_, i) => {
                  const monthNum = i + 1;
                  const rentalIncome = getMonthValue(
                    data.incomeExpenses,
                    monthNum,
                    "rentalIncome",
                  );
                  const mgmt = isAllCarsView
                    ? getMonthValue(
                        data.incomeExpenses,
                        monthNum,
                        "carManagementTotalExpenses",
                      )
                    : getComputedMgmtTotalExpensesFromApi(monthNum) ?? null;
                  const owner = isAllCarsView
                    ? getMonthValue(
                        data.incomeExpenses,
                        monthNum,
                        "carOwnerTotalExpenses",
                      )
                    : calculateCarOwnerTotalExpenses(monthNum);
                  // Unavailable mgmt figure => the profit is unknowable, not
                  // "income minus owner-only expenses". See 6c08a49.
                  if (mgmt === null) return null;
                  const totalExpenses = mgmt + owner;
                  // Income Other Credit is not part of Rental Income, so it is
                  // added on top (mirrors totalsService totalProfit). Guest
                  // Cancellation Income is inside Rental Income (like Miles
                  // Income), so it is not added again.
                  const otherCreditIncome = getMonthValue(
                    data.incomeExpenses,
                    monthNum,
                    "otherCreditIncome",
                  );
                  // Gas Reimbursement Income is not part of Rental Income
                  // either, so it is added on top as well.
                  const gasReimbursementIncome = getMonthValue(
                    data.incomeExpenses,
                    monthNum,
                    "gasReimbursementIncome",
                  );
                  // On-Trip / Post-Trip Charging Income: likewise outside Rental Income.
                  const chargingIncome =
                    getMonthValue(data.incomeExpenses, monthNum, "onTripChargingIncome") +
                    getMonthValue(data.incomeExpenses, monthNum, "postTripChargingIncome");
                  // Approved form amounts for these rows count too (as
                  // in computeCarMonthSplits); the All Cars rows already
                  // include them.
                  const formIncome = isAllCarsView
                    ? 0
                    : (["otherCreditIncome", "gasReimbursementIncome", "onTripChargingIncome", "postTripChargingIncome"] as const)
                        .reduce((sum, field) => sum + getFormAmount("income", field, monthNum), 0);
                  return rentalIncome + otherCreditIncome + gasReimbursementIncome + chargingIncome + formIncome - totalExpenses;
                })}
                isEditable={false}
              />
            </CategorySection>

            {/* INCOME DISTRIBUTION (per car; Cathy, 2026-11-25): each
                income row above divided between Car Management and the Car
                Owner, before expenses. Rules in ../utils/incomeDistribution.ts. */}
            {(() => {
              const yearNum = parseInt(year, 10);
              // All Cars: the backend distributes every car with its own %
              // and sums them (data.incomeDistribution).
              const fleetMonths = isAllCarsView
                ? MONTHS.map((_, i) => data.incomeDistribution?.find((m) => m.month === i + 1) || null)
                : [];
              const months = isAllCarsView ? [] : MONTHS.map((_, i) => {
                const month = i + 1;
                const row = data.incomeExpenses?.find((x: any) => x && x.month === month);
                const pct = (stored: any, fallback: number) =>
                  stored != null && stored !== "" ? Number(stored) : fallback;
                const shown = (field: string) =>
                  (Number(getMonthValue(data.incomeExpenses, month, field)) || 0) +
                  getFormAmount("income", field, month);
                const values: Record<string, number> = { rentalIncome: shown("rentalIncome") };
                for (const { field } of DISTRIBUTION_ROWS) {
                  if (field !== "tripIncome") values[field] = shown(field);
                }
                return distributeIncomeMonth({
                  year: yearNum,
                  mode: monthModes[month] === 70 ? 70 : 50,
                  mgmtPercent: pct(row?.carManagementSplit, data.formulaSetting?.carManagementSplitPercent ?? 50),
                  ownerPercent: pct(row?.carOwnerSplit, data.formulaSetting?.carOwnerSplitPercent ?? 50),
                  skiRacksOwner: (skiRacksOwner[month] || "GLA") === "GLA" ? "GLA" : "CAR_OWNER",
                  values,
                });
              });
              // Trip income is not listed (Cathy, 2026-11-25); the rows below
              // are the income rows with a fixed share.
              const rows = DISTRIBUTION_ROWS.filter(
                ({ field }) =>
                  field !== "tripIncome" && (field !== "gasPrepaidOwnerIncome" || yearNum >= 2026),
              );
              // Each side lists only the rows it gets a share of in some month
              // (no 0% rows).
              const sideRows = (side: "mgmt" | "owner") =>
                rows.filter(({ field }) =>
                  isAllCarsView
                    ? fleetShareNote(field, yearNum, side) !== null
                    : months.some((m) => m && (side === "mgmt" ? m[field].mgmtPercent : m[field].ownerPercent) > 0),
                );
              const part = (side: "mgmt" | "owner", field: DistributionField) =>
                isAllCarsView
                  ? fleetMonths.map((m) => Number(m?.[side]?.[field]) || 0)
                  : months.map((m) => (m ? m[field][side] : 0));
              const note = (side: "mgmt" | "owner", field: DistributionField) =>
                isAllCarsView
                  ? fleetShareNote(field, yearNum, side) ?? undefined
                  : percentNote(
                      months.map((m) => (m ? (side === "mgmt" ? m[field].mgmtPercent : m[field].ownerPercent) : 0)),
                    );
              const total = (side: "mgmt" | "owner") =>
                MONTHS.map((_, i) => sideRows(side).reduce((sum, { field }) => sum + part(side, field)[i], 0));
              const subheader = (text: string) => (
                <tr className="bg-muted/60">
                  <td colSpan={14} className="px-2 py-1.5 text-xs font-semibold text-foreground">
                    {text}
                  </td>
                </tr>
              );
              return (
                <CategorySection
                  title="INCOME DISTRIBUTION"
                  isExpanded={expandedSections.incomeDistribution}
                  onToggle={() => toggleSection("incomeDistribution")}
                >
                  {!(yearNum >= 2019) ? (
                    <tr>
                      <td colSpan={14} className="px-2 py-3 text-xs text-muted-foreground">
                        There is no Car Management / Car Owner split formula before 2019.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {subheader("Car Management Income")}
                      {sideRows("mgmt").map(({ field, label }) => (
                        <CategoryRow
                          key={`mgmt-${field}`}
                          label={label}
                          splitLabel={note("mgmt", field)}
                          values={part("mgmt", field)}
                          isEditable={false}
                        />
                      ))}
                      <CategoryRow label="Total Car Management Income" values={total("mgmt")} isEditable={false} isTotal />
                      {subheader("Car Owner Income")}
                      {sideRows("owner").map(({ field, label }) => (
                        <CategoryRow
                          key={`owner-${field}`}
                          label={label}
                          splitLabel={note("owner", field)}
                          values={part("owner", field)}
                          isEditable={false}
                        />
                      ))}
                      <CategoryRow label="Total Car Owner Income" values={total("owner")} isEditable={false} isTotal />
                      <tr>
                        <td colSpan={14} className="px-2 py-2 text-xs text-muted-foreground">
                          Income only, before expenses. Each side lists the income rows it receives a share of.
                          Trip income (Income Car Rentals - Turo after these rows) is split in the Car Management
                          Split and Car Owner Split rows, which also take off expenses and the negative balance
                          carry-over.
                        </td>
                      </tr>
                    </>
                  )}
                </CategorySection>
              );
            })()}

            {/* OPERATING EXPENSE (Direct Delivery) */}
            <CategorySection
              title="OPERATING EXPENSE (Direct Delivery)"
              isExpanded={expandedSections.directDelivery}
              onToggle={() => toggleSection("directDelivery")}
            >
              {/* Labor - Cleaning and Parking - Lot are retired (Jay, 2026-11):
                  shown only when this car/year already has money on them, so
                  recorded amounts never vanish. They still count in every
                  total either way. */}
              {MONTHS.some((_, i) =>
                getMonthValue(data.directDelivery, i + 1, "laborCarCleaning") !== 0 ||
                getFormAmount("directDelivery", "laborCarCleaning", i + 1) !== 0,
              ) && (
              <CategoryRow
                label="Labor - Cleaning"
                values={MONTHS.map((_, i) =>
                  getMonthValue(
                    data.directDelivery,
                    i + 1,
                    "laborCarCleaning",
                  ),
                )}
                category="directDelivery"
                field="laborCarCleaning"
                {...rowActions(
                  "directDelivery",
                  "laborCarCleaning",
                  "Labor - Cleaning",
                )}
              />
              )}
              <CategoryRow
                label="Labor - Delivery"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.directDelivery, i + 1, "laborDelivery"),
                )}
                category="directDelivery"
                field="laborDelivery"
                {...rowActions(
                  "directDelivery",
                  "laborDelivery",
                  "Labor - Delivery",
                )}
              />
              <CategoryRow
                label="Parking Airport Reimbursed"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.directDelivery, i + 1, "parkingAirport"),
                )}
                category="directDelivery"
                field="parkingAirport"
                {...rowActions(
                  "directDelivery",
                  "parkingAirport",
                  "Parking Airport Reimbursed",
                )}
              />
              <CategoryRow
                label="Parking Airport Not Reimbursed"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.directDelivery, i + 1, "parkingAirportNotReimbursed"),
                )}
                category="directDelivery"
                field="parkingAirportNotReimbursed"
                {...rowActions(
                  "directDelivery",
                  "parkingAirportNotReimbursed",
                  "Parking Airport Not Reimbursed",
                )}
              />
              {MONTHS.some((_, i) =>
                getMonthValue(data.directDelivery, i + 1, "parkingLot") !== 0 ||
                getFormAmount("directDelivery", "parkingLot", i + 1) !== 0,
              ) && (
              <CategoryRow
                label="Parking - Lot"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.directDelivery, i + 1, "parkingLot"),
                )}
                category="directDelivery"
                field="parkingLot"
                {...rowActions("directDelivery", "parkingLot", "Parking - Lot")}
              />
              )}
              <CategoryRow
                label="Uber/Lyft/Lime"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.directDelivery, i + 1, "uberLyftLime"),
                )}
                category="directDelivery"
                field="uberLyftLime"
                {...rowActions(
                  "directDelivery",
                  "uberLyftLime",
                  "Uber/Lyft/Lime",
                )}
              />
              {/* Dynamic Subcategories */}
              {dynamicSubcategories.directDelivery.filter((s) => findStandardCategoryMatch("directDelivery", s.name) == null).map((subcat) => (
                <DynamicSubcategoryRow
                  key={subcat.id}
                  subcategory={subcat}
                  categoryType="directDelivery"
                  onEditName={() =>
                    setEditSubcategoryModal({
                      open: true,
                      categoryType: "directDelivery",
                      metadataId: subcat.id,
                      currentName: subcat.name,
                      newName: subcat.name,
                    })
                  }
                  onDelete={() => handleDeleteSubcategory("directDelivery", subcat.id, subcat.name)}
                  onUpdateValue={updateDynamicSubcategoryValue}
                  isReadOnly={isReadOnly}
                />
              ))}
              {/* Orphaned approved receipts whose subcategory was deleted */}
              {getOrphanFormRows("directDelivery").map((o) => (
                <OrphanFormRow key={o.field} category="directDelivery" field={o.field} monthly={o.monthly} total={o.total} />
              ))}
              {/* Add Subcategory + Clean Up Duplicates */}
              {!isReadOnly && (
                <tr>
                  <td colSpan={14} className="px-3 py-2">
                    <div className="flex items-center gap-4 flex-wrap">
                      <button
                        onClick={() =>
                          setAddSubcategoryModal({
                            open: true,
                            categoryType: "directDelivery",
                            name: "",
                          })
                        }
                        className="flex items-center gap-2 text-xs text-[#B8860B] hover:text-[#9A7209] transition-colors font-semibold"
                      >
                        <Plus className="w-4 h-4" />
                        Add Subcategory
                      </button>
                      {getDuplicatesForSection("directDelivery").length > 0 && (
                        <button
                          onClick={() =>
                            cleanUpDuplicatesForSection("directDelivery")
                          }
                          className="flex items-center gap-2 text-xs text-red-700 hover:text-red-800 transition-colors font-semibold"
                          title="Delete subcategories that duplicate standard rows"
                        >
                          <Sparkles className="w-4 h-4" />
                          Clean Up{" "}
                          {
                            getDuplicatesForSection("directDelivery").length
                          }{" "}
                          Duplicate
                          {getDuplicatesForSection("directDelivery").length ===
                          1
                            ? ""
                            : "s"}
                        </button>
                      )}
                      <HiddenRowsRestore section="directDelivery" />
                    </div>
                  </td>
                </tr>
              )}
              <CategoryRow
                label="TOTAL OPERATING EXPENSE (Direct Delivery)"
                values={MONTHS.map((_, i) => {
                  const monthNum = i + 1;
                  // Hidden legacy rows excluded (see SHOW_LEGACY_IE_ROWS).
                  const dd = (field: string) =>
                    isRowHidden("directDelivery", field)
                      ? 0
                      : getMonthValue(data.directDelivery, monthNum, field);
                  const fixedTotal =
                    dd("laborCarCleaning") +
                    dd("laborDelivery") +
                    dd("parkingAirport") +
                    dd("parkingAirportNotReimbursed") +
                    dd("parkingLot") +
                    dd("uberLyftLime");
                  const dynamicTotal =
                    dynamicSubcategories.directDelivery.reduce(
                      (sum, subcat) => {
                        const monthValue = subcat.values.find(
                          (v: any) => v.month === monthNum,
                        );
                        return sum + (monthValue?.value || 0);
                      },
                      0,
                    );
                  // Same duplicate-formula bug as the COGS TOTAL row below —
                  // this hand-coded total was missing the approved-form
                  // amount, understating whenever a Direct Delivery field's
                  // real total came from an approved receipt.
                  return fixedTotal + dynamicTotal + getCategoryMonthFormTotal("directDelivery", monthNum);
                })}
                isEditable={false}
                isTotal
              />
            </CategorySection>

            {/* OPERATING EXPENSE (COGS - Per Vehicle) */}
            <CategorySection
              title="OPERATING EXPENSE (COGS - Per Vehicle)"
              isExpanded={expandedSections.cogs}
              onToggle={() => toggleSection("cogs")}
            >
              <CategoryRow
                label="Auto Body Shop / Wreck"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "autoBodyShopWreck"),
                )}
                category="cogs"
                field="autoBodyShopWreck"
                {...rowActions(
                  "cogs",
                  "autoBodyShopWreck",
                  "Auto Body Shop / Wreck",
                )}
              />
              <CategoryRow
                label="Alignment"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "alignment"),
                )}
                category="cogs"
                field="alignment"
                {...rowActions("cogs", "alignment", "Alignment")}
              />
              <CategoryRow
                label="Battery"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "battery"),
                )}
                category="cogs"
                field="battery"
                {...rowActions("cogs", "battery", "Battery")}
              />
              <CategoryRow
                label="Brakes"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "brakes"),
                )}
                category="cogs"
                field="brakes"
                {...rowActions("cogs", "brakes", "Brakes")}
              />
              <CategoryRow
                label="Car Payment"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "carPayment"),
                )}
                category="cogs"
                field="carPayment"
                {...rowActions("cogs", "carPayment", "Car Payment")}
              />
              <CategoryRow
                label="Car Insurance"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "carInsurance"),
                )}
                category="cogs"
                field="carInsurance"
                {...rowActions("cogs", "carInsurance", "Car Insurance")}
              />
              <CategoryRow
                label="Car Seats"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "carSeats"),
                )}
                category="cogs"
                field="carSeats"
                {...rowActions("cogs", "carSeats", "Car Seats")}
              />
              <CategoryRow
                label="Cleaning Supplies / Tools"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "cleaningSuppliesTools"),
                )}
                category="cogs"
                field="cleaningSuppliesTools"
                {...rowActions(
                  "cogs",
                  "cleaningSuppliesTools",
                  "Cleaning Supplies / Tools",
                )}
              />
              <CategoryRow
                label="Emissions"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "emissions"),
                )}
                category="cogs"
                field="emissions"
                {...rowActions("cogs", "emissions", "Emissions")}
              />
              <CategoryRow
                label="GPS System"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "gpsSystem"),
                )}
                category="cogs"
                field="gpsSystem"
                {...rowActions("cogs", "gpsSystem", "GPS System")}
              />
              <CategoryRow
                label="Keys & Fob"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "keyFob"),
                )}
                category="cogs"
                field="keyFob"
                {...rowActions("cogs", "keyFob", "Keys & Fob")}
              />
              <CategoryRow
                label="Labor - Detailing"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "laborCleaning"),
                )}
                category="cogs"
                field="laborCleaning"
                {...rowActions("cogs", "laborCleaning", "Labor - Detailing")}
              />
              <CategoryRow
                label="Windshield"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "windshield"),
                )}
                category="cogs"
                field="windshield"
                {...rowActions("cogs", "windshield", "Windshield")}
              />
              <CategoryRow
                label="Wipers"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "wipers"),
                )}
                category="cogs"
                field="wipers"
                {...rowActions("cogs", "wipers", "Wipers")}
              />
              <CategoryRow
                label="Uber/Lyft/Lime"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "uberLyftLime"),
                )}
                category="cogs"
                field="uberLyftLime"
                {...rowActions("cogs", "uberLyftLime", "Uber/Lyft/Lime")}
              />
              <CategoryRow
                label="Towing / Impound Fees"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "towingImpoundFees"),
                )}
                category="cogs"
                field="towingImpoundFees"
                {...rowActions(
                  "cogs",
                  "towingImpoundFees",
                  "Towing / Impound Fees",
                )}
              />
              <CategoryRow
                label="Tire Air Station"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "tiredAirStation"),
                )}
                category="cogs"
                field="tiredAirStation"
                {...rowActions(
                  "cogs",
                  "tiredAirStation",
                  "Tire Air Station",
                )}
              />
              <CategoryRow
                label="Tires"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "tires"),
                )}
                category="cogs"
                field="tires"
                {...rowActions("cogs", "tires", "Tires")}
              />
              <CategoryRow
                label="Oil/Lube"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "oilLube"),
                )}
                category="cogs"
                field="oilLube"
                {...rowActions("cogs", "oilLube", "Oil/Lube")}
              />
              <CategoryRow
                label="Parts"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "parts"),
                )}
                category="cogs"
                field="parts"
                {...rowActions("cogs", "parts", "Parts")}
              />
              <CategoryRow
                label="Ski Racks"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "skiRacks"),
                )}
                category="cogs"
                field="skiRacks"
                {...rowActions("cogs", "skiRacks", "Ski Racks")}
              />
              <CategoryRow
                label="Tickets & Tolls"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "tickets"),
                )}
                category="cogs"
                field="tickets"
                {...rowActions("cogs", "tickets", "Tickets & Tolls")}
              />
              <CategoryRow
                label="Mechanic"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "mechanic"),
                )}
                category="cogs"
                field="mechanic"
                {...rowActions("cogs", "mechanic", "Mechanic")}
              />
              <CategoryRow
                label="License & Registration"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.cogs, i + 1, "licenseRegistration"),
                )}
                category="cogs"
                field="licenseRegistration"
                {...rowActions(
                  "cogs",
                  "licenseRegistration",
                  "License & Registration",
                )}
              />
              {/* Dynamic Subcategories */}
              {dynamicSubcategories.cogs.filter((s) => findStandardCategoryMatch("cogs", s.name) == null).map((subcat) => (
                <DynamicSubcategoryRow
                  key={subcat.id}
                  subcategory={subcat}
                  categoryType="cogs"
                  onEditName={() =>
                    setEditSubcategoryModal({
                      open: true,
                      categoryType: "cogs",
                      metadataId: subcat.id,
                      currentName: subcat.name,
                      newName: subcat.name,
                    })
                  }
                  onDelete={() => handleDeleteSubcategory("cogs", subcat.id, subcat.name)}
                  onUpdateValue={updateDynamicSubcategoryValue}
                  isReadOnly={isReadOnly}
                />
              ))}
              {/* Orphaned approved receipts whose subcategory was deleted */}
              {getOrphanFormRows("cogs").map((o) => (
                <OrphanFormRow key={o.field} category="cogs" field={o.field} monthly={o.monthly} total={o.total} />
              ))}
              {/* Add Subcategory + Clean Up Duplicates */}
              {!isReadOnly && (
                <tr>
                  <td colSpan={14} className="px-3 py-2">
                    <div className="flex items-center gap-4 flex-wrap">
                      <button
                        onClick={() =>
                          setAddSubcategoryModal({
                            open: true,
                            categoryType: "cogs",
                            name: "",
                          })
                        }
                        className="flex items-center gap-2 text-xs text-[#B8860B] hover:text-[#9A7209] transition-colors font-semibold"
                      >
                        <Plus className="w-4 h-4" />
                        Add Subcategory
                      </button>
                      {getDuplicatesForSection("cogs").length > 0 && (
                        <button
                          onClick={() => cleanUpDuplicatesForSection("cogs")}
                          className="flex items-center gap-2 text-xs text-red-700 hover:text-red-800 transition-colors font-semibold"
                          title="Delete subcategories that duplicate standard rows"
                        >
                          <Sparkles className="w-4 h-4" />
                          Clean Up {getDuplicatesForSection("cogs").length}{" "}
                          Duplicate
                          {getDuplicatesForSection("cogs").length === 1
                            ? ""
                            : "s"}
                        </button>
                      )}
                      <HiddenRowsRestore section="cogs" />
                    </div>
                  </td>
                </tr>
              )}
              <CategoryRow
                label="TOTAL OPERATING EXPENSE (COGS - Per Vehicle)"
                values={MONTHS.map((_, i) => {
                  const monthNum = i + 1;
                  // Hidden legacy rows excluded (see SHOW_LEGACY_IE_ROWS).
                  const cg = (field: string) =>
                    isRowHidden("cogs", field)
                      ? 0
                      : getMonthValue(data.cogs, monthNum, field);
                  const fixedTotal =
                    cg("autoBodyShopWreck") +
                    cg("alignment") +
                    cg("battery") +
                    cg("brakes") +
                    cg("carPayment") +
                    cg("carInsurance") +
                    cg("carSeats") +
                    cg("cleaningSuppliesTools") +
                    cg("emissions") +
                    cg("gpsSystem") +
                    cg("keyFob") +
                    cg("laborCleaning") +
                    cg("licenseRegistration") +
                    cg("mechanic") +
                    cg("oilLube") +
                    cg("parts") +
                    cg("skiRacks") +
                    cg("tickets") +
                    cg("tiredAirStation") +
                    cg("tires") +
                    cg("towingImpoundFees") +
                    cg("uberLyftLime") +
                    cg("windshield") +
                    cg("wipers");
                  const dynamicTotal = dynamicSubcategories.cogs.reduce(
                    (sum, subcat) => {
                      const monthValue = subcat.values.find(
                        (v: any) => v.month === monthNum,
                      );
                      return sum + (monthValue?.value || 0);
                    },
                    0,
                  );
                  // This TOTAL row is a separate hand-coded duplicate of
                  // getTotalCogsForMonth (not a call to it) and was missing the
                  // approved-form-amount addition, so it understated whenever
                  // any COGS field's real total came from an approved receipt
                  // rather than a manual entry (Cathy: License & Registration/
                  // Emissions showed correctly per-row but the TOTAL row still
                  // showed only the manual $8.95).
                  return fixedTotal + dynamicTotal + getCategoryMonthFormTotal("cogs", monthNum);
                })}
                isEditable={false}
                isTotal
              />
            </CategorySection>

            {/* Parking Fee & Labor Cleaning */}
            <CategorySection
              title="PARKING FEE & LABOR CLEANING"
              isExpanded={expandedSections.parkingFeeLabor}
              onToggle={() => toggleSection("parkingFeeLabor")}
            >
              <CategoryRow
                label="GLA Parking Fee"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.parkingFeeLabor, i + 1, "glaParkingFee"),
                )}
                category="parkingFeeLabor"
                field="glaParkingFee"
                {...rowActions(
                  "parkingFeeLabor",
                  "glaParkingFee",
                  "GLA Parking Fee",
                )}
              />
              <CategoryRow
                label="Labor - Cleaning"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.parkingFeeLabor, i + 1, "laborCleaning"),
                )}
                category="parkingFeeLabor"
                field="laborCleaning"
                {...rowActions(
                  "parkingFeeLabor",
                  "laborCleaning",
                  "Labor - Cleaning",
                )}
              />
              {/* Dynamic Subcategories */}
              {dynamicSubcategories.parkingFeeLabor.filter((s) => findStandardCategoryMatch("parkingFeeLabor", s.name) == null).map((subcat) => (
                <DynamicSubcategoryRow
                  key={subcat.id}
                  subcategory={subcat}
                  categoryType="parkingFeeLabor"
                  onEditName={() =>
                    setEditSubcategoryModal({
                      open: true,
                      categoryType: "parkingFeeLabor",
                      metadataId: subcat.id,
                      currentName: subcat.name,
                      newName: subcat.name,
                    })
                  }
                  onDelete={() => handleDeleteSubcategory("parkingFeeLabor", subcat.id, subcat.name)}
                  onUpdateValue={updateDynamicSubcategoryValue}
                  isReadOnly={isReadOnly}
                />
              ))}
              {/* Add Subcategory + Clean Up Duplicates */}
              {!isReadOnly && (
                <tr>
                  <td colSpan={14} className="px-3 py-2">
                    <div className="flex items-center gap-4 flex-wrap">
                      <button
                        onClick={() =>
                          setAddSubcategoryModal({
                            open: true,
                            categoryType: "parkingFeeLabor",
                            name: "",
                          })
                        }
                        className="flex items-center gap-2 text-xs text-[#B8860B] hover:text-[#9A7209] transition-colors font-semibold"
                      >
                        <Plus className="w-4 h-4" />
                        Add Subcategory
                      </button>
                      {getDuplicatesForSection("parkingFeeLabor").length >
                        0 && (
                        <button
                          onClick={() =>
                            cleanUpDuplicatesForSection("parkingFeeLabor")
                          }
                          className="flex items-center gap-2 text-xs text-red-700 hover:text-red-800 transition-colors font-semibold"
                          title="Delete subcategories that duplicate standard rows"
                        >
                          <Sparkles className="w-4 h-4" />
                          Clean Up{" "}
                          {
                            getDuplicatesForSection("parkingFeeLabor").length
                          }{" "}
                          Duplicate
                          {getDuplicatesForSection("parkingFeeLabor").length ===
                          1
                            ? ""
                            : "s"}
                        </button>
                      )}
                      <HiddenRowsRestore section="parkingFeeLabor" />
                    </div>
                  </td>
                </tr>
              )}
              <CategoryRow
                label="Total Parking Fee & Labor Cleaning"
                values={MONTHS.map((_, i) => {
                  const monthNum = i + 1;
                  const fixedTotal =
                    getMonthValue(
                      data.parkingFeeLabor,
                      monthNum,
                      "glaParkingFee",
                    ) +
                    getMonthValue(
                      data.parkingFeeLabor,
                      monthNum,
                      "laborCleaning",
                    );
                  const dynamicTotal =
                    dynamicSubcategories.parkingFeeLabor.reduce(
                      (sum, subcat) => {
                        const monthValue = subcat.values.find(
                          (v: any) => v.month === monthNum,
                        );
                        return sum + (monthValue?.value || 0);
                      },
                      0,
                    );
                  return fixedTotal + dynamicTotal;
                })}
                isEditable={false}
                isTotal
              />
            </CategorySection>

            {/* REIMBURSE AND NON-REIMBURSE BILLS */}
            <CategorySection
              title="REIMBURSE AND NON-REIMBURSE BILLS"
              isExpanded={expandedSections.reimbursedBills}
              onToggle={() => toggleSection("reimbursedBills")}
            >
              {/* Two sub-headings (Cathy, 2026-11-26): GLA Expenses holds the
                  standard rows and added rows; Co-Host Expenses holds added
                  rows whose name says Co-Host (see coHostExpenses.ts). */}
              <tr className="bg-muted/60">
                <td colSpan={14} className="md:sticky md:left-0 px-2 py-1.5 text-xs font-semibold text-foreground">
                  {GLA_EXPENSES_HEADING}
                </td>
              </tr>
              <CategoryRow
                label="Expenses Electric - Reimbursed"
                values={MONTHS.map((_, i) =>
                  getMonthValue(
                    data.reimbursedBills,
                    i + 1,
                    "electricReimbursed",
                  ),
                )}
                category="reimbursedBills"
                field="electricReimbursed"
                {...rowActions(
                  "reimbursedBills",
                  "electricReimbursed",
                  "Expenses Electric - Reimbursed",
                )}
              />
              <CategoryRow
                label="Expenses Electric - Not Reimbursed"
                values={MONTHS.map((_, i) =>
                  getMonthValue(
                    data.reimbursedBills,
                    i + 1,
                    "electricNotReimbursed",
                  ),
                )}
                category="reimbursedBills"
                field="electricNotReimbursed"
                {...rowActions(
                  "reimbursedBills",
                  "electricNotReimbursed",
                  "Expenses Electric - Not Reimbursed",
                )}
              />
              <CategoryRow
                label="Expenses Gas – Charged to Guest"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.reimbursedBills, i + 1, "gasReimbursed"),
                )}
                category="reimbursedBills"
                field="gasReimbursed"
                {...rowActions(
                  "reimbursedBills",
                  "gasReimbursed",
                  "Expenses Gas – Charged to Guest",
                )}
              />
              <CategoryRow
                label="Expenses Gas – Not Charged to Guest"
                values={MONTHS.map((_, i) =>
                  getMonthValue(
                    data.reimbursedBills,
                    i + 1,
                    "gasNotReimbursed",
                  ),
                )}
                category="reimbursedBills"
                field="gasNotReimbursed"
                {...rowActions(
                  "reimbursedBills",
                  "gasNotReimbursed",
                  "Expenses Gas – Not Charged to Guest",
                )}
              />
              <CategoryRow
                label="Expenses Gas - Service Run"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.reimbursedBills, i + 1, "gasServiceRun"),
                )}
                category="reimbursedBills"
                field="gasServiceRun"
                {...rowActions(
                  "reimbursedBills",
                  "gasServiceRun",
                  "Expenses Gas - Service Run",
                )}
              />
              <CategoryRow
                label="Expenses Parking Airport"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.reimbursedBills, i + 1, "parkingAirport"),
                )}
                category="reimbursedBills"
                field="parkingAirport"
                {...rowActions(
                  "reimbursedBills",
                  "parkingAirport",
                  "Expenses Parking Airport",
                )}
              />
              <CategoryRow
                label="Expenses Uber/Lyft/Lime - Not Reimbursed (added)"
                values={MONTHS.map((_, i) =>
                  getMonthValue(
                    data.reimbursedBills,
                    i + 1,
                    "uberLyftLimeNotReimbursed",
                  ),
                )}
                category="reimbursedBills"
                field="uberLyftLimeNotReimbursed"
                {...rowActions(
                  "reimbursedBills",
                  "uberLyftLimeNotReimbursed",
                  "Expenses Uber/Lyft/Lime - Not Reimbursed",
                )}
              />
              <CategoryRow
                label="Expenses Uber/Lyft/Lime - Reimbursed (added)"
                values={MONTHS.map((_, i) =>
                  getMonthValue(
                    data.reimbursedBills,
                    i + 1,
                    "uberLyftLimeReimbursed",
                  ),
                )}
                category="reimbursedBills"
                field="uberLyftLimeReimbursed"
                {...rowActions(
                  "reimbursedBills",
                  "uberLyftLimeReimbursed",
                  "Expenses Uber/Lyft/Lime - Reimbursed",
                )}
              />
              <CategoryRow
                label="Expenses Towing/Impound Fees - Not Reimbursed"
                values={MONTHS.map((_, i) =>
                  getMonthValue(
                    data.reimbursedBills,
                    i + 1,
                    "towingImpoundFeesNotReimbursed",
                  ),
                )}
                category="reimbursedBills"
                field="towingImpoundFeesNotReimbursed"
                {...rowActions(
                  "reimbursedBills",
                  "towingImpoundFeesNotReimbursed",
                  "Expenses Towing/Impound Fees - Not Reimbursed",
                )}
              />
              <CategoryRow
                label="Expenses Oil/Lube - Not Reimbursed"
                values={MONTHS.map((_, i) =>
                  getMonthValue(
                    data.reimbursedBills,
                    i + 1,
                    "oilLubeNotReimbursed",
                  ),
                )}
                category="reimbursedBills"
                field="oilLubeNotReimbursed"
                {...rowActions(
                  "reimbursedBills",
                  "oilLubeNotReimbursed",
                  "Expenses Oil/Lube - Not Reimbursed",
                )}
              />
              <CategoryRow
                label="Expenses Credit to Car Owner"
                values={MONTHS.map((_, i) =>
                  getMonthValue(
                    data.reimbursedBills,
                    i + 1,
                    "creditToCarOwner",
                  ),
                )}
                category="reimbursedBills"
                field="creditToCarOwner"
                {...rowActions(
                  "reimbursedBills",
                  "creditToCarOwner",
                  "Expenses Credit to Car Owner",
                )}
              />
              {/* Dynamic Subcategories */}
              {dynamicSubcategories.reimbursedBills.filter((s) => findStandardCategoryMatch("reimbursedBills", s.name) == null && !isCoHostExpenseName(s.name)).map((subcat) => (
                <DynamicSubcategoryRow
                  key={subcat.id}
                  subcategory={subcat}
                  categoryType="reimbursedBills"
                  onEditName={() =>
                    setEditSubcategoryModal({
                      open: true,
                      categoryType: "reimbursedBills",
                      metadataId: subcat.id,
                      currentName: subcat.name,
                      newName: subcat.name,
                    })
                  }
                  onDelete={() => handleDeleteSubcategory("reimbursedBills", subcat.id, subcat.name)}
                  onUpdateValue={updateDynamicSubcategoryValue}
                  isReadOnly={isReadOnly}
                />
              ))}
              {/* Orphaned approved receipts whose subcategory was deleted */}
              {getOrphanFormRows("reimbursedBills").map((o) => (
                <OrphanFormRow key={o.field} category="reimbursedBills" field={o.field} monthly={o.monthly} total={o.total} />
              ))}
              {/* Co-Host Expenses: added rows whose name says Co-Host. */}
              {dynamicSubcategories.reimbursedBills.some((s) => findStandardCategoryMatch("reimbursedBills", s.name) == null && isCoHostExpenseName(s.name)) && (
                <>
                  <tr className="bg-muted/60">
                    <td colSpan={14} className="md:sticky md:left-0 px-2 py-1.5 text-xs font-semibold text-foreground">
                      {CO_HOST_EXPENSES_HEADING}
                    </td>
                  </tr>
                  {dynamicSubcategories.reimbursedBills.filter((s) => findStandardCategoryMatch("reimbursedBills", s.name) == null && isCoHostExpenseName(s.name)).map((subcat) => (
                    <DynamicSubcategoryRow
                      key={subcat.id}
                      subcategory={subcat}
                      categoryType="reimbursedBills"
                      onEditName={() =>
                        setEditSubcategoryModal({
                          open: true,
                          categoryType: "reimbursedBills",
                          metadataId: subcat.id,
                          currentName: subcat.name,
                          newName: subcat.name,
                        })
                      }
                      onDelete={() => handleDeleteSubcategory("reimbursedBills", subcat.id, subcat.name)}
                      onUpdateValue={updateDynamicSubcategoryValue}
                      isReadOnly={isReadOnly}
                    />
                  ))}
                </>
              )}
              {/* Add Subcategory + Clean Up Duplicates */}
              {!isReadOnly && (
                <tr>
                  <td colSpan={14} className="px-3 py-2">
                    <div className="flex items-center gap-4 flex-wrap">
                      <button
                        onClick={() =>
                          setAddSubcategoryModal({
                            open: true,
                            categoryType: "reimbursedBills",
                            name: "",
                          })
                        }
                        className="flex items-center gap-2 text-xs text-[#B8860B] hover:text-[#9A7209] transition-colors font-semibold"
                      >
                        <Plus className="w-4 h-4" />
                        Add Subcategory
                      </button>
                      {getDuplicatesForSection("reimbursedBills").length >
                        0 && (
                        <button
                          onClick={() =>
                            cleanUpDuplicatesForSection("reimbursedBills")
                          }
                          className="flex items-center gap-2 text-xs text-red-700 hover:text-red-800 transition-colors font-semibold"
                          title="Delete subcategories that duplicate standard rows"
                        >
                          <Sparkles className="w-4 h-4" />
                          Clean Up{" "}
                          {
                            getDuplicatesForSection("reimbursedBills").length
                          }{" "}
                          Duplicate
                          {getDuplicatesForSection("reimbursedBills").length ===
                          1
                            ? ""
                            : "s"}
                        </button>
                      )}
                      <HiddenRowsRestore section="reimbursedBills" />
                    </div>
                  </td>
                </tr>
              )}
              <CategoryRow
                label="TOTAL REIMBURSE AND NON-REIMBURSE BILLS"
                values={MONTHS.map((_, i) => {
                  const monthNum = i + 1;
                  const fixedTotal =
                    getMonthValue(
                      data.reimbursedBills,
                      monthNum,
                      "electricReimbursed",
                    ) +
                    getMonthValue(
                      data.reimbursedBills,
                      monthNum,
                      "electricNotReimbursed",
                    ) +
                    getMonthValue(
                      data.reimbursedBills,
                      monthNum,
                      "gasReimbursed",
                    ) +
                    getMonthValue(
                      data.reimbursedBills,
                      monthNum,
                      "gasNotReimbursed",
                    ) +
                    getMonthValue(
                      data.reimbursedBills,
                      monthNum,
                      "gasServiceRun",
                    ) +
                    getMonthValue(
                      data.reimbursedBills,
                      monthNum,
                      "parkingAirport",
                    ) +
                    getMonthValue(
                      data.reimbursedBills,
                      monthNum,
                      "uberLyftLimeNotReimbursed",
                    ) +
                    getMonthValue(
                      data.reimbursedBills,
                      monthNum,
                      "uberLyftLimeReimbursed",
                    ) +
                    getMonthValue(
                      data.reimbursedBills,
                      monthNum,
                      "towingImpoundFeesNotReimbursed",
                    ) +
                    getMonthValue(
                      data.reimbursedBills,
                      monthNum,
                      "oilLubeNotReimbursed",
                    ) +
                    getMonthValue(
                      data.reimbursedBills,
                      monthNum,
                      "creditToCarOwner",
                    );
                  const dynamicTotal =
                    dynamicSubcategories.reimbursedBills.reduce(
                      (sum, subcat) => {
                        const monthValue = subcat.values.find(
                          (v: any) => v.month === monthNum,
                        );
                        return sum + (monthValue?.value || 0);
                      },
                      0,
                    );
                  // Same duplicate-formula bug as the COGS/Direct Delivery
                  // TOTAL rows — missing the approved-form amount.
                  return fixedTotal + dynamicTotal + getCategoryMonthFormTotal("reimbursedBills", monthNum);
                })}
                isEditable={false}
                isTotal
              />
            </CategorySection>

            {/* OPERATING EXPENSES (OFFICE SUPPORT) - Only show when "All Cars" is selected */}
            {isAllCarsView && (
              <CategorySection
                title="OPERATING EXPENSES (OFFICE SUPPORT)"
                isExpanded={expandedSections.officeSupport}
                onToggle={() => toggleSection("officeSupport")}
              >
                {/* Rows in A–Z order (Cathy, 2026-12-02). */}
                <CategoryRow
                  label="Accounting & Professional Fees"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(
                      data.officeSupport,
                      i + 1,
                      "accountingProfessionalFees",
                    ),
                  )}
                  category="officeSupport"
                  field="accountingProfessionalFees"
                />
                <CategoryRow
                  label="Advertising"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "advertizing"),
                  )}
                  category="officeSupport"
                  field="advertizing"
                />
                <CategoryRow
                  label="Bank & Credit Card Fees"
                  // QuickBooks Bank & Credit Card Merchant Fees: Bank Charging
                  // Fees, Credit Card Charging Fees, Membership Fee, Overdraft
                  // Fees. Interest is an EBITDA add-back, not here (Cathy,
                  // 2026-12-15).
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "bankCharges"),
                  )}
                  category="officeSupport"
                  field="bankCharges"
                />
                <CategoryRow
                  label="Computer & Internet"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(
                      data.officeSupport,
                      i + 1,
                      "computerInternet",
                    ),
                  )}
                  category="officeSupport"
                  field="computerInternet"
                />
                <CategoryRow
                  label="Delivery, Postage & Freight"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(
                      data.officeSupport,
                      i + 1,
                      "deliveryPostageFreight",
                    ),
                  )}
                  category="officeSupport"
                  field="deliveryPostageFreight"
                />
                <CategoryRow
                  label="Detail Shop Chemicals"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "detailShopChemicals"),
                  )}
                  category="officeSupport"
                  field="detailShopChemicals"
                />
                <CategoryRow
                  label="Detail Shop Equipment"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(
                      data.officeSupport,
                      i + 1,
                      "detailShopEquipment",
                    ),
                  )}
                  category="officeSupport"
                  field="detailShopEquipment"
                />
                <CategoryRow
                  label="Dues & Subscription"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(
                      data.officeSupport,
                      i + 1,
                      "duesSubscription",
                    ),
                  )}
                  category="officeSupport"
                  field="duesSubscription"
                />
                <CategoryRow
                  label="Equipment"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "equipment"),
                  )}
                  category="officeSupport"
                  field="equipment"
                />
                {/* QuickBooks Auto:Electric Charge: Tesla Supercharger, Tesla
                    subscriptions and other EV charging (Cathy, 2026-11-26). */}
                <CategoryRow
                  label="EV Charges"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "evCharges"),
                  )}
                  category="officeSupport"
                  field="evCharges"
                />
                <CategoryRow
                  label="Furniture"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "furniture"),
                  )}
                  category="officeSupport"
                  field="furniture"
                />
                <CategoryRow
                  label="Labor Outside & Staff Contractors"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "outsideStaffContractors"),
                  )}
                  category="officeSupport"
                  field="outsideStaffContractors"
                />
                <CategoryRow
                  label="Labor Selling Cars Commission"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "laborSellingCarsCommission"),
                  )}
                  category="officeSupport"
                  field="laborSellingCarsCommission"
                />
                <CategoryRow
                  label="Labor Staff Cleaning & Detailing"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "laborStaffCleaningDetailing"),
                  )}
                  category="officeSupport"
                  field="laborStaffCleaningDetailing"
                />
                <CategoryRow
                  label="Labor Staff Commissions"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "laborStaffCommissions"),
                  )}
                  category="officeSupport"
                  field="laborStaffCommissions"
                />
                <CategoryRow
                  label="Labor Staff Drivers"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "laborStaffDrivers"),
                  )}
                  category="officeSupport"
                  field="laborStaffDrivers"
                />
                <CategoryRow
                  label="Labor Staff Human Resources"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "laborHumanResources"),
                  )}
                  category="officeSupport"
                  field="laborHumanResources"
                />
                <CategoryRow
                  label="Labor Staff Inspection"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "laborStaffInspection"),
                  )}
                  category="officeSupport"
                  field="laborStaffInspection"
                />
                <CategoryRow
                  label="Labor Staff Marketers"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "laborMarketing"),
                  )}
                  category="officeSupport"
                  field="laborMarketing"
                />
                <CategoryRow
                  label="Labor Staff Sales"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "laborSales"),
                  )}
                  category="officeSupport"
                  field="laborSales"
                />
                <CategoryRow
                  label="Labor Staff Software"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "laborSoftware"),
                  )}
                  category="officeSupport"
                  field="laborSoftware"
                />
                <CategoryRow
                  label="Legal & Professional"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(
                      data.officeSupport,
                      i + 1,
                      "legalProfessional",
                    ),
                  )}
                  category="officeSupport"
                  field="legalProfessional"
                />
                <CategoryRow
                  label="Office Expense"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "officeExpense"),
                  )}
                  category="officeSupport"
                  field="officeExpense"
                />
                <CategoryRow
                  label="Office Rent"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "officeRent"),
                  )}
                  category="officeSupport"
                  field="officeRent"
                />
                <CategoryRow
                  label="Owner Distributions"
                  // QuickBooks Owner Distributions (Personal), business classes
                  // only, journal entries left out (Cathy, 2026-12-15).
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "ownerDistributions"),
                  )}
                  category="officeSupport"
                  field="ownerDistributions"
                />
                <CategoryRow
                  label="Parking & Garage"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "parkNJetBooth"),
                  )}
                  category="officeSupport"
                  field="parkNJetBooth"
                />
                <CategoryRow
                  label="Payroll Taxes"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "payrollTaxes"),
                  )}
                  category="officeSupport"
                  field="payrollTaxes"
                />
                <CategoryRow
                  label="Printing"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "printing"),
                  )}
                  category="officeSupport"
                  field="printing"
                />
                <CategoryRow
                  label="QuickBooks Payments Fees"
                  // QuickBooks Payments Fees account (Cathy, 2026-12-15).
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "quickbooksPaymentsFees"),
                  )}
                  category="officeSupport"
                  field="quickbooksPaymentsFees"
                />
                <CategoryRow
                  label="Referral"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "referral"),
                  )}
                  category="officeSupport"
                  field="referral"
                />
                <CategoryRow
                  label="Repairs & Maintenance"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(
                      data.officeSupport,
                      i + 1,
                      "repairsMaintenance",
                    ),
                  )}
                  category="officeSupport"
                  field="repairsMaintenance"
                />
                <CategoryRow
                  label="Security Cameras"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "securityCameras"),
                  )}
                  category="officeSupport"
                  field="securityCameras"
                />
                <CategoryRow
                  label="Staff Appreciation / Meal"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "staffAppreciationMeal"),
                  )}
                  category="officeSupport"
                  field="staffAppreciationMeal"
                />
                <CategoryRow
                  label="Storage Unit"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "storageUnit"),
                  )}
                  category="officeSupport"
                  field="storageUnit"
                />
                <CategoryRow
                  label="Supplies & Materials"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(
                      data.officeSupport,
                      i + 1,
                      "suppliesMaterials",
                    ),
                  )}
                  category="officeSupport"
                  field="suppliesMaterials"
                />
                <CategoryRow
                  label="Taxes and License"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "taxesLicense"),
                  )}
                  category="officeSupport"
                  field="taxesLicense"
                />
                <CategoryRow
                  label="Telephone"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "telephone"),
                  )}
                  category="officeSupport"
                  field="telephone"
                />
                <CategoryRow
                  label="Utilities"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "utilities"),
                  )}
                  category="officeSupport"
                  field="utilities"
                />
                <CategoryRow
                  label="Wages – Owner"
                  // QuickBooks Payroll Expenses › Wages › Wages - Owner (Jay's
                  // W-2 pay). Its payroll taxes are in Payroll Taxes (Cathy,
                  // 2026-12-15).
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.officeSupport, i + 1, "wagesOwner"),
                  )}
                  category="officeSupport"
                  field="wagesOwner"
                />
                <CategoryRow
                  label="Totals OPERATING EXPENSE (Office Support)"
                  values={MONTHS.map((_, i) =>
                    getTotalOfficeSupportForMonth(i + 1),
                  )}
                  isEditable={false}
                  isTotal
                />
              </CategorySection>
            )}

            {/* INCOME & EXPENSES SUMMARY - Always shown */}
            <CategorySection
              title="INCOME & EXPENSES SUMMARY"
              isExpanded={expandedSections.incomeExpenseSummary}
              onToggle={() => toggleSection("incomeExpenseSummary")}
            >
              {/* All Cars (Cathy, 2026-12-09): same lines as the top section of
                  the Golden Master Sheet's EBITDASoftware tab, so Total Income
                  and Total Expenses here match the sheet and the EBITDA below.
                  The editable charged/paid lines stay in the Income section. */}
              {isAllCarsView ? (
                <>
                  <EbitdaGroupRow label="Income" />
                  <CategoryRow
                    label="Income Car Rentals - Turo"
                    values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "rentalIncome"))}
                    isEditable={false}
                  />
                  <CategoryRow
                    label="Reimbursed Income"
                    // Gas Reimbursed + EV On-Trip + EV Post-Trip Charging Reimbursed.
                    values={MONTHS.map((_, i) =>
                      getMonthValue(data.incomeExpenses, i + 1, "gasReimbursementIncome") +
                      getMonthValue(data.incomeExpenses, i + 1, "onTripChargingIncome") +
                      getMonthValue(data.incomeExpenses, i + 1, "postTripChargingIncome"),
                    )}
                    isEditable={false}
                  />
                  <CategoryRow
                    label="Car Management Other Income"
                    // Car Insurance + GPS System + Invoice Markup + GLA Parking
                    // Fee & Labor Cleaning + Labor - Delivery (each line is in
                    // the Income section).
                    values={MONTHS.map((_, i) =>
                      getEbitdaInsuranceIncomeForMonth(i + 1) +
                      getEbitdaGpsIncomeForMonth(i + 1) +
                      getEbitdaInvoiceMarkupIncomeForMonth(i + 1) +
                      getEbitdaGlaFeeIncomeForMonth(i + 1) +
                      getEbitdaLaborDeliveryIncomeForMonth(i + 1),
                    )}
                    isEditable={false}
                  />
                  <CategoryRow
                    label="Total Income"
                    values={MONTHS.map((_, i) => getEbitdaIncomeForMonth(i + 1))}
                    isEditable={false}
                    isTotal
                  />
                  <EbitdaGroupRow label="Expenses" />
                  <CategoryRow
                    label="Car Management expenses"
                    values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "carManagementTotalExpenses"))}
                    isEditable={false}
                  />
                  <CategoryRow
                    label="Car Owner expenses"
                    values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "carOwnerTotalExpenses"))}
                    isEditable={false}
                  />
                  <CategoryRow
                    label="Car Owner Split Payments"
                    values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "ownerIncome"))}
                    isEditable={false}
                  />
                  <CategoryRow
                    label="Co-Host Split Payments"
                    values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "coHostIncome"))}
                    isEditable={false}
                  />
                  <CategoryRow
                    label="Airport Parking – Missing Receipts"
                    values={MONTHS.map((_, i) => getParkingAirportNoReceiptsForMonth(i + 1))}
                    isEditable={false}
                  />
                  <CategoryRow
                    label="Office Support"
                    values={MONTHS.map((_, i) => getTotalOfficeSupportForMonth(i + 1))}
                    isEditable={false}
                  />
                  {/* Same total as the EBITDA section's Total Expenses. */}
                  <CategoryRow
                    label="Total Expenses"
                    values={MONTHS.map((_, i) => getEbitdaExpensesForMonth(i + 1))}
                    isEditable={false}
                    isTotal
                  />
                </>
              ) : (
                <>
                  <CategoryRow
                    label="Total Rental Income"
                    values={MONTHS.map((_, i) =>
                      getMonthValue(data.incomeExpenses, i + 1, "rentalIncome"),
                    )}
                    isEditable={false}
                  />
                  <CategoryRow
                    label="Total Car Management Income"
                    values={MONTHS.map((_, i) => {
                      const monthNum = i + 1;
                      // Mirror the "Car Management Split" row value 1:1 — in All Cars
                      // view use the backend-aggregated per-car total (mgmtIncome);
                      // per-car view runs the same formula that drives that row.
                      return isAllCarsView
                        ? getMonthValue(data.incomeExpenses, monthNum, "mgmtIncome")
                        : getComputedMgmtSplitFromApi(monthNum) ?? null;
                    })}
                    isEditable={false}
                  />
                  <CategoryRow
                    label="Total Car Owner Income"
                    values={MONTHS.map((_, i) => {
                      const monthNum = i + 1;
                      // Mirror the "Car Owner Split" row value 1:1.
                      return isAllCarsView
                        ? getMonthValue(
                            data.incomeExpenses,
                            monthNum,
                            "ownerIncome",
                          )
                        : getComputedOwnerSplitFromApi(monthNum) ?? null;
                    })}
                    isEditable={false}
                  />
                  <CategoryRow
                    label="Total Car Management Car Expenses"
                    values={MONTHS.map((_, i) => {
                      const monthNum = i + 1;
                      // Mirror the "Car Management Total Expenses" row in INCOME & EXPENSES:
                      // use backend-provided value in All Cars view, otherwise compute from this car's data.
                      return isAllCarsView
                        ? getMonthValue(
                            data.incomeExpenses,
                            monthNum,
                            "carManagementTotalExpenses",
                          )
                        : getComputedMgmtTotalExpensesFromApi(monthNum) ?? null;
                    })}
                    isEditable={false}
                  />
                  <CategoryRow
                    label="Total Car Owner Car Expenses"
                    values={MONTHS.map((_, i) => {
                      const monthNum = i + 1;
                      // Mirror the "Car Owner Total Expenses" row in INCOME & EXPENSES.
                      return isAllCarsView
                        ? getMonthValue(
                            data.incomeExpenses,
                            monthNum,
                            "carOwnerTotalExpenses",
                          )
                        : calculateCarOwnerTotalExpenses(monthNum);
                    })}
                    isEditable={false}
                  />
                  <CategoryRow
                    label="Total Expenses"
                    values={MONTHS.map((_, i) => {
                      const monthNum = i + 1;
                      // Total Expenses is the literal sum of the expense rows
                      // rendered above in this INCOME & EXPENSES SUMMARY section:
                      // Car Management Car Expenses + Car Owner Car Expenses
                      // (+ Office Support on the All Cars page). EBITDA items are
                      // not in this section and are intentionally excluded here.
                      const mgmtExpenses = isAllCarsView
                        ? getMonthValue(
                            data.incomeExpenses,
                            monthNum,
                            "carManagementTotalExpenses",
                          )
                        : getComputedMgmtTotalExpensesFromApi(monthNum) ?? null;
                      const ownerExpenses = isAllCarsView
                        ? getMonthValue(
                            data.incomeExpenses,
                            monthNum,
                            "carOwnerTotalExpenses",
                          )
                        : calculateCarOwnerTotalExpenses(monthNum);
                      const officeSupportTotal = isAllCarsView
                        ? getTotalOfficeSupportForMonth(monthNum)
                        : 0;
                      return mgmtExpenses === null
                        ? null
                        : mgmtExpenses + ownerExpenses + officeSupportTotal;
                    })}
                    isEditable={false}
                    isTotal
                  />
                </>
              )}
            </CategorySection>

            {/* EBITDA for this vehicle (single-car view), below the INCOME &
                EXPENSES SUMMARY (Cathy, 2026-12-15). Only this car's own
                numbers in the software: no Office Support or other fleet-wide
                lines, which stay on the All Cars EBITDA. Not shown to employees. */}
            {!isAllCarsView && !isEmployeeView && (
              <CategorySection
                title="EBITDA"
                isExpanded={expandedSections.ebitda}
                onToggle={() => toggleSection("ebitda")}
              >
                <EbitdaGroupRow label="Income" />
                <CategoryRow
                  label="Income Car Rentals - Turo (Trip Income)"
                  values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "rentalIncome"))}
                  isEditable={false}
                />
                <EbitdaGroupRow label="Reimbursed Income" indent />
                <CategoryRow
                  label="Income Gas Reimbursed"
                  values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "gasReimbursementIncome"))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Income EV On-Trip Charging Reimbursed"
                  values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "onTripChargingIncome"))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Income EV Post-Trip Charging Reimbursed"
                  values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "postTripChargingIncome"))}
                  isEditable={false}
                />
                <EbitdaGroupRow label="Car Management Other Income" indent />
                <CategoryRow
                  label="Income GLA Parking Fee & Labor Cleaning"
                  values={MONTHS.map((_, i) => getTotalParkingFeeLaborForMonth(i + 1))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Income Labor - Delivery"
                  values={MONTHS.map((_, i) => getMonthValue(data.directDelivery, i + 1, "laborDelivery"))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Total Income"
                  values={MONTHS.map((_, i) => carEbitdaIncome(getCarEbitdaInputsForMonth(i + 1)))}
                  isEditable={false}
                  isTotal
                />
                <EbitdaGroupRow label="Expenses" />
                <CategoryRow
                  label="Expenses Car Management"
                  values={MONTHS.map((_, i) => getComputedMgmtTotalExpensesFromApi(i + 1) ?? 0)}
                  isEditable={false}
                />
                <CategoryRow
                  label="Expenses Car Owner"
                  values={MONTHS.map((_, i) => calculateCarOwnerTotalExpenses(i + 1))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Car Owner Split Payments"
                  values={MONTHS.map((_, i) => getComputedOwnerSplitFromApi(i + 1) ?? 0)}
                  isEditable={false}
                />
                <CategoryRow
                  label="Co-Host Split Payments"
                  values={MONTHS.map((_, i) =>
                    isCoHostActive(i + 1) ? roundToPhp2Dp(calculateCoHostSplit(i + 1)) : 0,
                  )}
                  isEditable={false}
                />
                <CategoryRow
                  label="Less: Car Payment"
                  // Loan principal plus interest, not an EBITDA expense.
                  values={MONTHS.map((_, i) => -getMonthValue(data.cogs, i + 1, "carPayment"))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Total Expenses (excl. Car Payment)"
                  values={MONTHS.map((_, i) => carEbitdaExpenses(getCarEbitdaInputsForMonth(i + 1)))}
                  isEditable={false}
                  isTotal
                />
                <CategoryRow
                  label="EBITDA"
                  values={MONTHS.map((_, i) => carEbitda(getCarEbitdaInputsForMonth(i + 1)))}
                  isEditable={false}
                  isHighlighted
                />
                <CategoryRow
                  label="EBITDA Margin"
                  isPercentage
                  percentageDecimals={2}
                  values={MONTHS.map((_, i) => {
                    const inputs = getCarEbitdaInputsForMonth(i + 1);
                    const income = carEbitdaIncome(inputs);
                    return income === 0 ? 0 : (carEbitda(inputs) / income) * 100;
                  })}
                  totalOverride={(() => {
                    let annualEbitda = 0;
                    let annualIncome = 0;
                    for (let m = 1; m <= 12; m++) {
                      const inputs = getCarEbitdaInputsForMonth(m);
                      annualEbitda += carEbitda(inputs);
                      annualIncome += carEbitdaIncome(inputs);
                    }
                    return annualIncome === 0 ? 0 : (annualEbitda / annualIncome) * 100;
                  })()}
                  isEditable={false}
                />
              </CategorySection>
            )}

            {/* EBITDA - Only show when "All Cars" is selected. Same layout as
                the Golden Master Sheet EBITDA tab (Cathy, 2026-12-01): income
                lines and Total Income, expense lines and Total Expenses, then
                EBITDA, then Interest/Taxes/D&A and Net Income. */}
            {isAllCarsView && (
              <CategorySection
                title="EBITDA"
                isExpanded={expandedSections.ebitda}
                onToggle={() => toggleSection("ebitda")}
              >
                <EbitdaGroupRow label="Income" />
                <CategoryRow
                  label="Income Car Rentals - Turo (Trip Income)"
                  values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "rentalIncome"))}
                  isEditable={false}
                />
                <EbitdaGroupRow label="Reimbursed Income" indent />
                <CategoryRow
                  label="Income Gas Reimbursed"
                  values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "gasReimbursementIncome"))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Income EV On-Trip Charging Reimbursed"
                  values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "onTripChargingIncome"))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Income EV Post-Trip Charging Reimbursed"
                  values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "postTripChargingIncome"))}
                  isEditable={false}
                />
                <EbitdaGroupRow label="Car Management Other Income" indent />
                {/* Same order as the Golden Master Sheet EBITDASoftware tab
                    (Cathy, 2026-12-08). The charged/paid lines each one comes
                    from are under Car Management Other Income in the Income
                    section above. */}
                <CategoryRow
                  label="Income Car Insurance (charged to car owners minus paid)"
                  values={MONTHS.map((_, i) => getEbitdaInsuranceIncomeForMonth(i + 1))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Income GPS System (charged to car owners minus paid)"
                  values={MONTHS.map((_, i) => getEbitdaGpsIncomeForMonth(i + 1))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Income Wholesale to Retail"
                  values={MONTHS.map((_, i) => getEbitdaInvoiceMarkupIncomeForMonth(i + 1))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Income GLA Parking Fee & Labor Cleaning"
                  // $125/car taken from car owners and kept by GLA. It is also
                  // in Car Owner expenses below, so the two cancel.
                  values={MONTHS.map((_, i) => getEbitdaGlaFeeIncomeForMonth(i + 1))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Income Labor - Delivery"
                  // Labor - Delivery on the cars: car owners pay GLA for a
                  // delivery or pickup for personal use.
                  values={MONTHS.map((_, i) => getEbitdaLaborDeliveryIncomeForMonth(i + 1))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Income Turo Claims (paid to GLA; total loss left out)"
                  values={MONTHS.map((_, i) => getEbitdaTuroClaimsIncomeForMonth(i + 1))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Income Lot Sublease (Eric Kwan, Jared Cook)"
                  values={MONTHS.map((_, i) => getEbitdaLotSubleaseIncomeForMonth(i + 1))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Total Income"
                  values={MONTHS.map((_, i) => getEbitdaIncomeForMonth(i + 1))}
                  isEditable={false}
                  isTotal
                />
                <EbitdaGroupRow label="Expenses" />
                <CategoryRow
                  label="Expenses Car Management"
                  values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "carManagementTotalExpenses"))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Expenses Car Owner"
                  values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "carOwnerTotalExpenses"))}
                  isEditable={false}
                />
                {/* Payouts out of the rental income (Cathy, 2026-12-08): the
                    Car Owner Split and Co-Host Split rows above, All Cars. */}
                <CategoryRow
                  label="Car Owner Split Payments"
                  values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "ownerIncome"))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Co-Host Split Payments"
                  values={MONTHS.map((_, i) => getMonthValue(data.incomeExpenses, i + 1, "coHostIncome"))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Expenses (Office Support)"
                  values={MONTHS.map((_, i) => getTotalOfficeSupportForMonth(i + 1))}
                  isEditable={false}
                />
                {/* Calculated, not typed: QuickBooks airport parking minus
                    Reimbursed Bills parking on the cars, with the two lines it
                    comes from below it, like Income GPS System (Cathy,
                    2026-12-03). All three stay empty until the month's Turo
                    rental income is entered. */}
                <CategoryRow
                  label="Expenses Airport Parking – Missing Receipts (QB Paid − Uploaded)"
                  values={MONTHS.map((_, i) => getParkingAirportNoReceiptsForMonth(i + 1))}
                  isEditable={false}
                />
                <CategoryRow
                  label={"\u00A0\u00A0\u00A0\u00A0Paid (QuickBooks Parking Airport)"}
                  // Same as Parking Airport Average per Trip - QB › Total
                  // Parking Airport (edit it there); AirGarage left out.
                  values={MONTHS.map((_, i) =>
                    isParkingMonthFinalized(i + 1)
                      ? getMonthValue(data.parkingAirportQB || [], i + 1, "totalParkingAirport")
                      : 0,
                  )}
                  isEditable={false}
                />
                <CategoryRow
                  label={"\u00A0\u00A0\u00A0\u00A0Uploaded on cars (Expenses Parking Airport in our software)"}
                  // Reimbursed Bills › Expenses Parking Airport (Direct
                  // Delivery parking is not GLA parking airport expense).
                  values={MONTHS.map((_, i) =>
                    isParkingMonthFinalized(i + 1) ? getParkingAirportForMonth(i + 1) : 0,
                  )}
                  isEditable={false}
                />
                <CategoryRow
                  label="Less: Car Payment"
                  // A car payment is loan principal plus interest, not an
                  // EBITDA expense; it is taken back out of the lines above.
                  values={MONTHS.map((_, i) => -getMonthValue(data.cogs, i + 1, "carPayment"))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Total Expenses (excl. Car Payment)"
                  values={MONTHS.map((_, i) => getEbitdaExpensesForMonth(i + 1))}
                  isEditable={false}
                  isTotal
                />
                <CategoryRow
                  label="EBITDA"
                  // EBITDA = Total Income - Total Expenses (excl. Car Payment).
                  values={MONTHS.map((_, i) => getEbitdaForMonth(i + 1))}
                  isEditable={false}
                  isHighlighted
                />
                <CategoryRow
                  label="EBITDA Margin"
                  isPercentage
                  percentageDecimals={2}
                  // EBITDA Margin = EBITDA / Total Income * 100.
                  values={MONTHS.map((_, i) => {
                    const income = getEbitdaIncomeForMonth(i + 1);
                    return income === 0 ? 0 : (getEbitdaForMonth(i + 1) / income) * 100;
                  })}
                  // Annual margin uses total EBITDA / total income (not an
                  // average of monthly margins), as reported on a P&L.
                  totalOverride={(() => {
                    let annualEbitda = 0;
                    let annualIncome = 0;
                    for (let m = 1; m <= 12; m++) {
                      annualEbitda += getEbitdaForMonth(m);
                      annualIncome += getEbitdaIncomeForMonth(m);
                    }
                    return annualIncome === 0 ? 0 : (annualEbitda / annualIncome) * 100;
                  })()}
                  isEditable={false}
                />
                {/* Year column = average cars per month, not the sum (Cathy, 2026-12-03). */}
                <CategoryRow
                  label="Cars Available"
                  values={MONTHS.map((_, i) => getMonthValue(data.history, i + 1, "carsAvailableForRent"))}
                  isEditable={false}
                  isInteger
                  totalOverride={averageCarsAvailable(
                    MONTHS.map((_, i) => getMonthValue(data.history, i + 1, "carsAvailableForRent")),
                  )}
                />
                <CategoryRow
                  label="EBITDA per car"
                  // EBITDA per car = the month's EBITDA / Cars Available that
                  // month (History). Year = year EBITDA / average Cars
                  // Available, like the sheet (Cathy, 2026-12-08).
                  values={MONTHS.map((_, i) =>
                    ebitdaPerCar(
                      getEbitdaForMonth(i + 1),
                      getMonthValue(data.history, i + 1, "carsAvailableForRent"),
                    ),
                  )}
                  totalOverride={ebitdaPerCarForYear(
                    MONTHS.map((_, i) => getEbitdaForMonth(i + 1)),
                    MONTHS.map((_, i) => getMonthValue(data.history, i + 1, "carsAvailableForRent")),
                  )}
                  isEditable={false}
                />
                <EbitdaGroupRow label="Interest, Taxes, Depreciation & Amortization" />
                {/* Manual entries — only in All Cars view. They write into the
                    shared officeSupport store at carId=0, so they are not tied
                    to any car. `alwaysEditable` bypasses the All Cars page's
                    read-only guard so the admin can type them here. */}
                <CategoryRow
                  label="Vehicle Loan Interest"
                  values={MONTHS.map((_, i) => getMonthValue(data.officeSupport, i + 1, "vehicleLoanInterestExpense"))}
                  category="officeSupport"
                  field="vehicleLoanInterestExpense"
                  isEditable={true}
                  alwaysEditable
                />
                {/* Card & bank interest, separate from vehicle loan interest
                    (Cathy, 2026-11-25); not part of Office Support. */}
                <CategoryRow
                  label="Card & Bank Interest"
                  values={MONTHS.map((_, i) => getMonthValue(data.officeSupport, i + 1, "cardBankInterestExpense"))}
                  category="officeSupport"
                  field="cardBankInterestExpense"
                  isEditable={true}
                  alwaysEditable
                />
                <CategoryRow
                  label="Taxes"
                  values={MONTHS.map((_, i) => getMonthValue(data.officeSupport, i + 1, "ebitdaTaxes"))}
                  category="officeSupport"
                  field="ebitdaTaxes"
                  isEditable={true}
                  alwaysEditable
                />
                <CategoryRow
                  label="Depreciation"
                  values={MONTHS.map((_, i) => getMonthValue(data.officeSupport, i + 1, "depreciationExpense"))}
                  category="officeSupport"
                  field="depreciationExpense"
                  isEditable={true}
                  alwaysEditable
                />
                <CategoryRow
                  label="Amortization"
                  values={MONTHS.map((_, i) => getMonthValue(data.officeSupport, i + 1, "amortizationExpense"))}
                  category="officeSupport"
                  field="amortizationExpense"
                  isEditable={true}
                  alwaysEditable
                />
                <CategoryRow
                  label="Total Interest, Taxes, Depreciation & Amortization"
                  values={MONTHS.map((_, i) => getEbitdaAddBacksForMonth(i + 1))}
                  isEditable={false}
                  isTotal
                />
                <CategoryRow
                  label="Net Income"
                  // Net Income = EBITDA - (Interest + Taxes + Depreciation + Amortization).
                  values={MONTHS.map((_, i) => getEbitdaForMonth(i + 1) - getEbitdaAddBacksForMonth(i + 1))}
                  isEditable={false}
                  isHighlighted
                />
              </CategorySection>
            )}

            {/* INFO BOXES – summary only, All Cars (Cathy, 2026-12-16). Same
                as the INFO BOXES on the EBITDASoftware tab. Display only:
                these costs are already counted above. */}
            {isAllCarsView && (
              <CategorySection
                title="DIRECT DELIVERY COST PER CAR"
                isExpanded={expandedSections.infoBoxDelivery}
                onToggle={() => toggleSection("infoBoxDelivery")}
              >
                <CategoryRow
                  label="Labor – Delivery"
                  values={MONTHS.map((_, i) => getInfoLaborDeliveryForMonth(i + 1))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Gas receipts and other Direct Delivery"
                  values={MONTHS.map((_, i) => getInfoGasAndOtherForMonth(i + 1))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Parking Airport"
                  splitLabel="Direct Delivery + Reimburse bills"
                  values={MONTHS.map((_, i) => getInfoParkingAirportForMonth(i + 1))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Uber/Lyft/Lime"
                  splitLabel="Direct Delivery + Reimburse bills"
                  values={MONTHS.map((_, i) => getInfoUberForMonth(i + 1))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Total delivery receipts on cars"
                  values={MONTHS.map((_, i) => getInfoDeliveryReceiptsForMonth(i + 1))}
                  isEditable={false}
                  isTotal
                />
                <CategoryRow
                  label="Driver pay (Office Support – Labor Staff Drivers)"
                  values={MONTHS.map((_, i) => getInfoDriverPayForMonth(i + 1))}
                  isEditable={false}
                />
                <CategoryRow
                  label="Total cost to deliver"
                  values={MONTHS.map((_, i) => getInfoDeliveryCostForMonth(i + 1))}
                  isEditable={false}
                  isTotal
                />
                <CategoryRow
                  label="Trips taken"
                  values={MONTHS.map((_, i) => getMonthValue(data.history, i + 1, "tripsTaken"))}
                  isEditable={false}
                  isInteger
                />
                <CategoryRow
                  label="Cost per car going out"
                  values={MONTHS.map((_, i) => {
                    const trips = monthTrips(i + 1);
                    return trips && trips > 0 ? getInfoDeliveryCostForMonth(i + 1) / trips : 0;
                  })}
                  totalOverride={
                    rentalAveragePerKnownTrip(
                      MONTHS.map((_, i) => getInfoDeliveryCostForMonth(i + 1)),
                      MONTHS.map((_, i) => monthTrips(i + 1)),
                    ) ?? undefined
                  }
                  isEditable={false}
                  isHighlighted
                />
              </CategorySection>
            )}
            {isAllCarsView && (
              <CategorySection
                title="COGS AVERAGE PER CAR"
                isExpanded={expandedSections.infoBoxCogs}
                onToggle={() => toggleSection("infoBoxCogs")}
              >
                <CategoryRow
                  label="Total COGS – Per Vehicle"
                  values={MONTHS.map((_, i) => getTotalCogsForMonth(i + 1))}
                  isEditable={false}
                  isTotal
                />
                <CategoryRow
                  label="Cars Available"
                  values={MONTHS.map((_, i) => getMonthValue(data.history, i + 1, "carsAvailableForRent"))}
                  isEditable={false}
                  isInteger
                  totalOverride={averageCarsAvailable(
                    MONTHS.map((_, i) => getMonthValue(data.history, i + 1, "carsAvailableForRent")),
                  )}
                />
                <CategoryRow
                  label="Average per car"
                  values={MONTHS.map((_, i) =>
                    ebitdaPerCar(
                      getTotalCogsForMonth(i + 1),
                      getMonthValue(data.history, i + 1, "carsAvailableForRent"),
                    ),
                  )}
                  totalOverride={ebitdaPerCarForYear(
                    MONTHS.map((_, i) => getTotalCogsForMonth(i + 1)),
                    MONTHS.map((_, i) => getMonthValue(data.history, i + 1, "carsAvailableForRent")),
                  )}
                  isEditable={false}
                  isHighlighted
                />
              </CategorySection>
            )}

            {/* HISTORY */}
            <tr><td colSpan={14} className="px-2 py-3 text-xs text-muted-foreground">Days Rented and Trips Taken follow Turo’s trip history: each trip, and all of its days (return date minus pickup date), counts in the month it ended. Both use Mountain time and exclude cancellations and trips not yet ended. Blank values need review; click a vehicle’s cell to enter a manual value. All Cars totals count every recorded reservation; hover a month to see vehicles that need review. Cars Available uses the shared dashboard entry. <a className="underline text-primary" href="/admin/turo-trips">Review Turo trips</a></td></tr>
            <CategorySection
              title="HISTORY"
              isExpanded={expandedSections.history}
              onToggle={() => toggleSection("history")}
            >
              <CategoryRow
                label="Days Rented"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.history, i + 1, "daysRented"),
                )}
                category="history"
                field="daysRented"
                isEditable={true}
                isInteger
              />
              {/* Year column = average cars per month, not the sum (Cathy, 2026-12-03). */}
              <CategoryRow
                label="Cars Available"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.history, i + 1, "carsAvailableForRent"),
                )}
                category="history"
                field="carsAvailableForRent"
                isEditable={true}
                isInteger
                totalOverride={averageCarsAvailable(
                  MONTHS.map((_, i) => getMonthValue(data.history, i + 1, "carsAvailableForRent")),
                )}
              />
              <CategoryRow
                label="Trips Taken"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.history, i + 1, "tripsTaken"),
                )}
                category="history"
                field="tripsTaken"
                isEditable={true}
                isInteger
              />
            </CategorySection>

            {/* CAR RENTAL VALUE PER MONTH */}
            <CategorySection
              title="CAR RENTAL VALUE PER MONTH"
              isExpanded={expandedSections.rentalValue}
              onToggle={() => toggleSection("rentalValue")}
              hasActions={false}
            >
              <CategoryRow
                label="Total Car Rental Income"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.incomeExpenses, i + 1, "rentalIncome"),
                )}
                isEditable={false}
              />
              <CategoryRow
                label="Trips Taken"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.history, i + 1, "tripsTaken"),
                )}
                isEditable={false}
                isInteger
              />
              <CategoryRow
                label="Ave Rental Per Trips Taken"
                values={MONTHS.map((_, i) => {
                  const monthNum = i + 1;
                  const rental = getMonthValue(
                    data.incomeExpenses,
                    monthNum,
                    "rentalIncome",
                  );
                  const trips = getMonthValue(
                    data.history,
                    monthNum,
                    "tripsTaken",
                  );
                  return trips > 0 ? rental / trips : 0;
                })}
                totalOverride={
                  rentalAveragePerKnownTrip(
                    MONTHS.map((_, i) =>
                      getMonthValue(data.incomeExpenses, i + 1, "rentalIncome"),
                    ),
                    MONTHS.map((_, i) => monthTrips(i + 1)),
                  ) ?? undefined
                }
                isEditable={false}
              />
            </CategorySection>

            {/* PARKING AIRPORT AVERAGE PER TRIP - GLA */}
            <CategorySection
              title="PARKING AIRPORT AVERAGE PER TRIP - GLA"
              isExpanded={expandedSections.parkingAverageGLA}
              onToggle={() => toggleSection("parkingAverageGLA")}
              hasActions={false}
            >
              <CategoryRow
                label="Total Trips Taken"
                values={MONTHS.map((_, i) =>
                  getMonthValue(data.history, i + 1, "tripsTaken"),
                )}
                isEditable={false}
                isInteger
              />
              <CategoryRow
                label="Total Parking Airport"
                values={MONTHS.map((_, i) =>
                  getParkingAirportForMonth(i + 1),
                )}
                isEditable={false}
              />
              <CategoryRow
                label="Average per trip"
                values={MONTHS.map((_, i) => {
                  const monthNum = i + 1;
                  const parking = getParkingAirportForMonth(monthNum);
                  const trips = getMonthValue(
                    data.history,
                    monthNum,
                    "tripsTaken",
                  );
                  return trips > 0 ? parking / trips : 0;
                })}
                totalOverride={
                  rentalAveragePerKnownTrip(
                    MONTHS.map((_, i) => getParkingAirportForMonth(i + 1)),
                    MONTHS.map((_, i) => monthTrips(i + 1)),
                  ) ?? undefined
                }
                isEditable={false}
              />
            </CategorySection>

            {/* PARKING AIRPORT AVERAGE PER TRIP - QB - Only show when "All Cars" is selected */}
            {showParkingAirportQB && (
              <CategorySection
                title="PARKING AIRPORT AVERAGE PER TRIP - QB"
                isExpanded={expandedSections.parkingAverageQB}
                onToggle={() => toggleSection("parkingAverageQB")}
                hasActions={false}
              >
                <CategoryRow
                  label="Total Trips Taken"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(data.history, i + 1, "tripsTaken"),
                  )}
                  isEditable={false}
                  isInteger
                />
                <CategoryRow
                  label="Total Parking Airport"
                  values={MONTHS.map((_, i) =>
                    getMonthValue(
                      data.parkingAirportQB || [],
                      i + 1,
                      "totalParkingAirport",
                    ),
                  )}
                  category="parkingAirportQB"
                  field="totalParkingAirport"
                  isEditable={true}
                  alwaysEditable
                />
                <CategoryRow
                  label="Average per trip"
                  values={MONTHS.map((_, i) => {
                    const monthNum = i + 1;
                    const parking = getMonthValue(
                      data.parkingAirportQB || [],
                      monthNum,
                      "totalParkingAirport",
                    );
                    const trips = getMonthValue(
                      data.history,
                      monthNum,
                      "tripsTaken",
                    );
                    return trips > 0 ? parking / trips : 0;
                  })}
                  totalOverride={
                    rentalAveragePerKnownTrip(
                      MONTHS.map((_, i) =>
                        getMonthValue(
                          data.parkingAirportQB || [],
                          i + 1,
                          "totalParkingAirport",
                        ),
                      ),
                      MONTHS.map((_, i) => monthTrips(i + 1)),
                    ) ?? undefined
                  }
                  isEditable={false}
                />
              </CategorySection>
            )}
          </tbody>
        </table>
      </div>

      {/* Add Subcategory Modal */}
      <Dialog
        open={addSubcategoryModal.open}
        onOpenChange={(open) =>
          setAddSubcategoryModal(
            open
              ? { ...addSubcategoryModal, open }
              : { open: false, categoryType: "", name: "", createdLink: null },
          )
        }
      >
        <DialogContent className="bg-card border-border text-foreground">
          <DialogHeader>
            <DialogTitle>
              {addSubcategoryModal.createdLink ? "Subcategory added" : "Add Subcategory"}
            </DialogTitle>
            <DialogDescription>
              {addSubcategoryModal.createdLink
                ? "Share this link to file receipts straight into the new subcategory."
                : "Enter a name for the new subcategory"}
            </DialogDescription>
          </DialogHeader>
          {addSubcategoryModal.createdLink ? (
            <div className="space-y-4 py-4">
              <div>
                <Label className="text-muted-foreground text-xs">Subcategory</Label>
                <div className="text-foreground text-sm font-medium mt-1">
                  {addSubcategoryModal.createdLink.name}
                </div>
              </div>
              <div>
                <Label className="text-muted-foreground text-xs">Receipt form link</Label>
                <div className="flex items-center gap-2 mt-1">
                  <Input
                    readOnly
                    value={addSubcategoryModal.createdLink.url}
                    className="bg-muted border-border text-foreground text-xs"
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="border-border shrink-0"
                    onClick={async () => {
                      const url = addSubcategoryModal.createdLink!.url;
                      try {
                        await navigator.clipboard.writeText(url);
                        toast({ title: "Form link copied" });
                      } catch {
                        toast({ title: "Copy this form link", description: url });
                      }
                    }}
                  >
                    Copy
                  </Button>
                </div>
                <p className="text-muted-foreground text-xs mt-1">
                  Opens the Income &amp; Expense Receipt form pre-set to this subcategory.
                </p>
              </div>
            </div>
          ) : (
          <div className="space-y-4 py-4">
            <div>
              <Label>Subcategory Name</Label>
              <Input
                value={addSubcategoryModal.name}
                onChange={(e) =>
                  setAddSubcategoryModal({
                    ...addSubcategoryModal,
                    name: e.target.value,
                  })
                }
                className="bg-muted border-border text-foreground"
                autoFocus
              />
            </div>
          </div>
          )}
          {addSubcategoryModal.createdLink ? (
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() =>
                setAddSubcategoryModal({ open: false, categoryType: "", name: "", createdLink: null })
              }
              className="border-border text-muted-foreground hover:text-foreground"
            >
              Done
            </Button>
            <Button
              onClick={() => window.open(addSubcategoryModal.createdLink!.url, "_blank")}
              className="bg-primary text-primary-foreground hover:bg-primary/80"
            >
              Open form
            </Button>
          </DialogFooter>
          ) : (
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() =>
                setAddSubcategoryModal({
                  open: false,
                  categoryType: "",
                  name: "",
                })
              }
              className="border-border text-muted-foreground hover:text-foreground"
            >
              Cancel
            </Button>
            <Button
              onClick={async () => {
                const trimmedName = addSubcategoryModal.name.trim();
                if (!trimmedName) return;

                // Block names that collide with a built-in/standard row in
                // this section so users can't accidentally recreate a row
                // that already exists.
                const standardMatch = findStandardCategoryMatch(
                  addSubcategoryModal.categoryType,
                  trimmedName,
                );
                if (standardMatch) {
                  toast({
                    title: "Duplicate category",
                    description: `"${standardMatch}" already exists as a standard row in this section. Edit that row instead.`,
                    variant: "destructive",
                  });
                  return;
                }

                // Block names that collide with another dynamic subcategory
                // already in this section (case- and punctuation-insensitive).
                const existing = (dynamicSubcategories as any)?.[
                  addSubcategoryModal.categoryType
                ]?.find(
                  (s: any) =>
                    normalizeName(s.name) === normalizeName(trimmedName),
                );
                if (existing) {
                  toast({
                    title: "Duplicate subcategory",
                    description: `"${existing.name}" already exists in this section.`,
                    variant: "destructive",
                  });
                  return;
                }

                const categoryType = addSubcategoryModal.categoryType;
                const newId = await addDynamicSubcategory(categoryType, trimmedName);

                // For form-backed categories, surface the new sub-category's
                // shareable receipt-form link instead of closing immediately.
                if (FORM_BACKED_CATEGORIES.has(categoryType) && newId != null) {
                  setAddSubcategoryModal({
                    open: true,
                    categoryType,
                    name: "",
                    createdLink: {
                      name: trimmedName,
                      url: buildExpenseFormUrl(
                        categoryType as ExpenseFormCategory,
                        dynamicFieldValue(newId),
                      ),
                    },
                  });
                  return;
                }

                setAddSubcategoryModal({
                  open: false,
                  categoryType: "",
                  name: "",
                  createdLink: null,
                });
              }}
              className="bg-primary text-primary-foreground hover:bg-primary/80"
              disabled={!addSubcategoryModal.name.trim()}
            >
              Add
            </Button>
          </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Subcategory Name Modal */}
      <Dialog
        open={editSubcategoryModal.open}
        onOpenChange={(open) =>
          setEditSubcategoryModal({ ...editSubcategoryModal, open })
        }
      >
        <DialogContent className="bg-card border-border text-foreground">
          <DialogHeader>
            <DialogTitle>Edit Subcategory Name</DialogTitle>
            <DialogDescription>
              Update the name of this subcategory
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label>Subcategory Name</Label>
              <Input
                value={editSubcategoryModal.newName}
                onChange={(e) =>
                  setEditSubcategoryModal({
                    ...editSubcategoryModal,
                    newName: e.target.value,
                  })
                }
                className="bg-muted border-border text-foreground"
                autoFocus
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() =>
                setEditSubcategoryModal({
                  open: false,
                  categoryType: "",
                  metadataId: 0,
                  currentName: "",
                  newName: "",
                })
              }
              className="border-border text-muted-foreground hover:text-foreground"
            >
              Cancel
            </Button>
            <Button
              onClick={async () => {
                if (editSubcategoryModal.newName.trim()) {
                  await updateDynamicSubcategoryName(
                    editSubcategoryModal.categoryType,
                    editSubcategoryModal.metadataId,
                    editSubcategoryModal.newName.trim(),
                  );
                  setEditSubcategoryModal({
                    open: false,
                    categoryType: "",
                    metadataId: 0,
                    currentName: "",
                    newName: "",
                  });
                }
              }}
              className="bg-primary text-primary-foreground hover:bg-primary/80"
              disabled={!editSubcategoryModal.newName.trim()}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReceiptViewerModal
        viewer={receiptViewer}
        onClose={closeReceipts}
        images={receiptViewerImages}
        isLoading={isReceiptViewerLoading}
        monthLabel={receiptViewer ? MONTHS[receiptViewer.month - 1] : ""}
        year={year}
        canDelete={!isReadOnly}
        // Service dates are per-car, so the editor is hidden on the aggregated
        // All Cars view (there's no single car whose receipt date this is).
        carId={isAllCars ? undefined : carId}
        canEditServiceDate={!isAllCars}
        // Line-item split review is an edit action (it records a proposed
        // category mapping), so it follows the same gate as delete. Employees
        // and clients keep the read-only view.
        canReviewSplit={!isReadOnly}
        onDeleted={() => {
          queryClient.invalidateQueries({
            queryKey: [
              "/api/income-expense/images",
              carId,
              year,
              receiptViewer?.month,
              receiptViewer?.category,
              receiptViewer?.field,
            ],
          });
          queryClient.invalidateQueries({
            queryKey: ["/api/income-expense/images/summary", carId, year],
          });
        }}
      />
    </div>
  );
}

// Orphaned Form-Submission Row
// Renders an approved receipt whose dynamic subcategory metadata row was deleted
// (so it no longer has a normal DynamicSubcategoryRow). Read-only — there is no
// manual value to edit, only the recovered form amount — so the money is visible
// in its own category section instead of silently living only in the subtotal.
const ORPHAN_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
function OrphanFormRow({
  category,
  field,
  monthly,
  total,
}: {
  category: string;
  field: string;
  monthly: number[];
  total: number;
}) {
  const { receiptCells, openReceipts } = useIncomeExpense();
  // Label: the metadata name is gone, so show the stable id form + a hint that
  // it came from an approved receipt whose category was removed.
  const idPart = field.replace(/^db_/i, "");
  return (
    <tr className="border-b border-border">
      <td className="md:sticky md:left-0 md:z-20 bg-card px-2 py-1 text-left text-muted-foreground border-r border-border text-xs">
        <div className="flex items-center gap-2">
          <span className="truncate text-primary" title={`Approved receipt for a deleted subcategory (#${idPart}). Re-create the subcategory to relabel it.`}>
            Approved Receipt #{idPart}
          </span>
        </div>
      </td>
      {ORPHAN_MONTHS.map((_, i) => {
        const value = monthly[i] || 0;
        const hasReceipts = (receiptCells[`${i + 1}:${category}:${field}`] ?? 0) > 0;
        return (
          <td key={i} className="border-l border-border px-1 py-1 text-right">
            <span
              title={value > 0 ? `$${formatAmount(value)} from an approved form submission` : undefined}
              onClick={hasReceipts ? () => openReceipts(i + 1, category, field, `Approved Receipt #${idPart}`) : undefined}
              className={cn(
                "px-1 py-0.5 rounded block text-xs text-right",
                value === 0 ? "text-gray-600" : "text-primary font-medium",
                hasReceipts && "cursor-pointer underline decoration-dotted underline-offset-2 hover:bg-muted",
              )}
            >
              ${formatAmount(value)}
            </span>
          </td>
        );
      })}
      <td
        className={cn(
          "md:sticky md:right-0 md:z-20 border-l border-border px-1 py-1 text-right font-bold text-xs bg-card",
          total === 0 ? "text-gray-600" : "text-primary",
        )}
      >
        ${formatAmount(total)}
      </td>
    </tr>
  );
}

// Dynamic Subcategory Row Component
interface DynamicSubcategoryRowProps {
  subcategory: any;
  categoryType: string;
  onEditName: () => void;
  onDelete: () => void;
  onUpdateValue: (
    categoryType: string,
    metadataId: number,
    month: number,
    value: number,
    subcategoryName: string,
  ) => Promise<void>;
  isReadOnly?: boolean;
}

function DynamicSubcategoryRow({
  subcategory,
  categoryType,
  onEditName,
  onDelete,
  onUpdateValue,
  isReadOnly = false,
}: DynamicSubcategoryRowProps) {
  const MONTHS = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const { setEditingCell, getFormAmount, receiptCells, openReceipts } = useIncomeExpense();
  const { toast } = useToast();

  const hasFormLink = FORM_BACKED_CATEGORIES.has(categoryType);

  // Approved form submissions for a dynamic (custom) subcategory are keyed by
  // `db_<metadataId>` — the same field value the receipt form stores. Standard
  // rows surface this via <EditableCell>; dynamic rows must do the same here or
  // an approved "Custom Item" submission is invisible in the grid even though it
  // already rolls into the category subtotal (getCategoryMonthFormTotal).
  const formFieldKey = dynamicFieldValue(subcategory.id);
  const formAmountForMonth = (month: number): number =>
    hasFormLink ? getFormAmount(categoryType, formFieldKey, month) : 0;
  const hasReceiptsForMonth = (month: number): boolean =>
    (receiptCells[`${month}:${categoryType}:${formFieldKey}`] ?? 0) > 0;

  const total = subcategory.values.reduce(
    (sum: number, val: any) => sum + (val.value || 0),
    0,
  ) +
    (hasFormLink
      ? MONTHS.reduce((sum, _, i) => sum + formAmountForMonth(i + 1), 0)
      : 0);
  const copyFormLink = async () => {
    const url = buildExpenseFormUrl(
      categoryType as ExpenseFormCategory,
      dynamicFieldValue(subcategory.id),
    );
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Form link copied", description: `Opens the receipt form for "${subcategory.name}".` });
    } catch {
      // Clipboard can be blocked (e.g. insecure context) — show the URL so it can be copied manually.
      toast({ title: "Copy this form link", description: url });
    }
  };

  const handleCellClick = (month: number, currentValue: number) => {
    if (isReadOnly) {
      // Read-only viewers can't open the editor, but can still open the
      // receipts filed on this cell (keyed `db_<metadataId>`, as on Earnings).
      if (hasReceiptsForMonth(month)) {
        openReceipts(month, categoryType, formFieldKey, subcategory.name);
      }
      return;
    }
    setEditingCell({
      category: `dynamic-${categoryType}`,
      field: `subcategory-${subcategory.id}`,
      month,
      value: currentValue,
    });
  };

  return (
    <tr className="border-b border-border">
      <td className="md:sticky md:left-0 md:z-20 bg-card px-2 py-1 text-left text-muted-foreground border-r border-border text-xs">
        <div className="flex items-center gap-2">
          <span className="truncate">{subcategory.name}</span>
          {hasFormLink && (
            <button
              onClick={copyFormLink}
              className="text-[#B8860B] hover:text-[#9A7209] transition-colors"
              title="Copy receipt-form link for this subcategory"
            >
              <Link2 className="w-3 h-3" />
            </button>
          )}
          {!isReadOnly && (
            <>
              <button
                onClick={onEditName}
                className="text-[#D3BC8D] hover:text-[#d4d570] transition-colors"
                title="Edit name"
              >
                <Pencil className="w-3 h-3" />
              </button>
              <button
                onClick={onDelete}
                className="text-red-700 hover:text-red-700 transition-colors"
                title="Delete"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </>
          )}
        </div>
      </td>
      {MONTHS.map((_, i) => {
        const month = i + 1;
        const monthValue = subcategory.values.find(
          (v: any) => v.month === month,
        );
        // Manual value is what the click-to-edit modal changes; the form amount
        // is derived from approved submissions and is added for DISPLAY only.
        const value = monthValue?.value || 0;
        const formAmount = formAmountForMonth(month);
        const displayed = value + formAmount;
        const hasForm = formAmount > 0;

        return (
          <td
            key={month}
            className="border-l border-border px-1 py-1 text-right"
          >
            <span
              onClick={() => handleCellClick(month, value)}
              title={
                hasForm
                  ? `Manual $${formatAmount(value)} + Form $${formatAmount(formAmount)} = Total $${formatAmount(displayed)}`
                  : undefined
              }
              className={cn(
                "px-1 py-0.5 rounded block text-xs text-right transition-colors",
                isReadOnly && !hasReceiptsForMonth(month) ? "cursor-default" : "cursor-pointer hover:bg-muted",
                hasReceiptsForMonth(month) && "underline decoration-dotted underline-offset-2",
                displayed === 0
                  ? "text-gray-600"
                  : hasForm
                    ? "text-primary font-medium"
                    : "text-[#D3BC8D]",
              )}
            >
              ${formatAmount(displayed)}
            </span>
          </td>
        );
      })}
      <td
        className={cn(
          "md:sticky md:right-0 md:z-20 border-l border-border px-1 py-1 text-right font-bold text-xs bg-card",
          total === 0 ? "text-gray-600" : "text-[#D3BC8D]",
        )}
      >
        ${formatAmount(total)}
      </td>
    </tr>
  );
}

// Helper components
interface CategorySectionProps {
  title: string;
  isExpanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  hasActions?: boolean;
}

function CategorySection({
  title,
  isExpanded,
  onToggle,
  children,
  hasActions = true,
}: CategorySectionProps) {
  // Employees only see the three whitelisted sections; everything else
  // (income, splits, totals, summary, EBITDA, history, office support,
  // parking/labor) is hidden entirely. Admins are unaffected.
  const isEmployeeView = useIsEmployeeView();
  if (isEmployeeView && !isSectionAllowedForEmployee(title)) {
    return null;
  }
  return (
    <>
      <tr id={reportSectionId(title)?`report-${reportSectionId(title)}`:undefined} className="bg-primary scroll-mt-24">
        {/*
          Split into two cells so the title can be sticky on desktop:
          • Cell 1 (sticky): holds the title text, same min-width as the
            Category column so it perfectly overlaps that column on freeze.
          • Cell 2 (scrollable): fills the remaining 13 columns with the
            primary background colour and scrolls away to the right.
          On mobile (< md) both cells are static and scroll normally.
          The chevron toggle is always shown — both per-car and All Cars
          views support expand/collapse.
        */}
        <td
          className="md:sticky md:left-0 md:z-30 bg-primary px-2 py-1.5 border-b border-primary min-w-[150px] max-w-[180px] cursor-pointer"
          onClick={onToggle}
        >
          <div className="flex items-center gap-2">
            {isExpanded ? (
              <ChevronDown className="w-4 h-4 text-primary-foreground shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 text-primary-foreground shrink-0" />
            )}
            <span className="text-xs font-semibold text-primary-foreground">
              {title}
            </span>
          </div>
        </td>
        <td
          colSpan={13}
          className="bg-primary border-b border-primary cursor-pointer"
          onClick={onToggle}
        />
      </tr>
      {isExpanded && children}
    </>
  );
}

interface CategoryRowProps {
  label: string;
  /** Optional gold italic note rendered next to the label (e.g. "100% Host Share"). */
  splitLabel?: string;
  /**
   * A month's figure, or null when the backend could not compute it
   * (row.splitsUnavailable). null renders as an em dash and makes the row
   * Total an em dash too — summing the months that did compute would hide
   * the failure, which is the bug this guards against.
   */
  values: (number | null)[];
  percentageValues?: number[]; // For split rows, this stores the percentage
  category?: string;
  field?: string;
  isEditable?: boolean;
  isEditablePerMonth?: (month: number) => boolean; // Function to determine if a specific month is editable
  isInteger?: boolean;
  isTotal?: boolean;
  hideTotal?: boolean; // Hide the total column for this row
  formatType?: "managementSplit" | "ownerSplit";
  monthModes?: { [month: number]: 50 | 70 };
  isPercentage?: boolean;
  // Number of decimal places to render when isPercentage is true. Defaults to
  // 0 to keep split-mode rows rendering as "50%"/"30%" as before.
  percentageDecimals?: number;
  showAmountAndPercentage?: boolean; // Show both amount and percentage
  totalOverride?: number; // Override the auto-summed total (e.g. for averages)
  /**
   * Dollar-weighted annual percentage for the Total cell of a
   * `showAmountAndPercentage` split row, replacing the old
   * `sum(percentages) / 12` mean (which divided by 12 regardless of how many
   * months had data — a 3-month car at a flat 50/50 rendered 13%).
   *
   * Supplied already-resolved by the caller (see computeAnnualSplitPercent in
   * @/lib/annualSplitPercent) because the two unavailability conditions have
   * their signals at the CALL SITE, not here: the split dollars in `values`
   * have already been coerced to 0/null by then, so this component cannot
   * tell an unknown month from a legitimate $0 one.
   *
   * `percent: null` renders the percentage half as an em dash with a tooltip
   * naming which condition applied. Omit the prop entirely to keep the
   * original /12 mean (every non-split row).
   */
  annualPercentOverride?: AnnualSplitPercentResult;
  // Bypass the /admin/income-expenses (All Cars page) read-only guard so this
  // specific row can still be typed in by the admin. Used for true All-Cars
  // manual entries (EBITDA Interest/Taxes/Depreciation/Amortization and the
  // QB Parking Airport row) that have no per-car source.
  alwaysEditable?: boolean;
  /** When true, show ✏️ and 🗑️ icons next to the label. The icons are only
   *  visible in edit mode (never on the read-only /admin/income-expenses page).
   *  ✏️ focuses month-1 for editing; 🗑️ hides the sub-category for this car. */
  onEdit?: () => void;
  onHide?: () => void;
  /** When true this standard row is hidden for the current car — the row is
   *  not rendered at all (and is excluded from totals by the caller). */
  hidden?: boolean;
  /** Called when a non-editable percentage cell is clicked. Receives the 1-based month number. */
  onPercentCellClick?: (month: number) => void;
  /** When true, render "…" instead of computed values — the I&E fetch this
   *  row's calculation depends on is still in flight. Without this, the row
   *  briefly shows getEmptyData()'s zeroed placeholder as real $0.00. */
  isLoading?: boolean;
  /** Gold-highlighted row, e.g. Income Car Rentals - Turo (Trip Income). */
  isHighlighted?: boolean;
}

/** Small sub-heading inside a section (e.g. "Income" / "Expenses" under EBITDA). */
function EbitdaGroupRow({ label, indent = false }: { label: string; indent?: boolean }) {
  // `indent`: a group inside "Income" (Reimbursed Income, Car Management
  // Other Income), set in from the "Income" / "Expenses" headings.
  return (
    <tr className={indent ? "bg-muted/30" : "bg-muted/60"}>
      <td
        colSpan={14}
        className={`md:sticky md:left-0 py-1.5 text-xs font-semibold text-foreground ${indent ? "pl-5 pr-2" : "px-2"}`}
      >
        {label}
      </td>
    </tr>
  );
}

function CategoryRow({
  label,
  splitLabel,
  values,
  percentageValues,
  category,
  field,
  isEditable = true,
  isEditablePerMonth,
  isInteger = false,
  isTotal = false,
  hideTotal = false,
  formatType,
  monthModes,
  isPercentage = false,
  percentageDecimals = 0,
  showAmountAndPercentage = false,
  totalOverride,
  annualPercentOverride,
  alwaysEditable = false,
  onEdit,
  onHide,
  hidden = false,
  onPercentCellClick,
  isLoading = false,
  isHighlighted = false,
}: CategoryRowProps) {
  const [location] = useLocation();
  const isEmployeeView = useIsEmployeeView();
  // Approved expense-form submissions contribute a "form amount" that is added
  // to the manual value for DISPLAY. This is needed in the read-only cell branch
  // below too — otherwise approved submissions never appear on the (read-only)
  // /admin/income-expenses grid, only in the editable modal path.
  const { getFormAmount, receiptCells, openReceipts, data } = useIncomeExpense();
  const rentalFields = category === 'history' && field ? [field] : /Trips Taken|Average per trip/i.test(label) ? ['tripsTaken'] : [];
  if (rentalFields.length) values = values.map((value,index) => {
    const row = data.history.find(row => row.month === index+1);
    if (rentalFields.some(key => rentalMetric((row as any)?.[key]) === null)) return null;
    return category === 'history' ? rentalMetric((row as any)?.[field!]) : value;
  });
  // Hidden standard rows are removed entirely from this car's table. They are
  // also excluded from section totals by the caller (see isRowHidden).
  // (Placed after hooks to respect the rules of hooks.)
  if (hidden) return null;
  // Employees only see the whitelisted rows; any other fixed row (Car Payment,
  // Car Insurance, Cleaning Supplies, Labor - Detailing, Wipers, the income/
  // split/total rows, etc.) is hidden. Admins see everything.
  if (isEmployeeView && !isRowAllowedForEmployee(label)) {
    return null;
  }
  // Categories whose data is stored globally at car_id = 0 (not aggregated from
  // per-car rows) — these are manual entries on the All Cars page and should
  // stay editable there, so they bypass the blanket read-only guard.
  const isGlobalManualEntryCategory =
    category === "officeSupport" || category === "parkingAirportQB";
  const isReadOnly =
    isEmployeeView ||
    (location.startsWith("/admin/income-expenses") &&
      !alwaysEditable &&
      !isGlobalManualEntryCategory);
  // Override isEditable if in read-only mode
  const effectiveIsEditable = isReadOnly ? false : isEditable;

  // Calculate total - ensure all values are numbers (or use override if provided).
  // For currency rows, round each month's value to the nearest cent before summing
  // so the yearly total exactly matches the sum of what's shown in each month cell
  // (otherwise accumulated sub-cent floats can drift the total by several dollars).
  // Annual form-amount contribution for this row (approved submissions across
  // all 12 months), so the row's Total column matches the sum of the month
  // cells (each of which now includes its form amount). Only form-aware
  // currency fields carry a form amount. Category subtotals add their own form
  // totals separately via getCategoryMonthFormTotal, so this stays row-local.
  const isFormAwareRow =
    !!category && !!field && !isPercentage && !isInteger && FORM_AWARE_CATEGORIES.has(category);
  // 1-based month numbers whose value is unavailable, for the total's tooltip.
  const unavailableMonths = values
    .map((v, i) => (v === null ? i + 1 : 0))
    .filter((m) => m > 0);
  const hasUnavailable = unavailableMonths.length > 0;
  // Rental rows (days/trips and the per-trip averages) are unknown for every
  // month a car had no verified Turo activity, so dashing the whole total
  // whenever one month is unknown left it blank for nearly every car. They show
  // the known months' total marked partial; it dashes only when none is known.
  const showsPartialTotal =
    rentalFields.length > 0 && hasUnavailable && unavailableMonths.length < values.length;

  const summedTotal = values.reduce<number>((sum, val, i) => {
    const numVal = typeof val === "number" && !isNaN(val) ? val : 0;
    const cellForm = isFormAwareRow ? getFormAmount(category!, field!, i + 1) : 0;
    const combined = numVal + cellForm;
    const rounded = isInteger ? combined : Math.round(combined * 100) / 100;
    return sum + rounded;
  }, 0);
  const total =
    typeof totalOverride === "number" && !isNaN(totalOverride)
      ? totalOverride
      : summedTotal;

  // Helper to format value based on formatType
  const formatValue = (value: number | null, month: number) => {
    // Could not be computed — never render it as a number.
    if (value === null) return UNAVAILABLE_DASH;
    // For Negative Balance Carry Over, display in parentheses format for negative values
    // e.g., -3 => (3), -100 => (100), 0 => $0.00
    if (field === "negativeBalanceCarryOver") {
      if (value < 0) {
        return `(${formatAmount(Math.abs(value))})`;
      }
      return `$${formatAmount(value)}`;
    }

    if (showAmountAndPercentage && percentageValues) {
      // Show both calculated amount and percentage
      const percentage = percentageValues[month - 1] || 0;
      return `$${formatAmount(value)} (${percentage.toFixed(0)}%)`;
    } else if (isPercentage) {
      // Format as percentage; number of decimals configurable via `percentageDecimals`.
      return `${value.toFixed(percentageDecimals)}%`;
    } else if (formatType === "managementSplit" || formatType === "ownerSplit") {
      // Format: $ {splitAmount.toFixed(2)}
      return `$ ${formatAmount(value)}`;
    } else if (isInteger) {
      return value.toString();
    } else {
      return `$${formatAmount(value)}`;
    }
  };

  // Format total based on formatType
  // For all currency values, format as: $ {total.toFixed(2)}
  const formatTotal = () => {
    if (showAmountAndPercentage && percentageValues) {
      // Annual percentage is dollar-weighted (total split $ / total rental
      // income), supplied by the caller — NOT a mean of the twelve monthly
      // percentages. The old `sum(percentages) / 12` counted every inactive
      // month as a 0 in the numerator while still dividing by 12, so a
      // 3-month car at a flat 50/50 rendered 13%.
      if (annualPercentOverride) {
        const { percent, reason } = annualPercentOverride;
        // Unavailable for either of two distinct reasons (see
        // @/lib/annualSplitPercent) — render a dash, never 0%, never NaN%.
        // The amount half is still known and still shown.
        if (percent === null) {
          return `$${formatAmount(total)} (${UNAVAILABLE_DASH})`;
        }
        return `$${formatAmount(total)} (${percent.toFixed(0)}%)`;
      }
      const avgPercentage =
        percentageValues.reduce((sum, val) => sum + (val || 0), 0) / 12;
      return `$${formatAmount(total)} (${avgPercentage.toFixed(0)}%)`;
    } else if (isPercentage) {
      // When the caller supplies a totalOverride for a percentage row, it is
      // already the correct annual figure (e.g. annual EBITDA / annual rental)
      // and should be rendered as-is. Otherwise fall back to the per-month
      // average, preserving the original behavior for rows like split %.
      const displayTotal =
        typeof totalOverride === "number" && !isNaN(totalOverride)
          ? total
          : total / 12;
      return `${displayTotal.toFixed(percentageDecimals)}%`;
    } else if (formatType === "managementSplit" || formatType === "ownerSplit") {
      // Split totals: $ {total.toFixed(2)}
      return `$ ${formatAmount(total)}`;
    } else if (isInteger) {
      // Integer values (like trips, days): just the number
      return total.toString();
    } else {
      // All other currency values: $ {total.toFixed(2)}
      return `$ ${formatAmount(total)}`;
    }
  };

  return (
    <tr
      className={cn(
        "border-b border-border",
        isTotal && "bg-background font-semibold",
        isHighlighted && "bg-[#D3BC8D]/20 font-semibold",
      )}
    >
      <td
        className={cn(
          "md:sticky md:left-0 md:z-20 bg-card px-2 py-1 text-left text-muted-foreground border-r border-border text-xs",
          // The sticky label cell needs an opaque background; tint it with an
          // inset shadow so the highlight still reads under horizontal scroll.
          isHighlighted && "text-[#B8860B] font-semibold shadow-[inset_0_0_0_9999px_rgba(211,188,141,0.2)]",
        )}
        title={label}
      >
        {onEdit || onHide ? (
          <div className="flex items-center gap-1.5">
            <span className="truncate">{label}</span>
            {splitLabel && (
              <span className="truncate italic text-[#B8860B] font-medium">
                {splitLabel}
              </span>
            )}
            {onEdit && !isReadOnly && (
              <button
                onClick={onEdit}
                className="text-[#D3BC8D] hover:text-[#d4d570] transition-colors shrink-0"
                title="Edit values"
              >
                <Pencil className="w-3 h-3" />
              </button>
            )}
            {onHide && !isReadOnly && (
              <button
                onClick={onHide}
                className="text-red-700 hover:text-red-800 transition-colors shrink-0"
                title="Hide this sub-category"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <span className="truncate">{label}</span>
            {splitLabel && (
              <span className="truncate italic text-[#B8860B] font-medium">
                {splitLabel}
              </span>
            )}
          </div>
        )}
      </td>
      {values.map((value, i) => {
        const month = i + 1;
        // Ensure value is a number and handle null/undefined
        const isUnavailable = value === null;
        const cellValue =
          typeof value === "number" && !isNaN(value) ? value : 0;
        // Form-amount contribution (approved expense-form submissions) for this
        // cell — only for form-aware currency fields, never for percentages/
        // integers. Mirrors EditableCell so the read-only branch below shows the
        // same total the editable path does.
        const cellFormAmount =
          category && field && !isPercentage && !isInteger && FORM_AWARE_CATEGORIES.has(category)
            ? getFormAmount(category, field, month)
            : 0;
        // Determine if this specific month is editable
        const isMonthEditable = isReadOnly
          ? false
          : isEditablePerMonth
            ? isEditablePerMonth(month)
            : effectiveIsEditable;

        return (
          <td
            key={month}
            className="border-l border-border px-1 py-1 text-right"
          >
            {isLoading ? (
              <span className="text-xs text-right block text-muted-foreground">…</span>
            ) : category && field && isMonthEditable ? (
              showAmountAndPercentage && percentageValues ? (
                // For split rows, edit the percentage value
                <>
                  <div className="text-xs text-right">
                    <span className={cn(cellValue === 0 && "text-gray-600")}>
                      ${formatAmount(cellValue)}
                    </span>
                  </div>
                  <EditableCell
                    value={percentageValues[month - 1] || 0}
                    month={month}
                    category={category}
                    field={field}
                    isEditable={effectiveIsEditable}
                    isInteger={false}
                    isPercentage={true}
                  />
                </>
              ) : (
                <EditableCell
                  value={cellValue}
                  unavailable={isUnavailable}
                  reviewNeeded={category === 'history' && !!data.history.find(row=>row.month===month)?.rentalReviewNeeded}
                  description={category === 'history' ? data.history.find(row=>row.month===month)?.rentalMetricsWarning || (field === 'carsAvailableForRent' ? 'Shared fleet count entered on the dashboard.' : `${(data.history.find(row=>row.month===month) as any)?.[`${field}Source`] === 'manual' ? 'Reviewed manual entry' : 'Calculated from imported Turo reservations'}.`) : undefined}
                  month={month}
                  category={category}
                  field={field}
                  isEditable={effectiveIsEditable}
                  isInteger={isInteger}
                  isPercentage={isPercentage}
                />
              )
            ) : (
              (() => {
                // Add the approved-form contribution for display. hasForm drives
                // the highlight + tooltip so a read-only cell that only has form
                // money (manual $0) still renders visibly, not as gray $0.
                const displayedCellValue = isUnavailable ? null : cellValue + cellFormAmount;
                const hasForm = cellFormAmount > 0;
                // View-only receipt access (e.g. clients, who never get
                // EditableCell): clicking the amount opens any uploaded
                // receipt for this cell. Only for plain currency fields —
                // never percentage/integer rows, and never when
                // onPercentCellClick already owns this cell's click.
                const canViewReceipt =
                  !onPercentCellClick &&
                  !isPercentage &&
                  !isInteger &&
                  !!category &&
                  !!field &&
                  (receiptCells[`${month}:${category}:${field}`] ?? 0) > 0;
                return (
                  <span
                    className={cn(
                      "text-xs text-right block",
                      displayedCellValue === 0 && "text-gray-600",
                      isUnavailable && "text-muted-foreground",
                      hasForm && "text-primary font-medium",
                      onPercentCellClick && !isReadOnly && "cursor-pointer hover:bg-muted px-2 py-1 rounded transition-colors",
                      canViewReceipt && "cursor-pointer underline decoration-dotted underline-offset-2 hover:text-primary",
                    )}
                    onClick={
                      onPercentCellClick && !isReadOnly
                        ? () => onPercentCellClick(month)
                        : canViewReceipt
                          ? () => openReceipts(month, category!, field!, label)
                          : undefined
                    }
                    title={
                      isUnavailable
                        ? category === "history" ? data.history.find(row=>row.month===month)?.rentalMetricsWarning || "Enter a reviewed value; automatic data is unavailable." : "This month's figure could not be computed."
                        : hasForm
                        ? `Manual $${formatAmount(cellValue)} + Form $${formatAmount(cellFormAmount)} = Total $${formatAmount((displayedCellValue as number))}`
                        : category === "history" && data.history.find(row=>row.month===month)?.rentalMetricsWarning
                          ? data.history.find(row=>row.month===month)?.rentalMetricsWarning ?? undefined
                        : onPercentCellClick && !isReadOnly
                          ? "Click to edit Co-Host %"
                          : canViewReceipt
                            ? "View uploaded receipt"
                            : undefined
                    }
                  >
                    {formatValue(displayedCellValue, month)}
                  </span>
                );
              })()
            )}
          </td>
        );
      })}
      {!hideTotal && (
        <td
          className={cn(
            "md:sticky md:right-0 md:z-20 border-l border-border px-1 py-1 text-right text-foreground font-bold text-xs",
            isTotal ? "bg-background" : "bg-card",
            // Trip Income's Total highlighted like the rest of its row (Cathy,
            // 2026-11-26); the opaque sticky cell is tinted with an inset shadow.
            isHighlighted && "text-[#B8860B] shadow-[inset_0_0_0_9999px_rgba(211,188,141,0.2)]",
          )}
        >
          {isLoading ? (
            "…"
          ) : showsPartialTotal ? (
            <span
              title={`Partial total — ${unavailableMonths
                .map((m) => MONTHS[m - 1])
                .join(", ")} need${unavailableMonths.length === 1 ? "s" : ""} review and ${unavailableMonths.length === 1 ? "is" : "are"} not included.`}
            >
              {formatTotal()}
            </span>
          ) : hasUnavailable ? (
            <span
              className="text-muted-foreground"
              title={`Total unavailable — ${unavailableMonths
                .map((m) => MONTHS[m - 1])
                .join(", ")} could not be computed. Summing the remaining months would hide the failure.`}
            >
              {UNAVAILABLE_DASH}
            </span>
          ) : annualPercentOverride && annualPercentOverride.percent === null ? (
            // The AMOUNT is known; only the annual percentage is unavailable,
            // so this renders "$X (—)" rather than dashing the whole cell.
            // (A null MONTH is the other case and is handled above: that dashes
            // the amount too, because summing the months that did compute
            // would hide the failure.) The tooltip names which of the two
            // percentage conditions applied — they look identical but mean
            // different things.
            <span
              title={annualSplitPercentTooltip(annualPercentOverride.reason!)}
            >
              {formatTotal()}
            </span>
          ) : (
            formatTotal()
          )}
        </td>
      )}
    </tr>
  );
}
