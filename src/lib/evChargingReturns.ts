/**
 * Example return on a charging-station investment, for the EV Charging page.
 * Simple and transparent on purpose: every input is shown on the page and can
 * be changed. It leaves out taxes, incentives, financing, the months it takes
 * a new site to build up use, and equipment replacement.
 */
export interface ChargingInputs {
  chargers: number;
  /** Equipment plus installation, per charger, USD. */
  costPerCharger: number;
  /** Average hours a day each charger is delivering energy. */
  hoursPerDay: number;
  /** Average power delivered while charging, kW (below the charger's rating). */
  averageKw: number;
  /** What drivers pay, USD per kWh. */
  pricePerKwh: number;
  /** What the site pays for electricity, USD per kWh. */
  electricityPerKwh: number;
  /** Network software, maintenance, insurance and demand charges, per charger per month, USD. */
  monthlyCostPerCharger: number;
}

export interface ChargingReturns {
  investment: number;
  kwhPerMonth: number;
  revenuePerMonth: number;
  electricityPerMonth: number;
  operatingPerMonth: number;
  profitPerMonth: number;
  profitPerYear: number;
  /** Years to earn back the investment; null when the station does not make a profit. */
  paybackYears: number | null;
  /** Total profit over five years minus the investment, as a share of the investment. */
  fiveYearReturn: number;
}

const DAYS_PER_MONTH = 365 / 12;
const finite = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

export function chargingReturns(input: ChargingInputs): ChargingReturns {
  const chargers = Math.max(0, Math.round(finite(input.chargers)));
  const investment = chargers * finite(input.costPerCharger);
  const kwhPerMonth = chargers * finite(input.hoursPerDay) * finite(input.averageKw) * DAYS_PER_MONTH;
  const revenuePerMonth = kwhPerMonth * finite(input.pricePerKwh);
  const electricityPerMonth = kwhPerMonth * finite(input.electricityPerKwh);
  const operatingPerMonth = chargers * finite(input.monthlyCostPerCharger);
  const profitPerMonth = revenuePerMonth - electricityPerMonth - operatingPerMonth;
  const profitPerYear = profitPerMonth * 12;
  return {
    investment,
    kwhPerMonth,
    revenuePerMonth,
    electricityPerMonth,
    operatingPerMonth,
    profitPerMonth,
    profitPerYear,
    paybackYears: profitPerYear > 0 && investment > 0 ? investment / profitPerYear : null,
    fiveYearReturn: investment > 0 ? (profitPerYear * 5 - investment) / investment : 0,
  };
}

/** Starting example: two DC fast chargers. Use (hours a day) is what changes most between sites. */
export const EXAMPLE_INPUTS: ChargingInputs = {
  chargers: 2,
  costPerCharger: 55_000,
  hoursPerDay: 4,
  averageKw: 50,
  pricePerKwh: 0.45,
  electricityPerKwh: 0.15,
  monthlyCostPerCharger: 500,
};

export const USE_CASES = [
  { id: "slow", label: "Slow site", hoursPerDay: 2 },
  { id: "typical", label: "Typical", hoursPerDay: 4 },
  { id: "busy", label: "Busy site", hoursPerDay: 6 },
] as const;
