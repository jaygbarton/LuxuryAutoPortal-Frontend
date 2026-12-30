// Year End Reconciliation (Cathy, 2026-12-30).
//
// Late receipts for a year are entered under "Year End Reconciliation", stored
// as month 13. "Year End Split" (month 14) is never stored: it is the final
// December — December + Year End Reconciliation, through December's split %,
// mode and ski-racks owner — and is what December's client payment pays. The
// backend (incomeExpenseService-raw-sql.ts withYearEndReconMerged) returns
// month 14 rows already merged, and month 13's computed figures as the change
// the reconciliation makes to December, so on every line
//   December + Year End Reconciliation = Year End Split
// and the year's Total is Jan..Nov + Year End Split.

export const YEAR_END_RECON_MONTH = 13;
export const YEAR_END_SPLIT_MONTH = 14;
export const YEAR_END_RECON_FIRST_YEAR = 2026;

export const BASE_MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function hasYearEndRecon(year: number | string): boolean {
  return Number(year) >= YEAR_END_RECON_FIRST_YEAR;
}

/** Column labels for a year: Jan..Dec, plus the Year End pair from 2026. */
export function monthLabelsFor(year: number | string): string[] {
  return hasYearEndRecon(year)
    ? [...BASE_MONTH_LABELS, "Year End Recon", "Year End Split"]
    : BASE_MONTH_LABELS;
}

/** A month number as people read it: "Jan".."Dec", or the Year End names. */
export function monthLabel(month: number): string {
  if (month === YEAR_END_RECON_MONTH) return "Year End Reconciliation";
  if (month === YEAR_END_SPLIT_MONTH) return "Year End Split";
  return BASE_MONTH_LABELS[month - 1] ?? String(month);
}

export function isYearEndMonth(month: number): boolean {
  return month === YEAR_END_RECON_MONTH || month === YEAR_END_SPLIT_MONTH;
}

/**
 * The month a carry-over looks back to: the month before, except the Year End
 * Split, which replaces December and so follows November.
 */
export function previousMonthOf(month: number): number {
  return month === YEAR_END_SPLIT_MONTH ? 11 : month - 1;
}

/**
 * The months a year's Total adds up: Jan..Nov and the Year End Split (the
 * final December) when the row carries the Year End pair; otherwise all.
 */
export function annualValues<T>(values: T[]): T[] {
  return values.length === YEAR_END_SPLIT_MONTH
    ? [...values.slice(0, 11), values[YEAR_END_SPLIT_MONTH - 1]]
    : values;
}

/** Custom-row values with the Year End Split month (December + reconciliation) added. */
export function withYearEndSplitValues<T extends { month: number; value: any }>(
  values: T[],
  year: number | string,
): T[] {
  if (!hasYearEndRecon(year) || !Array.isArray(values)) return values;
  const of = (m: number) => Number(values.find((v) => v?.month === m)?.value) || 0;
  return [
    ...values.filter((v) => v?.month !== YEAR_END_SPLIT_MONTH),
    { month: YEAR_END_SPLIT_MONTH, value: of(12) + of(YEAR_END_RECON_MONTH) } as T,
  ];
}
