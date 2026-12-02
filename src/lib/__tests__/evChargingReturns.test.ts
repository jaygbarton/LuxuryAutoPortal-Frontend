import { describe, expect, it } from "vitest";
import { EXAMPLE_INPUTS, chargingReturns } from "@/lib/evChargingReturns";

describe("example return on charging stations", () => {
  it("works out the starting example", () => {
    const r = chargingReturns(EXAMPLE_INPUTS);
    // 2 chargers × 4 h × 50 kW × 30.42 days
    expect(Math.round(r.kwhPerMonth)).toBe(12167);
    expect(Math.round(r.revenuePerMonth)).toBe(5475);
    expect(Math.round(r.electricityPerMonth)).toBe(1825);
    expect(r.operatingPerMonth).toBe(1000);
    expect(Math.round(r.profitPerMonth)).toBe(2650);
    expect(r.investment).toBe(110000);
    expect(r.paybackYears!).toBeCloseTo(3.46, 2);
    expect(r.fiveYearReturn).toBeCloseTo(0.445, 3);
  });

  it("has no payback when the station loses money", () => {
    const r = chargingReturns({ ...EXAMPLE_INPUTS, hoursPerDay: 0.5 });
    expect(r.profitPerMonth).toBeLessThan(0);
    expect(r.paybackYears).toBeNull();
    expect(r.fiveYearReturn).toBeLessThan(-1);
  });

  it("treats blank or negative entries as zero instead of producing nonsense", () => {
    const r = chargingReturns({ ...EXAMPLE_INPUTS, chargers: Number.NaN, pricePerKwh: -1 });
    expect(r).toMatchObject({ investment: 0, kwhPerMonth: 0, revenuePerMonth: 0, paybackYears: null, fiveYearReturn: 0 });
  });
});
