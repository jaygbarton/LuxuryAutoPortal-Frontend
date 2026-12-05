import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { fromDay, money, rentalApi } from "@/lib/directRental";
import { Failed, Loading, PageHead } from "./model";
import { ROOT, SELECT, when } from "./shared";

interface Sums { trips: number; rentalCents: number; extrasCents: number; deliveryCents: number; feesCents: number; insuranceCents: number; depositsHeldCents: number; depositsReturnedCents: number; refundsCents: number; collectedCents: number }
interface Earnings { year: number; months: ({ month: string } & Sums)[]; cars: ({ carId: number; name: string } & Sums)[]; totals: Sums; testBookingsLeftOut: number }
const COLUMNS: { key: keyof Sums; label: string; hint: string }[] = [
  { key: "rentalCents", label: "Rental income", hint: "Daily rental after the length discount" },
  { key: "extrasCents", label: "Extras", hint: "Add-ons the renter chose" },
  { key: "deliveryCents", label: "Delivery", hint: "Delivery fees" },
  { key: "feesCents", label: "Fees collected", hint: "The six agreement fees, collected from the renter" },
  { key: "depositsHeldCents", label: "Deposits held", hint: "Security deposits taken with the booking" },
  { key: "depositsReturnedCents", label: "Deposits returned", hint: "Deposits refunded to the renter" },
  { key: "refundsCents", label: "Other refunds", hint: "Refunds beyond the deposit, such as a shortened trip" },
];
const monthName = (month: string) => fromDay(`${month}-01`).toLocaleDateString("en-US", { month: "long" });

function EarningsTable({ caption, first, rows, totals, insurance }: { caption: string; first: string; rows: ({ key: string; name: string } & Sums)[]; totals: Sums; insurance: boolean }) {
  const columns = insurance ? [...COLUMNS.slice(0, 4), { key: "insuranceCents" as const, label: "Insurance sold", hint: "Bonzah cover bought in checkout, passed on to Bonzah" }, ...COLUMNS.slice(4)] : COLUMNS;
  const cell = (cents: number) => (cents ? money(cents) : <span className="text-muted-foreground">—</span>);
  return (
    <div className="overflow-x-auto rounded-lg border bg-card" tabIndex={0} role="region" aria-label={`${caption}. Scrolls sideways on a small screen.`}>
      <table className="w-full min-w-[46rem] text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead><tr className="border-b text-left text-xs text-muted-foreground">
          <th scope="col" className="sticky left-0 bg-card px-3 py-2 font-medium">{first}</th><th scope="col" className="px-3 py-2 text-right font-medium">Trips</th>
          {columns.map(c => <th scope="col" key={c.key} className="px-3 py-2 text-right font-medium" title={c.hint}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.key} className={`border-b last:border-b-0 ${row.trips ? "" : "text-muted-foreground"}`}>
              <th scope="row" className="sticky left-0 bg-card px-3 py-2 text-left font-normal">{row.name}</th><td className="px-3 py-2 text-right tabular-nums">{row.trips || "—"}</td>
              {columns.map(c => <td key={c.key} className="px-3 py-2 text-right tabular-nums">{cell(row[c.key])}</td>)}
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="border-t font-semibold" data-earnings-total><th scope="row" className="sticky left-0 bg-card px-3 py-2 text-left">Total</th><td className="px-3 py-2 text-right tabular-nums">{totals.trips}</td>
          {columns.map(c => <td key={c.key} className="px-3 py-2 text-right tabular-nums">{money(totals[c.key])}</td>)}</tr></tfoot>
      </table>
    </div>
  );
}

/** Business > Earnings: what direct bookings brought in, by the month of pick-up and by car. */
export function EarningsView() {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const data = useQuery({ queryKey: [ROOT, "earnings", year], staleTime: 30_000, queryFn: () => rentalApi<Earnings>(`${ROOT}/host/earnings?year=${year}`) });
  const e = data.data;
  return (
    <div className="space-y-5" data-earnings>
      <PageHead title="Earnings" actions={<select aria-label="Year" className={SELECT} value={year} onChange={ev => setYear(Number(ev.target.value))}>{[thisYear + 1, thisYear, thisYear - 1, thisYear - 2].map(y => <option key={y} value={y}>{y}</option>)}</select>}>
        Direct bookings that went ahead (confirmed, picked up or returned), by the month of pick-up. Requests not yet paid, cancellations and test bookings are left out.</PageHead>
      {data.isLoading ? <Loading what="earnings" /> : data.isError || !e ? <Failed error={data.error} retry={() => void data.refetch()} /> : (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-earnings-summary>
            {[["Rental income", e.totals.rentalCents], ["Extras and delivery", e.totals.extrasCents + e.totals.deliveryCents], ["Fees collected", e.totals.feesCents], ["Deposits still held", e.totals.depositsHeldCents - e.totals.depositsReturnedCents]].map(([label, cents]) => (
              <div key={label as string} className="rounded-lg border bg-card p-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-lg font-semibold tabular-nums">{money(cents as number)}</dd></div>
            ))}
          </dl>
          <p className="text-sm text-muted-foreground" data-earnings-note>{e.totals.trips} {e.totals.trips === 1 ? "trip" : "trips"} in {e.year}.{e.testBookingsLeftOut > 0 ? ` ${e.testBookingsLeftOut} test ${e.testBookingsLeftOut === 1 ? "booking is" : "bookings are"} left out.` : ""} A deposit is the renter's money, held until the car is back; it is not income.</p>
          <section><h4 className="mb-2 text-base font-semibold">By month</h4>
            <EarningsTable caption={`Earnings by month, ${e.year}`} first="Month" totals={e.totals} insurance={e.totals.insuranceCents > 0} rows={e.months.map(m => ({ ...m, key: m.month, name: monthName(m.month) }))} /></section>
          <section><h4 className="mb-2 text-base font-semibold">By car</h4>
            {e.cars.length === 0 ? <p className="rounded-lg border bg-card p-6 text-center text-sm text-muted-foreground">No trips in {e.year}.</p>
              : <EarningsTable caption={`Earnings by car, ${e.year}`} first="Car" totals={e.totals} insurance={e.totals.insuranceCents > 0} rows={e.cars.map(c => ({ ...c, key: String(c.carId) }))} />}</section>
        </>
      )}
    </div>
  );
}

interface Entry { id: number | null; bookingId: number; reference: string; renter: string; car: string; kind: "payment" | "refund"; method: "card" | "outside"; amountCents: number; note: string; by: string | null; at: string | null }
/** Business > Transaction history: every payment taken and every refund given, newest first. */
export function TransactionsView({ tests, setTests, onOpen }: { tests: boolean; setTests: (on: boolean) => void; onOpen: (id: number) => void }) {
  const data = useQuery({ queryKey: [ROOT, "transactions", tests], staleTime: 20_000, queryFn: () => rentalApi<{ transactions: Entry[] }>(`${ROOT}/host/transactions${tests ? "?tests=include" : ""}`) });
  const [kind, setKind] = useState("");
  const rows = (data.data?.transactions ?? []).filter(t => !kind || t.kind === kind);
  const sum = (which: Entry["kind"]) => rows.filter(t => t.kind === which).reduce((total, t) => total + t.amountCents, 0);
  return (
    <div className="space-y-4" data-transactions>
      <PageHead title="Transaction history">Payments taken from renters and refunds given back, newest first.</PageHead>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <select aria-label="Which transactions" className={SELECT} value={kind} onChange={e => setKind(e.target.value)}><option value="">Payments and refunds</option><option value="payment">Payments</option><option value="refund">Refunds</option></select>
        <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={tests} onChange={e => setTests(e.target.checked)} />Show test bookings</label>
        {rows.length > 0 && <span className="text-sm text-muted-foreground" data-transactions-sum>Shown: {money(sum("payment"))} in, {money(sum("refund"))} back.</span>}
      </div>
      {data.isLoading ? <Loading what="transactions" /> : data.isError ? <Failed error={data.error} retry={() => void data.refetch()} />
        : rows.length === 0 ? <p className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">No payments or refunds yet.</p> : (
          <ul className="space-y-2" data-transaction-list>
            {rows.map((t, i) => (
              <li key={t.id ?? `old-${t.bookingId}-${t.kind}-${i}`}>
                <button type="button" onClick={() => onOpen(t.bookingId)} className="grid w-full gap-x-5 gap-y-1 rounded-lg border bg-card p-3 text-left text-sm hover:border-primary sm:grid-cols-[9rem_1.4fr_1.6fr_auto] sm:items-center">
                  <span className="text-xs text-muted-foreground">{t.at ? when(t.at) : "Date not recorded"}</span>
                  <span className="min-w-0"><span className="block truncate font-medium">{t.renter || "Renter"} <span className="font-normal text-muted-foreground">· {t.reference}</span></span><span className="block truncate text-xs text-muted-foreground">{t.car}</span></span>
                  <span className="min-w-0"><span className="block truncate">{t.note}</span><span className="block truncate text-xs text-muted-foreground">{t.method === "card" ? "Card, through Stripe" : "Outside the website"}{t.by ? ` · by ${t.by}` : ""}</span></span>
                  <span className="flex items-center gap-2 sm:justify-end"><Badge variant="outline" className={t.kind === "refund" ? "border-amber-500 text-amber-600" : "border-emerald-500 text-emerald-600"}>{t.kind === "refund" ? "Refund" : "Payment"}</Badge>
                    <span className="font-semibold tabular-nums">{t.kind === "refund" ? "−" : ""}{money(t.amountCents)}</span></span>
                </button>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
