/** Month arithmetic and wording for HR → Commissions. Months are "YYYY-MM". */
import { formatAmount } from "@/lib/formatAmount";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const index = y * 12 + (m - 1) + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export function monthName(month: string, style: "long" | "short" | "narrow" = "long", withYear = false): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleString("en-US", { month: style, ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
}

/** The month to show: ?month=YYYY-MM when it is a real month up to this one, otherwise this month. */
export function chosenMonth(search: string, thisMonth: string): string {
  const asked = new URLSearchParams(search).get("month");
  return asked && MONTH.test(asked) && asked <= thisMonth ? asked : thisMonth;
}

/** "+$12.00 vs October 1–20", or null when both are zero. */
export function comparison(amount: number, previous: number, label: string): { text: string; direction: "up" | "down" | "same" } | null {
  if (amount === 0 && previous === 0) return null;
  const diff = Math.round((amount - previous) * 100) / 100;
  if (diff === 0) return { text: `Same as ${label}`, direction: "same" };
  return { text: `${diff > 0 ? "+" : "-"}$${formatAmount(Math.abs(diff))} vs ${label}`, direction: diff > 0 ? "up" : "down" };
}
