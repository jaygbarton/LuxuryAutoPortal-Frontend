import { annualValues } from "./yearEnd";
/**
 * EBITDA for the All Cars view of Income & Expenses — fleet-wide, every car
 * as if GLA owned it (owner payouts are not an expense here).
 *
 *   Total Income   = Trip Income (Rental Income) + Income Gas Reimbursed +
 *                    Income EV On-Trip Charging Reimbursed + Income EV
 *                    Post-Trip Charging Reimbursed (Cathy, 2026-11-26).
 *                    Their costs (e.g. Gas – Charged to Guest) are already in
 *                    expenses. Guest Cancellation is inside Rental Income
 *                    (carved out like Miles), so it is not added again.
 *                    + GLA Parking Fee & Labor Cleaning (the $125/car taken
 *                    from car owners; it stays in Car Owner expenses, so the
 *                    two cancel and only the real rent in Office Support
 *                    counts) (Cathy, 2026-12-01)
 *                    + Car Insurance income ($140 charged − QuickBooks
 *                    Insurance Car Fleet paid).
 *                    + Labor – Delivery: what car owners pay GLA when GLA
 *                    delivers or picks up their car for personal use. It
 *                    stays in Car Owner expenses and the driver's pay is in
 *                    Office Support, so without this line the driver cost
 *                    counts twice (Cathy, 2026-12-10).
 *                    Income Other Credit is a payment to the car owner, not
 *                    GLA income: it is left out, and the Credit to Car Owner
 *                    bill that funds it stays in Car Management expenses.
 *   Total Expenses = Car Management + Car Owner car expenses + Office Support
 *                    − Car Payment. A car payment is loan principal (not an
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

/**
 * Car Insurance income = the $140/car charged to car owners (COGS Car
 * Insurance) minus what GLA actually paid (QuickBooks Insurance Car Fleet,
 * entered on the EBITDA section). The $140 stays in Car Owner expenses, so this
 * line leaves only the real bill as the cost (Cathy, 2026-12-01).
 * Until the paid amount is entered for a month, the line stays at 0 so the
 * full $140 isn't counted back as income.
 */
export function ebitdaCarInsuranceIncome(charged: unknown, paid: unknown): number {
  const p = num(paid);
  return p === 0 ? 0 : num(charged) - p;
}

/**
 * GPS System income = GPS System charged to car owners (COGS GPS System) minus
 * what GLA paid for GPS in QuickBooks: Bouncie's own charges plus Bouncie
 * trackers bought on Amazon (Cathy, 2026-12-03). Same formula as the Golden
 * Master Sheet, so a month where GLA paid more than it charged is negative.
 */
export function ebitdaGpsIncome(charged: unknown, paidBouncie: unknown, paidAmazon: unknown): number {
  return num(charged) - num(paidBouncie) - num(paidAmazon);
}

/**
 * Invoice Markup income = the Retail amount charged to car owners on repair
 * and service invoices minus the Wholesale (original) amount the shop charged
 * GLA, from the Golden Master Sheet's Commisions: Invoice tab (Cathy,
 * 2026-12-08). Same as that tab's Mark up Amount, so a month where an owner was
 * charged less than the shop's bill comes out lower.
 */
export function ebitdaInvoiceMarkupIncome(charged: unknown, paid: unknown): number {
  return Math.round((num(charged) - num(paid)) * 100) / 100;
}

export function ebitdaIncome(
  incomeRow: Record<string, unknown> | undefined,
  glaParkingFeeLabor: number = 0,
  carInsuranceIncome: number = 0,
  gpsIncome: number = 0,
  invoiceMarkupIncome: number = 0,
  laborDeliveryIncome: number = 0,
  // Turo claim payments for damage paid to GLA; total loss payments go to
  // the car owner and are left out (Cathy, 2026-12-16).
  turoClaimsIncome: number = 0,
  // Lot space GLA rents to Eric Kwan and Jared Cook (QuickBooks Billable
  // Expense + Consulting + Sub Leasing, cash basis) (Cathy, 2026-12-16).
  lotSubleaseIncome: number = 0,
): number {
  return (
    num(incomeRow?.rentalIncome) +
    EBITDA_ADDITIONAL_INCOME_FIELDS.reduce((sum, f) => sum + num(incomeRow?.[f]), 0) +
    num(glaParkingFeeLabor) +
    num(carInsuranceIncome) +
    num(gpsIncome) +
    num(invoiceMarkupIncome) +
    num(laborDeliveryIncome) +
    num(turoClaimsIncome) +
    num(lotSubleaseIncome)
  );
}

/**
 * What GLA pays out of the rental income it collects: the Car Owner Split
 * (payouts to car owners) and the Co-Host Split (payouts to co-hosts), summed
 * per month on the All Cars row. Total Income starts with the full Turo trip
 * income, owners' share included, so these are EBITDA expenses (Cathy,
 * 2026-12-08), as QuickBooks books them under Car Management.
 */
export function ebitdaSplitPayments(incomeRow: Record<string, unknown> | undefined): number {
  return num(incomeRow?.ownerIncome) + num(incomeRow?.coHostIncome);
}

export function ebitdaExpenses(
  incomeRow: Record<string, unknown> | undefined,
  cogsRow: Record<string, unknown> | undefined,
  officeSupportTotal: number,
): number {
  return (
    num(incomeRow?.carManagementTotalExpenses) +
    num(incomeRow?.carOwnerTotalExpenses) +
    num(officeSupportTotal) -
    num(cogsRow?.carPayment)
  );
}

/**
 * EBITDA for one vehicle, from that car's own numbers in the software only
 * (Cathy, 2026-12-15). Fleet-wide lines (Office Support, the QuickBooks
 * Insurance/GPS paid amounts, Income Wholesale to Retail, Airport Parking –
 * Missing Receipts) are left out.
 *   Income   = Trip Income + Reimbursed Income + GLA Parking Fee & Labor
 *              Cleaning + Labor – Delivery
 *   Expenses = Car Management + Car Owner car expenses + Car Owner Split +
 *              Co-Host Split − Car Payment
 */
export interface CarEbitdaInputs {
  tripIncome?: unknown;
  reimbursedIncome?: unknown;
  glaParkingFeeLabor?: unknown;
  laborDelivery?: unknown;
  carManagementExpenses?: unknown;
  carOwnerExpenses?: unknown;
  carOwnerSplit?: unknown;
  coHostSplit?: unknown;
  carPayment?: unknown;
}

export function carEbitdaIncome(i: CarEbitdaInputs): number {
  return num(i.tripIncome) + num(i.reimbursedIncome) + num(i.glaParkingFeeLabor) + num(i.laborDelivery);
}

export function carEbitdaExpenses(i: CarEbitdaInputs): number {
  return (
    num(i.carManagementExpenses) +
    num(i.carOwnerExpenses) +
    num(i.carOwnerSplit) +
    num(i.coHostSplit) -
    num(i.carPayment)
  );
}

export function carEbitda(i: CarEbitdaInputs): number {
  return carEbitdaIncome(i) - carEbitdaExpenses(i);
}

/**
 * EBITDA per car = that month's EBITDA / Cars Available that month (History).
 * A month with no cars available shows 0 instead of dividing by zero.
 */
export function ebitdaPerCar(ebitda: number, carsAvailable: unknown): number {
  const cars = num(carsAvailable);
  return cars > 0 ? num(ebitda) / cars : 0;
}

/**
 * Year column for EBITDA per car: the year's EBITDA divided by the average
 * Cars Available (averageCarsAvailable), e.g. $49,845.85 / 77.6 = $642.34 for
 * Jan–Oct 2026. Adding up the monthly per-car figures instead ($548.29) mixes
 * months with different fleet sizes (Cathy, 2026-12-08).
 */
export function ebitdaPerCarForYear(monthlyEbitda: unknown[], monthlyCarsAvailable: unknown[]): number {
  const cars = averageCarsAvailable(monthlyCarsAvailable);
  if (cars <= 0) return 0;
  // A Year End row (14 months) counts Jan..Nov and the Year End Split.
  const total = annualValues(monthlyEbitda).reduce<number>((sum, v) => sum + num(v), 0);
  return total / cars;
}

/**
 * Year column for Cars Available: the average of the months that have cars,
 * rounded to one decimal (Golden Master Sheet shows 77.6 for Jan–Oct 2026).
 * Cars Available is a monthly headcount of the same fleet, so adding the
 * months (776) counts the same cars again every month (Cathy, 2026-12-03).
 * Months with no entry (0 or blank) are left out of the average.
 */
export function averageCarsAvailable(values: unknown[]): number {
  // A Year End row (14 months) counts December once, as the Year End Split.
  const months = annualValues(values).map(num).filter((v) => v > 0);
  if (months.length === 0) return 0;
  const avg = months.reduce((a, b) => a + b, 0) / months.length;
  return Math.round(avg * 10) / 10;
}

/**
 * EBITDA expense "Parking Airport - No receipts uploaded" (Cathy, 2026-12-03).
 * QuickBooks Parking Airport (the "Parking Airport Average per Trip – QB"
 * total, AirGarage left out) minus Reimbursed Bills › Expenses Parking Airport
 * on the cars. Direct Delivery › Parking Airport Reimbursed is not GLA parking
 * airport expense and is not subtracted. The missing receipts were lost, so
 * QuickBooks is the record. It can be negative when the cars show more than
 * QuickBooks, so EBITDA follows QuickBooks. A month with no QuickBooks total
 * yet, or no Turo rental income entered yet (month not finalized), shows 0.
 * When a receipt is later uploaded to a car, this line drops by itself.
 */
export function parkingAirportNoReceipts(
  quickBooksTotal: unknown,
  onCars: unknown,
  rentalIncome?: unknown,
): number {
  const qb = num(quickBooksTotal);
  if (qb === 0) return 0;
  if (rentalIncome !== undefined && num(rentalIncome) === 0) return 0;
  return Math.round((qb - num(onCars)) * 100) / 100;
}
