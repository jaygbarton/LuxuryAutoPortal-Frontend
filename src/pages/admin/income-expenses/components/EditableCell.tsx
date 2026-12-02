import React from "react";
import { useIncomeExpense } from "../context/IncomeExpenseContext";
import { cn } from "@/lib/utils";
import { formatAmount } from "@/lib/formatAmount";

interface EditableCellProps {
  value: number;
  unavailable?: boolean;
  description?: string;
  /** A blank that needs a person to look (shown as "Review"), rather than simply nothing to show. */
  reviewNeeded?: boolean;
  month: number;
  category: string;
  field: string;
  isEditable: boolean;
  isInteger?: boolean;
  isPercentage?: boolean;
}

// The only I&E categories whose fields are also tracked by expense form
// submissions. Every other category (parkingFeeLabor, history, etc.) cannot
// receive a "form amount", so we skip the lookup entirely. This keeps
// split %/history/etc. cells untouched by form-amount math. officeSupport
// submissions are fleet-wide (car_id 0) and only show on the All Cars view.
export const FORM_AWARE_CATEGORIES = new Set([
  "income",
  "directDelivery",
  "cogs",
  "reimbursedBills",
  "officeSupport",
]);

export default function EditableCell({
  value,
  unavailable = false,
  description,
  reviewNeeded = false,
  month,
  category,
  field,
  isEditable,
  isInteger = false,
  isPercentage = false,
}: EditableCellProps) {
  const { setEditingCell, editingCell, getFormAmount } = useIncomeExpense();

  const isCurrentlyEditing =
    editingCell?.category === category &&
    editingCell?.field === field &&
    editingCell?.month === month;

  // Form-amount contribution for this cell (0 when the category is not
  // form-aware, when the cell is rendered in non-currency mode, or when there
  // are no approved submissions). Percentages and integer cells (days/trips)
  // are never augmented with form amounts.
  const formAmount =
    !isPercentage && !isInteger && FORM_AWARE_CATEGORIES.has(category)
      ? getFormAmount(category, field, month)
      : 0;
  const displayedTotal = value + formAmount;
  const hasFormContribution = formAmount > 0;

  const handleClick = () => {
    if (!isEditable) return;
    // IMPORTANT: we pass the manual (DB) value here, not displayedTotal. The
    // modal edits the manual amount; the form amount is sourced separately
    // from approved submissions and cannot be edited from the I&E page.
    setEditingCell({ category, field, month, value });
  };

  // A blank with a known reason (e.g. two Turo trips overlap on this car) says "Review", so staff can see
  // it needs a look; a bare dash was easy to read as "nothing happened" (Cathy, Dec 2026).
  const needsReview = unavailable && reviewNeeded;
  const displayValue = unavailable ? (needsReview ? "Review" : "—") : isPercentage
    ? `${value.toFixed(0)}%`
    : isInteger
    ? value.toString()
    : `$${formatAmount(displayedTotal)}`;

  if (!isEditable) {
    return (
      <span
        className={cn(
          "text-xs text-right block",
          displayedTotal === 0 && "text-gray-600",
          hasFormContribution && "text-primary",
          needsReview && "font-medium text-amber-700 underline decoration-dotted underline-offset-2"
        )}
        aria-label={needsReview ? `Needs review: ${description}` : undefined}
        title={description || (hasFormContribution ? `Includes $${formatAmount(formAmount)} from approved form submissions` : undefined)}
      >
        {displayValue}
      </span>
    );
  }

  return (
    <span
      onClick={handleClick}
      className={cn(
        "cursor-pointer hover:bg-muted px-2 py-1 rounded block text-xs text-right transition-colors",
        displayedTotal === 0 && "text-gray-600",
        hasFormContribution && "text-primary font-medium",
        needsReview && "font-medium text-amber-700 underline decoration-dotted underline-offset-2",
        isCurrentlyEditing && "bg-muted ring-1 ring-[#D3BC8D]"
      )}
      aria-label={needsReview ? `Needs review: ${description}. Click to enter a reviewed value.` : undefined}
      title={
        description || (hasFormContribution
          ? `Manual $${formatAmount(value)} + Form $${formatAmount(formAmount)} = Total $${formatAmount(displayedTotal)}`
          : undefined)
      }
    >
      {displayValue}
    </span>
  );
}
