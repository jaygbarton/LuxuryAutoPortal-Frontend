import { useMemo, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { rentalApi } from "@/lib/directRental";
import { ROOT } from "./shared";
import { importBatches, mergeResults, parsePriceList, type ImportResult, type SkippedLine } from "./priceImport";

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const dayLabel = (day: string | null) => (day ? new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "");
const EXAMPLE = "RVW1809, 2026-12-10, 120\nRVW1809, 2026-12-11, 150\n42, 12/12/2026, $165.50";

/**
 * Paste Turo's daily prices as "car, date, price" lines and save them, for when
 * the agent cannot read Turo. Shows what was saved and every line that was not.
 */
export function PriceImportDialog({ maxAgeDays, onClose, onSaved }: { maxAgeDays: number; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ result: ImportResult; skipped: SkippedLine[] } | null>(null);
  const parsed = useMemo(() => parsePriceList(text), [text]);
  const carCount = new Set(parsed.cars.map(c => (c.carId != null ? `id:${c.carId}` : `plate:${c.plate}`))).size;
  const ready = parsed.cars.length > 0;

  async function send() {
    setBusy(true); setError(null);
    const results: ImportResult[] = [];
    try {
      for (const cars of importBatches(parsed.cars)) results.push(await rentalApi<ImportResult>(`${ROOT}/turo-sync/prices/import`, "POST", { cars }));
      setDone({ result: mergeResults(results), skipped: parsed.skipped });
    } catch (e) {
      // Whatever was sent before the failure is saved; say so rather than lose it.
      const saved = mergeResults(results).saved;
      setError(`${e instanceof Error ? e.message : "The import could not be sent."}${saved ? ` ${plural(saved, "price")} had already been saved before this happened.` : " Nothing was saved."}`);
    } finally { setBusy(false); if (results.length) onSaved(); }
  }

  const notSaved = done ? done.result.rejectedTotal + done.skipped.length : 0;
  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto" data-price-import>
        <DialogHeader><DialogTitle>Import prices from Turo</DialogTitle>
          <DialogDescription>Paste one line for each car and day: the car's plate or its id here, the date, and Turo's price for that day. Days up to 365 days ahead are taken. Imported prices are used for {maxAgeDays} days, then need importing again.</DialogDescription></DialogHeader>

        {!done ? (
          <div className="space-y-3">
            <Textarea aria-label="Prices to import" value={text} onChange={e => setText(e.target.value)} placeholder={EXAMPLE} spellCheck={false} disabled={busy} className="min-h-48 font-mono text-sm" />
            <p className="text-xs text-muted-foreground">Dates as 2026-12-10 or 12/10/2026. A copy from a spreadsheet works too. A heading line is skipped.</p>
            {text.trim() && <p className="text-sm" data-import-count>{ready ? `${plural(parsed.lines - parsed.skipped.length, "price")} for ${plural(carCount, "car")} to import.` : "No line here has a car, a date and a price yet."}
              {parsed.skipped.length > 0 && <span className="text-amber-600"> {plural(parsed.skipped.length, "line")} cannot be read and will be left out.</span>}</p>}
            {error && <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" className="min-h-10" disabled={busy} onClick={onClose}>Cancel</Button>
              <Button className="min-h-10" disabled={!ready || busy} onClick={() => void send()}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}Import</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4" data-import-result>
            <p className="rounded-md border border-emerald-500/50 bg-emerald-500/10 p-3 text-sm font-medium" role="status">
              {done.result.saved ? `Saved ${plural(done.result.saved, "price")} for ${plural(done.result.cars.filter(c => c.saved > 0).length, "car")}.` : "Nothing was saved."}
              {notSaved > 0 && ` ${plural(notSaved, "line")} ${notSaved === 1 ? "was" : "were"} not saved.`}</p>
            {done.result.cars.some(c => c.saved > 0) && (
              <div><h4 className="text-sm font-medium">Saved</h4>
                <ul className="mt-1 divide-y rounded-md border text-sm" data-import-saved>
                  {done.result.cars.filter(c => c.saved > 0).map(car => (
                    <li key={car.carId} className="flex flex-wrap justify-between gap-x-4 gap-y-1 p-2">
                      <span className="min-w-0 break-words">{[car.year, car.name].filter(Boolean).join(" ")}{car.plate ? ` (${car.plate})` : ""}</span>
                      <span className="text-muted-foreground">{plural(car.saved, "day")}, {car.from === car.through ? dayLabel(car.from) : `${dayLabel(car.from)} to ${dayLabel(car.through)}`}</span>
                    </li>))}
                </ul></div>)}
            {notSaved > 0 && (
              <div><h4 className="text-sm font-medium">Not saved</h4>
                <ul className="mt-1 max-h-64 divide-y overflow-y-auto rounded-md border text-sm" data-import-rejected>
                  {done.skipped.map(s => <li key={`s${s.line}`} className="break-words p-2">Line {s.line} ({s.text}): {s.reason}</li>)}
                  {done.result.rejected.map((r, i) => <li key={`r${i}`} className="break-words p-2">{r.car}{r.date ? `, ${r.date}` : ""}: {r.reason}</li>)}
                </ul>
                {done.result.rejectedTotal > done.result.rejected.length && <p className="mt-1 text-xs text-muted-foreground">Showing the first {done.result.rejected.length.toLocaleString()} of {done.result.rejectedTotal.toLocaleString()}.</p>}
              </div>)}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" className="min-h-10" onClick={() => { setDone(null); setText(""); }}>Import more</Button>
              <Button className="min-h-10" onClick={onClose}>Done</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
