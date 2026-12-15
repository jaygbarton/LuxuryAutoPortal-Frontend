// Expenses Oil/Lube - Not Reimbursed is a standard REIMBURSE AND
// NON-REIMBURSE BILLS row (Cathy, 2026-12-16): a dynamic row of the same name
// must not show a second time under it.
import { describe, it, expect } from "vitest";
import { findStandardCategoryMatch } from "../standardCategoryNames";

describe("Expenses Oil/Lube - Not Reimbursed", () => {
  it("is a standard Reimbursed Bills row, with or without the Expenses prefix", () => {
    expect(findStandardCategoryMatch("reimbursedBills", "Expenses Oil/Lube - Not Reimbursed")).not.toBeNull();
    expect(findStandardCategoryMatch("reimbursedBills", "Oil/Lube - Not Reimbursed")).not.toBeNull();
  });
});
