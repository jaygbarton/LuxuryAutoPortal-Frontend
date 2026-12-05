import { describe, expect, it } from "vitest";
import { importBatches, importDate, mergeResults, parsePriceList } from "../priceImport";

describe("reading a pasted list of Turo prices", () => {
  it("groups lines by car, named by id or by plate, and skips a heading", () => {
    const parsed = parsePriceList("car,date,price\n5,2026-12-10,120\n5, 2026-12-11 , 150.50\nRVW1809,2026-12-12,99\nrvw-1809,2026-12-13,101\n\n  \n");
    expect(parsed).toEqual({ lines: 4, skipped: [], cars: [
      { carId: 5, prices: [{ date: "2026-12-10", price: "120" }, { date: "2026-12-11", price: "150.50" }] },
      { plate: "RVW1809", prices: [{ date: "2026-12-12", price: "99" }, { date: "2026-12-13", price: "101" }] },
    ] });
  });

  it("reads a paste from a spreadsheet: tabs, month-first dates, dollar signs and thousands", () => {
    const parsed = parsePriceList("Plate\tDate\tPrice\nTSL 0006\t12/5/2026\t$89.50\nTSL 0006\t1/15/27\t$1,150.00\n7;2026-12-10;75\n8,2026-12-10,$1,150.00\n9,2026-12-10,\"1,200\"");
    expect(parsed.skipped).toEqual([]);
    expect(parsed.cars).toEqual([
      { plate: "TSL 0006", prices: [{ date: "2026-12-05", price: "89.50" }, { date: "2027-01-15", price: "1150.00" }] },
      { carId: 7, prices: [{ date: "2026-12-10", price: "75" }] },
      { carId: 8, prices: [{ date: "2026-12-10", price: "1150.00" }] },
      { carId: 9, prices: [{ date: "2026-12-10", price: "1200" }] },
    ]);
    expect(importDate("Dec 5")).toBe("Dec 5"); // left as typed: the server names it as not a date
  });

  it("names a line that is not a car, a date and a price, and keeps the rest", () => {
    const parsed = parsePriceList("5,2026-12-10,120\n5,2026-12-11\njust some words\n5,,130\n5,2026-12-12,140,extra,more");
    expect(parsed.cars).toEqual([{ carId: 5, prices: [{ date: "2026-12-10", price: "120" }] }]);
    expect(parsed.skipped.map(s => `${s.line}: ${s.text}`)).toEqual(["2: 5,2026-12-11", "3: just some words", "4: 5,,130", "5: 5,2026-12-12,140,extra,more"]);
    expect(parsed.lines).toBe(5);
  });

  it("keeps each request within 100 cars and 200 days a car, and adds the answers back up", () => {
    const long = Array.from({ length: 450 }, (_, i) => `5,2026-12-10,${100 + i}`).join("\n");
    expect(parsePriceList(long).cars.map(c => c.prices.length)).toEqual([200, 200, 50]);
    const many = parsePriceList(Array.from({ length: 230 }, (_, i) => `${i + 1},2026-12-10,120`).join("\n"));
    expect(importBatches(many.cars).map(b => b.length)).toEqual([100, 100, 30]);
    const car = (saved: number, from: string, through: string) => ({ carId: 5, name: "GMC Yukon XL", year: 2023, plate: "RVW1809", saved, rejected: 1, from, through });
    expect(mergeResults([
      { saved: 200, rejected: [{ car: "5", carId: 5, date: "2026-02-30", reason: "not a date" }], rejectedTotal: 1, cars: [car(200, "2026-12-10", "2027-03-01")] },
      { saved: 50, rejected: [{ car: "77", carId: null, date: null, reason: "not a car in the fleet" }], rejectedTotal: 1, cars: [car(50, "2027-03-02", "2027-04-20")] },
    ])).toEqual({ saved: 250, rejectedTotal: 2, rejected: [{ car: "5", carId: 5, date: "2026-02-30", reason: "not a date" }, { car: "77", carId: null, date: null, reason: "not a car in the fleet" }],
      cars: [{ ...car(250, "2026-12-10", "2027-04-20"), rejected: 2 }] });
  });
});
