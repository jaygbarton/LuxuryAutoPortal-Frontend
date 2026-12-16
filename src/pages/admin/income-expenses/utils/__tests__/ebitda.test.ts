import { describe, it, expect } from "vitest";
import { carEbitda, carEbitdaIncome, carEbitdaExpenses, ebitdaIncome, ebitdaExpenses, ebitdaPerCar, ebitdaPerCarForYear, ebitdaCarInsuranceIncome, ebitdaGpsIncome, ebitdaInvoiceMarkupIncome, ebitdaSplitPayments, averageCarsAvailable, parkingAirportNoReceipts } from "../ebitda";

describe("All Cars EBITDA", () => {
  it("Total Income = Trip Income + Gas Reimbursed + EV On-/Post-Trip Charging Reimbursed", () => {
    expect(ebitdaIncome({
      rentalIncome: 10000, otherCreditIncome: 25, gasReimbursementIncome: 150,
      onTripChargingIncome: 40, postTripChargingIncome: 60, otherIncome: 999,
      guestCancellationIncome: 200,
    })).toBe(10250); // Other Income and Guest Cancellation are inside Rental Income; Other Credit is the owner's
  });

  it("Total Income adds the GLA Parking Fee & Labor Cleaning", () => {
    // Jan 2026: 199,250.28 + 5,925.00 = 205,175.28.
    expect(ebitdaIncome(
      { rentalIncome: 197882.37, gasReimbursementIncome: 1042.59, onTripChargingIncome: 280.32, postTripChargingIncome: 45 },
      5925,
    )).toBeCloseTo(205175.28, 2);
  });

  it("Total Income adds Labor - Delivery charged to car owners", () => {
    // Apr 2026: $575 of owner deliveries/pickups for personal use.
    expect(ebitdaIncome({ rentalIncome: 1000 }, 0, 0, 0, 0, 575)).toBe(1575);
  });

  it("Total Expenses leaves Car Payment out", () => {
    // mgmt 1500 + owner 3500 + office 800 = 5800, minus car payment 1200 = 4600.
    expect(ebitdaExpenses(
      { carManagementTotalExpenses: 1500, carOwnerTotalExpenses: 3500 },
      { carPayment: 1200, carInsurance: 300 },
      800,
    )).toBe(4600);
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

describe("Car Insurance income", () => {
  it("is the $140 charged minus the QuickBooks bill", () => {
    expect(ebitdaCarInsuranceIncome(3640, 2518.64)).toBeCloseTo(1121.36, 2);
  });

  it("stays 0 until the paid amount is entered", () => {
    expect(ebitdaCarInsuranceIncome(3640, 0)).toBe(0);
    expect(ebitdaCarInsuranceIncome(3640, undefined)).toBe(0);
  });

  it("is part of Total Income", () => {
    // Jan 2026: 199,250.28 + 5,925.00 GLA fee + 1,121.36 insurance = 206,296.64.
    expect(ebitdaIncome(
      { rentalIncome: 197882.37, gasReimbursementIncome: 1042.59, onTripChargingIncome: 280.32, postTripChargingIncome: 45 },
      5925,
      ebitdaCarInsuranceIncome(3640, 2518.64),
    )).toBeCloseTo(206296.64, 2);
  });
});

describe("GPS System income (Golden Master Sheet, Cathy 2026-12-03)", () => {
  it("is charged minus paid to Bouncie minus Bouncie trackers bought on Amazon", () => {
    // Jul 2026: 2,263.80 - 63.39 - 1,551.72 = 648.69.
    expect(ebitdaGpsIncome(2263.8, 63.39, 1551.72)).toBeCloseTo(648.69, 2);
  });

  it("can be negative when GLA paid more than it charged", () => {
    // Jan 2026: 205.85 - 1,155.10 - 0 = -949.25.
    expect(ebitdaGpsIncome(205.85, 1155.1, 0)).toBeCloseTo(-949.25, 2);
  });

  it("is added to Total Income", () => {
    // Jan 2026 on the sheet: 206,296.64 - 949.25 = 205,347.39.
    expect(ebitdaIncome(
      { rentalIncome: 197882.37, gasReimbursementIncome: 1042.59, onTripChargingIncome: 280.32, postTripChargingIncome: 45 },
      5925,
      ebitdaCarInsuranceIncome(3640, 2518.64),
      ebitdaGpsIncome(205.85, 1155.1, 0),
    )).toBeCloseTo(205347.39, 2);
  });
});

describe("Cars Available year column (Cathy 2026-12-03)", () => {
  it("averages the months with cars instead of adding them", () => {
    // Jan–Oct 2026 from the Golden Master Sheet: sum 776, average 77.6.
    const months = [86, 88, 86, 79, 74, 72, 74, 72, 72, 73, 0, 0];
    expect(averageCarsAvailable(months)).toBe(77.6);
  });
  it("ignores blank months and handles no data", () => {
    expect(averageCarsAvailable([10, null, "", 20])).toBe(15);
    expect(averageCarsAvailable([0, 0, 0])).toBe(0);
  });
});

describe("Parking Airport - No receipts uploaded (Cathy 2026-12-03)", () => {
  it("is QuickBooks parking minus parking on the cars", () => {
    expect(parkingAirportNoReceipts(2941.7, 2449.01)).toBe(492.69);
    expect(parkingAirportNoReceipts(1820, 340.01)).toBe(1479.99);
  });
  it("can be negative so EBITDA follows QuickBooks", () => {
    expect(parkingAirportNoReceipts(608, 667.26)).toBe(-59.26);
  });
  it("is empty until the month's rental income is entered (Nov 2026)", () => {
    expect(parkingAirportNoReceipts(608, 667.26, 0)).toBe(0);
    expect(parkingAirportNoReceipts(1781.3, 781, 91426)).toBe(1000.3);
  });
  it("is 0 for a month with no QuickBooks total yet", () => {
    expect(parkingAirportNoReceipts(0, 25)).toBe(0);
    expect(parkingAirportNoReceipts(undefined, 25)).toBe(0);
  });
});

describe("ebitdaInvoiceMarkupIncome (Cathy, 2026-12-08)", () => {
  it("is Retail charged to car owners minus Wholesale, as on the Commisions: Invoice tab", () => {
    expect(ebitdaInvoiceMarkupIncome(3701.58, 2578.28)).toBeCloseTo(1123.3, 2);
    expect(ebitdaInvoiceMarkupIncome(0, 0)).toBe(0);
  });
  it("is added to Total Income", () => {
    expect(ebitdaIncome({ rentalIncome: 1000 }, 0, 0, 0, ebitdaInvoiceMarkupIncome(3701.58, 2578.28))).toBeCloseTo(2123.3, 2);
  });
});

describe("ebitdaSplitPayments (Cathy, 2026-12-08)", () => {
  it("is the Car Owner Split plus the Co-Host Split", () => {
    expect(ebitdaSplitPayments({ ownerIncome: 41965.24, coHostIncome: 795.79 })).toBeCloseTo(42761.03, 2);
    expect(ebitdaSplitPayments(undefined)).toBe(0);
  });
});

describe("ebitdaPerCarForYear (Cathy, 2026-12-08)", () => {
  // Golden Master Sheet EBITDASoftware tab, Jan–Oct 2026.
  const ebitda = [43448.7, 17069.32, 9368.67, -15760.16, -3959.84, -3932.44, 10543.05, -537.11, 1916.91, -8311.25, 0, 0];
  const cars = [86, 88, 86, 79, 74, 72, 74, 72, 72, 73, 0, 0];

  it("divides the year's EBITDA by the average cars available", () => {
    expect(ebitdaPerCarForYear(ebitda, cars)).toBeCloseTo(642.34, 2);
  });

  it("is not the sum of the monthly per-car figures", () => {
    const summed = ebitda.reduce((s, e, i) => s + ebitdaPerCar(e, cars[i]), 0);
    expect(summed).toBeCloseTo(548.29, 1);
    expect(ebitdaPerCarForYear(ebitda, cars)).not.toBeCloseTo(summed, 0);
  });

  it("shows 0 when no month has cars", () => {
    expect(ebitdaPerCarForYear([100, 200], [0, ""])).toBe(0);
  });
});

describe("EBITDA for one vehicle", () => {
  const inputs = {
    tripIncome: 3000, reimbursedIncome: 120, glaParkingFeeLabor: 125, laborDelivery: 50,
    carManagementExpenses: 200, carOwnerExpenses: 400, carOwnerSplit: 1800, coHostSplit: 90, carPayment: 0,
  };

  it("Income = Trip + Reimbursed + GLA Parking Fee & Labor Cleaning + Labor - Delivery", () => {
    expect(carEbitdaIncome(inputs)).toBe(3295);
  });

  it("Expenses = Car Management + Car Owner + Owner Split + Co-Host Split", () => {
    expect(carEbitdaExpenses(inputs)).toBe(2490);
    expect(carEbitda(inputs)).toBe(805);
  });

  it("takes a car payment back out of the expenses", () => {
    expect(carEbitdaExpenses({ ...inputs, carOwnerExpenses: 1400, carPayment: 1000 })).toBe(2490);
  });

  it("missing values count as 0", () => {
    expect(carEbitda({})).toBe(0);
  });
});

describe("EBITDA Income Turo Claims (Cathy, 2026-12-16)", () => {
  it("adds the Turo claims paid to GLA to Total Income", () => {
    expect(ebitdaIncome({ rentalIncome: 197882.37 }, 0, 0, 0, 0, 0, 7130.37)).toBeCloseTo(205012.74, 2);
  });
});

describe("EBITDA Income Lot Sublease (Cathy, 2026-12-16)", () => {
  it("adds the lot sublease income to Total Income", () => {
    expect(ebitdaIncome({ rentalIncome: 197882.37 }, 0, 0, 0, 0, 0, 7730.37, 7250)).toBeCloseTo(212862.74, 2);
  });
});
