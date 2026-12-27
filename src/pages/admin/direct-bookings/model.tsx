/** What the Direct Bookings screens share: a booking as the list and the trip page see it, and the words for its states. */
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getProxiedImageUrl } from "@/lib/queryClient";
import { clock, money, rentalApi, shortDay, type AgreementSection, type CheckStatus, type Quote } from "@/lib/directRental";
import type { ChangeRequestView, TripBalance, TripChange } from "./ChangeDates";
import { ROOT } from "./shared";

export type Status = "pending" | "requested" | "confirmed" | "active" | "completed" | "cancelled" | "expired";
export interface Row {
  id: number; reference: string; status: Status; car: string; start: string; end: string; customer: string; email: string; phone: string;
  licenseStatus: CheckStatus; insuranceStatus: CheckStatus; insuranceChoice: "own" | "bonzah" | null; paymentStatus: string; dueNowCents: number; paidCents: number; signed: boolean; needsAttention: boolean;
  /** The renter asked for a change to the trip and staff have not answered yet. */
  changeRequested?: boolean;
  insuranceProvider?: string | null; depositCents?: number; depositRefundedCents?: number;
  /** A trial run paid with a Stripe test key, or marked by staff. */
  isTest?: boolean; carId?: number; locationName?: string;
}
export interface CarCard { photo: string | null; plate: string | null }
export interface Detail {
  id: number; reference: string; status: Status; version: number; createdAt: string; holdExpiresAt: string | null; isTest?: boolean;
  car: { id: number; name: string; year: number | null; plate: string | null; photo?: string | null }; start: string; end: string; locationName: string; quote: Quote;
  /** A custom delivery: the straight-line miles from the car's home (null when the address lookup did not answer). */
  customDelivery?: { miles: number | null; limitMiles: number } | null;
  customer: Record<string, any>; licenseStatus: CheckStatus; licenseProvider: string | null; insuranceChoice: "own" | "bonzah" | null; insuranceStatus: CheckStatus; insuranceProvider: string | null;
  protectionLabel: string | null; protectionCents: number; protectionPolicyId: string | null;
  paymentStatus: string; paidCents: number; paidAt: string | null; depositRefundedCents: number; canRefundOnline: boolean;
  agreement: { sections: AgreementSection[]; fields: Record<string, string>; defaults: Record<string, string>; edited: string[]; signed: boolean; signedRevision: number | null; signedAt: string | null; signedName: string | null };
  staffNotes: string | null; customerUrl: string;
  /** Staff can move the trip's dates (not on a cancelled, expired or unfinished booking). */
  canChangeDates?: boolean; tripChanges?: TripChange[]; balance?: TripBalance;
  /** A change the renter asked for, waiting for staff to approve or decline. */
  changeRequest?: ChangeRequestView | null;
}

export const STATUS: Record<Status, { label: string; tone: string }> = {
  pending: { label: "In progress", tone: "border-zinc-400 text-zinc-500" },
  requested: { label: "Needs payment", tone: "border-amber-500 text-amber-600" },
  confirmed: { label: "Confirmed", tone: "border-emerald-500 text-emerald-600" },
  active: { label: "On trip", tone: "border-sky-500 text-sky-600" },
  completed: { label: "Returned", tone: "border-zinc-400 text-zinc-500" },
  cancelled: { label: "Cancelled", tone: "border-red-400 text-red-500" },
  expired: { label: "Expired", tone: "border-zinc-300 text-zinc-400" },
};
/** The checks in words. Staff never see the stored codes. */
export const CHECK: Record<CheckStatus, string> = { not_started: "Not started", pending: "In progress", verified: "Verified", needs_review: "To be checked", failed: "Rejected" };
/** Who or what made a check, in words. */
const PROVIDER: Record<string, string> = { stripe: "checked online", stripe_identity: "checked online", axle: "checked online", bonzah: "Bonzah, bought in checkout", bonzah_proof: "proofs uploaded", manual: "proof uploaded", staff: "set by staff" };
export const providerLabel = (provider: string | null | undefined) => (provider ? PROVIDER[provider] ?? provider.replace(/_/g, " ") : "");
export const PAYMENT: Record<string, string> = { unpaid: "not paid", paid: "paid", refunded: "refunded", partially_refunded: "partly refunded" };
export const toCents = (text: string) => { const value = Number(text.replace(/[$,\s]/g, "")); return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) : null; };

/** What staff still have to do on a booked rental, in the order it matters. */
export function openItems(row: Row): string[] {
  const booked = row.status === "requested" || row.status === "confirmed";
  return [
    row.changeRequested ? "Renter asked for a change" : "",
    booked && row.insuranceStatus === "failed" ? "Insurance rejected, waiting for the renter" : "",
    booked && row.insuranceStatus !== "verified" && row.insuranceStatus !== "failed" ? "Check insurance proofs" : "",
    booked && row.licenseStatus !== "verified" ? (row.licenseStatus === "failed" ? "License rejected" : "Check license") : "",
    booked && row.paymentStatus !== "paid" ? `Take payment ${money(row.dueNowCents)}` : "",
    booked && !row.signed ? "Agreement not signed" : "",
    row.status === "completed" && (row.depositCents ?? 0) > 0 && row.paidCents > 0 && !(row.depositRefundedCents ?? 0) ? `Refund deposit ${money(row.depositCents ?? 0)}` : "",
  ].filter(Boolean);
}

export function StatusBadge({ status }: { status: Status }) { return <Badge variant="outline" className={STATUS[status].tone}>{STATUS[status].label}</Badge>; }
/** Marks a trial run, so nobody takes it for a rental. */
export function TestBadge() { return <Badge variant="outline" data-test-booking className="border-fuchsia-500 text-fuchsia-600 dark:text-fuchsia-400">Test</Badge>; }
export function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words text-sm">{children || "—"}</dd></div>;
}
export function Loading({ what }: { what: string }) { return <p className="flex items-center text-sm text-muted-foreground" role="status"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading {what}…</p>; }
export function Failed({ error, retry }: { error: unknown; retry: () => void }) {
  return <p role="alert" className="text-sm text-destructive">{(error as Error)?.message || "That could not be loaded."} <button type="button" className="underline" onClick={retry}>Retry</button></p>;
}
/** A page's title and the line under it. */
export function PageHead({ title, children, actions }: { title: string; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><h3 className="text-lg font-semibold leading-tight">{title}</h3>{children && <p className="mt-1 text-sm text-muted-foreground">{children}</p>}</div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
/** A small car photo, or a plain tile when the car has none. */
export function CarPhoto({ url, className = "h-16 w-24" }: { url?: string | null; className?: string }) {
  return url
    ? <img src={getProxiedImageUrl(url, 256)} alt="" loading="lazy" className={`${className} shrink-0 rounded-md object-cover`} onError={e => { e.currentTarget.style.visibility = "hidden"; }} />
    : <span aria-hidden="true" className={`${className} shrink-0 rounded-md bg-muted`} />;
}

/** Every booking, newest first. Test bookings only when asked for. */
export const listKey = (tests: boolean) => [ROOT, "list", tests ? "with-tests" : "real"];
export function useBookings(tests: boolean) {
  return useQuery({ queryKey: listKey(tests), staleTime: 15_000, refetchInterval: 60_000,
    queryFn: () => rentalApi<{ bookings: Row[]; cars?: Record<string, CarCard> }>(`${ROOT}${tests ? "?tests=include" : ""}`) });
}

const day10 = (wall: string) => wall.slice(0, 10);
export const timeOf = (wall: string) => clock(wall.slice(11, 16));
/** "Today", "Tomorrow", then the date. */
export function dayLabel(day: string, today: string): string {
  if (day === today) return "Today";
  const next = new Date(`${today}T12:00:00`); next.setDate(next.getDate() + 1);
  const tomorrow = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;
  return day === tomorrow ? "Tomorrow" : shortDay(day);
}
export interface TripEvent { row: Row; day: string; line: string; tone: "go" | "warn" | "calm"; sub?: string }
/**
 * The cards of the Booked page: what happens next on each booked trip, on the day it happens. A trip not
 * yet collected has a card on its pick-up day; a trip under way has one today and one on its return day.
 * Anything that should already have happened sits under Today until staff deal with it.
 */
export function tripEvents(rows: Row[], today: string): TripEvent[] {
  const events: TripEvent[] = [];
  for (const row of rows) {
    const start = day10(row.start), end = day10(row.end), checks = openItems(row).filter(item => !item.startsWith("Take payment"));
    if (row.status === "requested") events.push({ row, day: start < today ? today : start, line: "Needs payment", tone: "warn", sub: `Starts ${start < today ? `${shortDay(start)} (already due)` : `at ${timeOf(row.start)}`}` });
    else if (row.status === "confirmed") {
      const late = start < today;
      events.push({ row, day: late ? today : start, line: checks.length ? "Checks to do" : late ? "Not marked picked up" : `Starts at ${timeOf(row.start)}`, tone: checks.length || late ? "warn" : "go",
        sub: checks.length || late ? `${late ? `Was due to start ${shortDay(start)}` : `Starts at ${timeOf(row.start)}`}` : undefined });
    } else if (row.status === "active") {
      if (end > today) events.push({ row, day: today, line: "In progress", tone: "calm", sub: `Ends ${shortDay(end)} at ${timeOf(row.end)}` });
      events.push({ row, day: end < today ? today : end, line: end < today ? "Not marked returned" : `Ends at ${timeOf(row.end)}`, tone: end < today ? "warn" : "go", sub: end < today ? `Was due back ${shortDay(end)}` : undefined });
    }
  }
  return events.sort((a, b) => a.day.localeCompare(b.day) || a.row.start.localeCompare(b.row.start) || a.row.id - b.row.id);
}
