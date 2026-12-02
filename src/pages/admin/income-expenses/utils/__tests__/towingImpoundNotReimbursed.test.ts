// Expenses Towing/Impound Fees - Not Reimbursed is a standard REIMBURSE AND
// NON-REIMBURSE BILLS row (Cathy, 2026-12-02): a dynamic row of the same name
// must not show a second time under it.
import { describe, it, expect } from "vitest";
import { findStandardCategoryMatch } from "../standardCategoryNames";

describe("Expenses Towing/Impound Fees - Not Reimbursed", () => {
  it("is a standard Reimbursed Bills row, with or without the Expenses prefix", () => {
    expect(findStandardCategoryMatch("reimbursedBills", "Expenses Towing/Impound Fees - Not Reimbursed")).not.toBeNull();
    expect(findStandardCategoryMatch("reimbursedBills", "Towing/Impound Fees - Not Reimbursed")).not.toBeNull();
  });

  it("is not confused with the COGS Towing / Impound Fees row", () => {
    expect(findStandardCategoryMatch("reimbursedBills", "Towing / Impound Fees")).toBeNull();
  });
});
