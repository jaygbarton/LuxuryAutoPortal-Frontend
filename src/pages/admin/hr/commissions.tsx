/**
 * HR → Commissions: every commission that applies to the signed-in person, and
 * how the chosen month is going for each (compared with last month and with
 * their usual month), plus where they stand in the driver charts.
 *
 * Personal: the server answers for the signed-in employee only (or the
 * employee an admin is viewing as). Company-wide commissions stay under
 * Payments → Commissions.
 */
import { AdminLayout } from "@/components/admin/admin-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api } from "@/lib/api";
import { chosenMonth, comparison, monthName, shiftMonth } from "@/lib/commissionMonth";
import { formatAmount } from "@/lib/formatAmount";
import { mtTodayKey } from "@/lib/mt-datetime";
import { authMeQueryFn } from "@/lib/queryClient";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, DollarSign, Loader2, Plane, Fuel } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useSearch } from "wouter";

export interface MonthTotal { month: string; amount: number }
export interface CommissionTypeMonth {
  type: string; amount: number; entries: number; paid: number; unpaid: number;
  pendingAmount: number; pendingForms: number; previous: number; average: number | null; trend: MonthTotal[];
  records: { id: number; date: string; amount: number; isPaid: boolean; remarks: string }[];
  forms: { id: number; date: string; amount: number; status: "pending" | "declined"; car: string; declineReason: string | null }[];
}
export interface CommissionMonthSummary {
  employee: { id: number; name: string } | null;
  month: string; monthLabel: string; inProgress: boolean; throughDay: number | null; comparisonLabel: string;
  totals: Omit<CommissionTypeMonth, "type" | "records" | "forms">;
  types: CommissionTypeMonth[];
}
export interface DriverStanding {
  location: string;
  parking: { trips: number; total: number; average: number | null; pending: number; rank: number | null; drivers: number } | null;
  gas: { receipts: number; total: number; pending: number; rank: number | null; drivers: number } | null;
}

const PAGE = "/admin/hr/commissions";
const usd = (value: number) => `${value < 0 ? "-" : ""}$${formatAmount(Math.abs(value))}`;
const dayLabel = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const ordinal = (n: number) => `#${n}`;
const MARKETS: Record<string, string> = { slc: "Salt Lake City", wilmington: "Wilmington", all: "all" };

function Change({ amount, previous, label }: { amount: number; previous: number; label: string }) {
  const change = comparison(amount, previous, label);
  if (!change) return <span className="text-muted-foreground">Nothing in {label} either</span>;
  const Icon = change.direction === "up" ? ArrowUp : change.direction === "down" ? ArrowDown : null;
  return (
    <span className={change.direction === "up" ? "text-emerald-700 dark:text-emerald-400" : change.direction === "down" ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}>
      {Icon && <Icon className="mr-0.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden />}
      {change.text}
    </span>
  );
}

/** Six months of one commission, the chosen month last and emphasized. Single series, so no legend. */
function TrendBars({ trend, label }: { trend: MonthTotal[]; label: string }) {
  const max = Math.max(...trend.map((m) => m.amount), 0);
  return (
    <figure className="m-0" aria-label={`${label}, last six months`}>
      <div className="flex h-12 items-end gap-[2px]" role="list">
        {trend.map((m, i) => {
          const last = i === trend.length - 1;
          const height = max > 0 && m.amount > 0 ? Math.max(4, Math.round((m.amount / max) * 48)) : 0;
          const text = `${monthName(m.month, "long", true)}: ${usd(m.amount)}`;
          return (
            <div key={m.month} role="listitem" title={text} aria-label={text} className="group relative flex h-full w-5 flex-col justify-end sm:w-6">
              <div className={`w-full rounded-t-[4px] ${last ? "bg-primary" : "bg-primary/35 group-hover:bg-primary/60"}`} style={{ height }} />
              <div className="h-px w-full bg-border" />
            </div>
          );
        })}
      </div>
      <figcaption className="mt-1 flex gap-[2px] text-[10px] leading-none text-muted-foreground" aria-hidden>
        {trend.map((m, i) => <span key={m.month} className={`w-5 text-center sm:w-6 ${i === trend.length - 1 ? "font-semibold text-foreground" : ""}`}>{monthName(m.month, "narrow")}</span>)}
      </figcaption>
    </figure>
  );
}

function Stat({ title, value, children }: { title: string; value: string; children?: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</p>
        <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">{value}</p>
        {children && <div className="mt-1 text-xs">{children}</div>}
      </CardContent>
    </Card>
  );
}

function CommissionRow({ item, summary }: { item: CommissionTypeMonth; summary: CommissionMonthSummary }) {
  const [open, setOpen] = useState(false);
  const details = item.records.length + item.forms.length;
  const id = `commission-${item.type.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
  return (
    <li className="border-b border-border last:border-b-0">
      <div className="grid grid-cols-1 gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 className="text-base font-semibold text-foreground">{item.type}</h3>
            <span className="text-lg font-semibold tabular-nums">{usd(item.amount)}</span>
            {item.pendingForms > 0 && (
              <Badge variant="outline" className="border-amber-300 text-amber-700 dark:border-amber-700 dark:text-amber-400">
                {usd(item.pendingAmount)} waiting for approval
              </Badge>
            )}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
            <Change amount={item.amount} previous={item.previous} label={summary.comparisonLabel} />
            <span className="text-muted-foreground">Usual month: {item.average == null ? "not enough history" : usd(item.average)}</span>
            {item.entries > 0 && (
              <span className="text-muted-foreground">
                {plural(item.entries, "entry", "entries")}{item.unpaid > 0 ? ` · ${usd(item.unpaid)} not paid yet` : " · all paid"}
              </span>
            )}
          </div>
          {details > 0 && (
            <Button variant="ghost" size="sm" className="mt-1 h-8 px-2 text-xs" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
              <ChevronDown className={`mr-1 h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
              {open ? "Hide" : "Show"} {summary.inProgress ? "this month's" : `${monthName(summary.month)}'s`} {details === 1 ? "entry" : "entries"}
            </Button>
          )}
        </div>
        <TrendBars trend={item.trend} label={item.type} />
      </div>
      {open && (
        <div id={id} className="px-4 pb-4">
          <ul className="divide-y divide-border rounded-md border border-border text-sm">
            {item.records.map((r) => (
              <li key={`r${r.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                <span className="w-14 shrink-0 text-muted-foreground">{dayLabel(r.date)}</span>
                <span className="font-medium tabular-nums">{usd(r.amount)}</span>
                <Badge variant="outline" className={r.isPaid ? "border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-400" : ""}>{r.isPaid ? "Paid" : "Not paid yet"}</Badge>
                {r.remarks && <span className="min-w-0 basis-full break-words text-xs text-muted-foreground sm:basis-auto sm:flex-1">{r.remarks}</span>}
              </li>
            ))}
            {item.forms.map((f) => (
              <li key={`f${f.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                <span className="w-14 shrink-0 text-muted-foreground">{dayLabel(f.date)}</span>
                <span className="font-medium tabular-nums">{usd(f.amount)}</span>
                {f.status === "pending"
                  ? <Badge variant="outline" className="border-amber-300 text-amber-700 dark:border-amber-700 dark:text-amber-400">Form waiting for approval</Badge>
                  : <Badge variant="destructive">Form declined</Badge>}
                <span className="min-w-0 basis-full break-words text-xs text-muted-foreground sm:basis-auto sm:flex-1">
                  {[f.car, f.status === "declined" && f.declineReason ? `Reason: ${f.declineReason}` : ""].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

function Driving({ standing, summary }: { standing: DriverStanding; summary: CommissionMonthSummary }) {
  const market = MARKETS[standing.location] ?? standing.location;
  const among = standing.location === "all" ? "all drivers" : `${market} drivers`;
  return (
    <Card>
      <CardContent className="p-4">
        <h2 className="text-base font-semibold">Driver charts</h2>
        <p className="text-xs text-muted-foreground">Where you stand among {among} {summary.inProgress ? "so far this month" : `in ${monthName(summary.month)}`}, from the same charts managers review.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {standing.parking && (
            <div className="rounded-md border border-border p-3">
              <p className="flex items-center gap-1.5 text-sm font-medium"><Plane className="h-4 w-4 text-primary" aria-hidden />Airport parking average</p>
              <p className="mt-1 text-sm">
                {standing.parking.trips === 0 ? "No airport runs counted yet." : <>
                  {plural(standing.parking.trips, "airport run")} · <span className="font-semibold tabular-nums">{usd(standing.parking.average ?? 0)}</span> parking per run
                </>}
              </p>
              {standing.parking.rank != null && (
                <p className="mt-1 text-xs text-muted-foreground">{ordinal(standing.parking.rank)} of {plural(standing.parking.drivers, "driver")} (lowest parking per run ranks first)</p>
              )}
              {standing.parking.pending > 0 && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">{plural(standing.parking.pending, "receipt")} still waiting for approval</p>}
            </div>
          )}
          {standing.gas && (
            <div className="rounded-md border border-border p-3">
              <p className="flex items-center gap-1.5 text-sm font-medium"><Fuel className="h-4 w-4 text-primary" aria-hidden />Gas – Charged to Guest</p>
              <p className="mt-1 text-sm">
                {standing.gas.receipts === 0 ? "No gas receipts yet." : <>{plural(standing.gas.receipts, "receipt")} · <span className="font-semibold tabular-nums">{usd(standing.gas.total)}</span></>}
              </p>
              {standing.gas.rank != null && <p className="mt-1 text-xs text-muted-foreground">{ordinal(standing.gas.rank)} of {plural(standing.gas.drivers, "driver")} with gas receipts (highest total ranks first)</p>}
              {standing.gas.pending > 0 && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">{plural(standing.gas.pending, "receipt")} still waiting for approval</p>}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default function HrCommissionsPage() {
  const search = useSearch();
  const [, setLocation] = useLocation();
  const thisMonth = mtTodayKey().slice(0, 7);
  const month = chosenMonth(search, thisMonth);
  const go = (next: string) => setLocation(next === thisMonth ? PAGE : `${PAGE}?month=${next}`, { replace: true });

  const { data: auth } = useQuery<{ user?: { isAdmin?: boolean; isEmployee?: boolean } }>({
    queryKey: ["/api/auth/me"], queryFn: authMeQueryFn, staleTime: 300_000,
  });
  const formHref = auth?.user?.isEmployee && !auth?.user?.isAdmin ? "/staff/forms?tab=commission" : "/admin/forms?section=commissions-forms";

  const summary = useQuery({
    queryKey: ["/api/me/commissions/month", month],
    queryFn: () => api.get<{ data: CommissionMonthSummary }>("/api/me/commissions/month", { query: { month } }).then((r) => r.data),
  });
  const driving = useQuery({
    queryKey: ["/api/me/commissions/driving", month],
    queryFn: () => api.get<{ data: DriverStanding | null }>("/api/me/commissions/driving", { query: { month } }).then((r) => r.data),
    enabled: !!summary.data?.employee,
  });
  const s = summary.data;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-primary/10 p-2.5"><DollarSign className="h-5 w-5 text-primary" aria-hidden /></div>
            <div>
              <h1 className="text-xl font-semibold leading-tight text-primary sm:text-2xl">Commissions</h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {s?.employee?.name ? `${s.employee.name}: every` : "Every"} commission that applies to you, and how the month is going.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => go(shiftMonth(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
            <span className="min-w-[9.5rem] text-center text-sm font-medium" aria-live="polite">{monthName(month, "long", true)}</span>
            <Button variant="outline" size="icon" aria-label="Next month" disabled={month >= thisMonth} onClick={() => go(shiftMonth(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
            {month !== thisMonth && <Button variant="ghost" size="sm" onClick={() => go(thisMonth)}>This month</Button>}
          </div>
        </div>

        {summary.isLoading ? (
          <div className="flex items-center justify-center py-16" role="status"><Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden /><span className="sr-only">Loading your commissions</span></div>
        ) : summary.isError || !s ? (
          <Card><CardContent className="flex flex-col items-start gap-3 p-6">
            <p className="text-sm">Your commissions could not be loaded.</p>
            <Button variant="outline" size="sm" onClick={() => summary.refetch()}>Try again</Button>
          </CardContent></Card>
        ) : !s.employee ? (
          <Card><CardContent className="p-6 text-sm text-muted-foreground">
            Your account is not linked to an employee record, so there are no commissions to show. If it should be, ask an admin to link your login to your employee profile.
          </CardContent></Card>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat title={s.inProgress ? `So far in ${monthName(s.month)}` : `${monthName(s.month)} total`} value={usd(s.totals.amount)}>
                <Change amount={s.totals.amount} previous={s.totals.previous} label={s.comparisonLabel} />
              </Stat>
              <Stat title="Paid" value={usd(s.totals.paid)}>
                <span className="text-muted-foreground">{s.totals.unpaid > 0 ? `${usd(s.totals.unpaid)} not paid yet` : "Nothing waiting to be paid"}</span>
              </Stat>
              <Stat title="Waiting for approval" value={usd(s.totals.pendingAmount)}>
                <span className="text-muted-foreground">{s.totals.pendingForms ? `${plural(s.totals.pendingForms, "commission form")} not counted yet` : "No forms waiting"}</span>
              </Stat>
              <Stat title="Your usual month" value={s.totals.average == null ? "—" : usd(s.totals.average)}>
                <span className="text-muted-foreground">{s.totals.average == null ? "Not enough history yet" : "Average of the six months before"}</span>
              </Stat>
            </div>

            {driving.data && <Driving standing={driving.data} summary={s} />}

            <Card>
              <CardContent className="p-0">
                <div className="flex flex-col gap-2 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-base font-semibold">Your commissions</h2>
                    <p className="text-xs text-muted-foreground">
                      {s.inProgress ? `Through ${monthName(s.month, "short")} ${s.throughDay}, compared with ${s.comparisonLabel}.` : `Compared with ${s.comparisonLabel}.`} Each bar is one month; the last is {monthName(s.month)}.
                    </p>
                  </div>
                  <Button asChild variant="outline" size="sm" className="self-start sm:self-auto"><Link href={formHref}>Send a commission form</Link></Button>
                </div>
                {s.types.length === 0 ? (
                  <p className="px-4 py-8 text-sm text-muted-foreground">
                    No commissions in the last twelve months. Commissions you earn, and commission forms you send, will show here.
                  </p>
                ) : (
                  <ul aria-label="Your commissions">{s.types.map((item) => <CommissionRow key={item.type} item={item} summary={s} />)}</ul>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AdminLayout>
  );
}
