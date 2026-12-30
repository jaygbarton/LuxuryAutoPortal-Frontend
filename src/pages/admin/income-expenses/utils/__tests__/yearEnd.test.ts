import { describe, expect, it } from "vitest";
import {
  annualValues,
  hasYearEndRecon,
  monthLabel,
  monthLabelsFor,
  previousMonthOf,
  withYearEndSplitValues,
} from "../yearEnd";

describe("Year End Reconciliation helpers", () => {
  it("adds the Year End pair from 2026 only", () => {
    expect(hasYearEndRecon(2025)).toBe(false);
    expect(hasYearEndRecon("2026")).toBe(true);
    expect(monthLabelsFor(2025)).toHaveLength(12);
    expect(monthLabelsFor(2026).slice(12)).toEqual(["Year End Recon", "Year End Split"]);
    expect(monthLabel(13)).toBe("Year End Reconciliation");
    expect(monthLabel(14)).toBe("Year End Split");
    expect(monthLabel(12)).toBe("Dec");
  });

  it("totals Jan..Nov plus the Year End Split, never December twice", () => {
    // Dec 100, recon 150 → Year End Split 250 (Cathy's Oil/Lube example).
    const row = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 100, 150, 250];
    expect(annualValues(row).reduce((a, b) => a + b, 0)).toBe(11 + 250);
    expect(annualValues([1, 2, 3])).toEqual([1, 2, 3]);
  });

  it("carries the Year End Split over from November", () => {
    expect(previousMonthOf(14)).toBe(11);
    expect(previousMonthOf(12)).toBe(11);
    expect(previousMonthOf(2)).toBe(1);
  });

  it("gives custom rows a Year End Split value of December + reconciliation", () => {
    const values = [{ month: 12, value: 100 }, { month: 13, value: 150 }];
    expect(withYearEndSplitValues(values, 2026)).toContainEqual({ month: 14, value: 250 });
    expect(withYearEndSplitValues(values, 2025)).toBe(values);
  });
});
