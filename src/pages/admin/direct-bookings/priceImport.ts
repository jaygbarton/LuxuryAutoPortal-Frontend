/**
 * Reading a pasted list of Turo prices: one line per car per day, as
 * "car, date, price". The car is its id or its plate. The server does the real
 * checking (dates, prices, whether the car is in the fleet); this only turns
 * the text into the request and names lines that are not three values.
 */
export const IMPORT_MAX_CARS = 100, IMPORT_MAX_DAYS = 200;

export interface ImportCarBody { carId?: number; plate?: string; prices: { date: string; price: string }[] }
export interface SkippedLine { line: number; text: string; reason: string }
export interface ParsedImport { cars: ImportCarBody[]; skipped: SkippedLine[]; lines: number }
export interface ImportRejected { car: string; carId: number | null; date: string | null; reason: string }
export interface ImportedCar { carId: number; name: string; year: number | null; plate: string | null; saved: number; rejected: number; from: string | null; through: string | null }
export interface ImportResult { saved: number; rejected: ImportRejected[]; rejectedTotal: number; cars: ImportedCar[] }

/** Split one line on tabs (pasted from a spreadsheet), else semicolons, else commas; a value in double quotes may hold the separator. */
function fields(line: string): string[] {
  const separator = line.includes("\t") ? "\t" : line.includes(";") && !line.includes(",") ? ";" : ",";
  const out: string[] = []; let value = "", quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === separator && !quoted) { out.push(value.trim()); value = ""; }
    else value += ch;
  }
  out.push(value.trim());
  return out;
}
/** 2026-12-10 stays; 12/10/2026 and 12/10/26 (month first) become it. Anything else is sent as typed, for the server to turn away by name. */
export function importDate(text: string): string {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(text);
  if (!us) return text;
  return `${us[3].length === 2 ? `20${us[3]}` : us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
}
const plateKey = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, "");
const looksLikeHeading = (cells: string[]) => /^(car|car ?id|plate|id|vehicle|license)/i.test(cells[0] ?? "") && !/\d/.test(cells[2] ?? "");

export function parsePriceList(text: string): ParsedImport {
  const groups = new Map<string, ImportCarBody>(), skipped: SkippedLine[] = [];
  let lines = 0, first = true;
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line) return;
    let cells = fields(line);
    if (first) { first = false; if (looksLikeHeading(cells)) return; }
    lines++;
    // "$1,150.00" typed without quotes splits in two: put it back together.
    if (cells.length === 4 && !line.includes("\t") && /^\$?\d{1,3}$/.test(cells[2]) && /^\d{3}(\.\d+)?$/.test(cells[3])) cells = [cells[0], cells[1], `${cells[2]}${cells[3]}`];
    const [car, date, price] = cells;
    if (cells.length !== 3 || !car || !date || !price) { skipped.push({ line: index + 1, text: line.slice(0, 80), reason: "needs a car, a date and a price" }); return; }
    const isId = /^\d{1,9}$/.test(car), key = isId ? `id:${Number(car)}` : `plate:${plateKey(car)}`;
    if (!groups.has(key)) groups.set(key, isId ? { carId: Number(car), prices: [] } : { plate: car, prices: [] });
    groups.get(key)!.prices.push({ date: importDate(date), price: price.replace(/[$,\s]/g, "") });
  });
  // One request entry carries at most 200 days for a car; a longer list for one car is sent as several entries.
  const cars = [...groups.values()].flatMap(group => {
    const parts: ImportCarBody[] = [];
    for (let i = 0; i < group.prices.length; i += IMPORT_MAX_DAYS) parts.push({ ...group, prices: group.prices.slice(i, i + IMPORT_MAX_DAYS) });
    return parts;
  });
  return { cars, skipped, lines };
}
/** The requests to send: at most 100 cars each. */
export function importBatches(cars: ImportCarBody[]): ImportCarBody[][] {
  const batches: ImportCarBody[][] = [];
  for (let i = 0; i < cars.length; i += IMPORT_MAX_CARS) batches.push(cars.slice(i, i + IMPORT_MAX_CARS));
  return batches;
}
/** Several answers as one: a car sent in two parts is one car in the result. */
export function mergeResults(results: ImportResult[]): ImportResult {
  const cars = new Map<number, ImportedCar>();
  for (const result of results) for (const car of result.cars) {
    const had = cars.get(car.carId);
    cars.set(car.carId, had ? { ...had, saved: had.saved + car.saved, rejected: had.rejected + car.rejected,
      from: [had.from, car.from].filter(Boolean).sort()[0] ?? null, through: [had.through, car.through].filter(Boolean).sort().pop() ?? null } : car);
  }
  return { saved: results.reduce((n, r) => n + r.saved, 0), rejected: results.flatMap(r => r.rejected), rejectedTotal: results.reduce((n, r) => n + r.rejectedTotal, 0), cars: [...cars.values()] };
}
