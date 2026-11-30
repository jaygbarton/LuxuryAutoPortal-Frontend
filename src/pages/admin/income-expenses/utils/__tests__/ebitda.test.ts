import { describe, it, expect } from "vitest";
import { ebitdaIncome, ebitdaExpenses, ebitdaPerCar } from "../ebitda";

describe("All Cars EBITDA", () => {
  it("Total Income = Trip Income + Gas Reimbursed + EV On-/Post-Trip Charging Reimbursed", () => {
    expect(ebitdaIncome({
      rentalIncome: 10000, otherCreditIncome: 25, gasReimbursementIncome: 150,
      onTripChargingIncome: 40, postTripChargingIncome: 60, otherIncome: 999,
      guestCancellationIncome: 200,
    })).toBe(10250); // Other Income and Guest Cancellation are inside Rental Income; Other Credit is the owner's
  });

  it("Total Expenses leaves Car Payment out", () => {
    // mgmt 1500 + owner 3500 + office 800 = 5800, minus car payment 1200 = 4600.
    expect(ebitdaExpenses(
      { carManagementTotalExpenses: 1500, carOwnerTotalExpenses: 3500 },
      { carPayment: 1200, carInsurance: 300 },
      800,
    )).toBe(4600);
  });

  it("Total Expenses includes the Car Owner Split (payouts to car owners)", () => {
    // mgmt 1500 + owner 3500 + office 800 + owner split 9000 - car payment 1200.
    expect(ebitdaExpenses(
      { carManagementTotalExpenses: 1500, carOwnerTotalExpenses: 3500 },
      { carPayment: 1200 },
      800,
      9000,
    )).toBe(13600);
  });

  it("missing values count as 0", () => {
    expect(ebitdaIncome(undefined)).toBe(0);
    expect(ebitdaExpenses(undefined, undefined, 0)).toBe(0);
  });
});

describe("EBITDA per car", () => {
  it("divides the month's EBITDA by cars available", () => {
    expect(ebitdaPerCar(42645.98, 86)).toBeCloseTo(495.88, 2);
    expect(ebitdaPerCar(-7280.03, 73)).toBeCloseTo(-99.73, 2);
  });

  it("shows 0 when no cars are available", () => {
    expect(ebitdaPerCar(5000, 0)).toBe(0);
    expect(ebitdaPerCar(5000, undefined)).toBe(0);
  });
});
