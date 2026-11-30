/**
 * EBITDA for the All Cars view of Income & Expenses — fleet-wide. The Car
 * Owner Split (payouts to car owners) is an expense for company EBITDA
 * (Cathy, 2026-12-01).
 *
 *   Total Income   = Trip Income (Rental Income) + Income Gas Reimbursed +
 *                    Income EV On-Trip Charging Reimbursed + Income EV
 *                    Post-Trip Charging Reimbursed (Cathy, 2026-11-26).
 *                    Their costs (e.g. Gas – Charged to Guest) are already in
 *                    expenses. Guest Cancellation is inside Rental Income
 *                    (carved out like Miles), so it is not added again.
 *                    Income Other Credit is a payment to the car owner, not
 *                    GLA income: it is left out, and the Credit to Car Owner
 *                    bill that funds it stays in Car Management expenses.
 *   Total Expenses = Car Management + Car Owner car expenses + Office Support
 *                    + Car Owner Split − Car Payment. A car payment is loan principal (not an
 *                    expense) plus loan interest, which EBITDA excludes; the
 *                    interest belongs on the Interest row.
 *   EBITDA         = Total Income − Total Expenses
 *   Net Income     = EBITDA − (Interest + Taxes + Depreciation + Amortization)
 *   EBITDA Margin  = EBITDA / Total Income
 */
export const EBITDA_ADDITIONAL_INCOME_FIELDS = [
  "gasReimbursementIncome",
  "onTripChargingIncome",
  "postTripChargingIncome",
] as const;

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function ebitdaIncome(incomeRow: Record<string, unknown> | undefined): number {
  return (
    num(incomeRow?.rentalIncome) +
    EBITDA_ADDITIONAL_INCOME_FIELDS.reduce((sum, f) => sum + num(incomeRow?.[f]), 0)
  );
}

export function ebitdaExpenses(
  incomeRow: Record<string, unknown> | undefined,
  cogsRow: Record<string, unknown> | undefined,
  officeSupportTotal: number,
  carOwnerSplit: number = 0,
): number {
  return (
    num(incomeRow?.carManagementTotalExpenses) +
    num(incomeRow?.carOwnerTotalExpenses) +
    num(officeSupportTotal) +
    num(carOwnerSplit) -
    num(cogsRow?.carPayment)
  );
}

/**
 * EBITDA per car = that month's EBITDA / Cars Available that month (History).
 * A month with no cars available shows 0 instead of dividing by zero.
 */
export function ebitdaPerCar(ebitda: number, carsAvailable: unknown): number {
  const cars = num(carsAvailable);
  return cars > 0 ? num(ebitda) / cars : 0;
}
