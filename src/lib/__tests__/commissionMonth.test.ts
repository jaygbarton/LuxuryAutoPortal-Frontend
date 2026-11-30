import { describe, expect, it } from "vitest";
import { chosenMonth, comparison, monthName, shiftMonth } from "@/lib/commissionMonth";

describe("HR → Commissions month", () => {
  it("opens on this month unless a real earlier month is asked for", () => {
    expect(chosenMonth("", "2026-11")).toBe("2026-11");
    expect(chosenMonth("?month=2026-09", "2026-11")).toBe("2026-09");
    expect(chosenMonth("?month=2026-12", "2026-11")).toBe("2026-11");
    expect(chosenMonth("?month=2026-13", "2026-11")).toBe("2026-11");
    expect(chosenMonth("?month=last", "2026-11")).toBe("2026-11");
  });
  it("steps across years and names months", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2025-12", 1)).toBe("2026-01");
    expect(monthName("2026-11", "long", true)).toBe("November 2026");
    expect(monthName("2026-11", "narrow")).toBe("N");
  });
  it("says how the month compares, and nothing when both are empty", () => {
    expect(comparison(55.5, 40, "October 1–20")).toEqual({ text: "+$15.50 vs October 1–20", direction: "up" });
    expect(comparison(10, 1250, "October")).toEqual({ text: "-$1,240.00 vs October", direction: "down" });
    expect(comparison(40, 40, "October")).toEqual({ text: "Same as October", direction: "same" });
    expect(comparison(0, 0, "October")).toBeNull();
  });
});
