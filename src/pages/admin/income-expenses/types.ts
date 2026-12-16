// Type definitions for Income and Expense system

export interface FormulaSetting {
  carManagementSplitPercent: number;
  carOwnerSplitPercent: number;
  coHostSplitPercent?: number;
  monthModes?: { [month: number]: 50 | 70 };
  skiRacksOwner?: { [month: number]: "GLA" | "CAR_OWNER" };
  // Per-month Co-Host vs Management/Owner split selector (GLA-owned cars only).
  splitTypeByMonth?: { [month: number]: "coHost" | "mgmtOwner" };
}

export interface MonthMode {
  month: number;
  mode: 50 | 70; // 50 = 50:50 split, 70 = 30:70 split
}

export interface IncomeExpenseMonth {
  month: number;
  rentalIncome: number;
  deliveryIncome: number;
  electricPrepaidIncome: number;
  smokingFines: number;
  gasPrepaidIncome: number;
  /** Gas Prepaid Income — 100% Owner Share (2026+). Inside Rental Income. */
  gasPrepaidOwnerIncome: number;
  skiRacksIncome: number;
  milesIncome: number;
  childSeatIncome: number;
  coolersIncome: number;
  insuranceWreckIncome: number;
  otherIncome: number;
  guestCancellationIncome: number;
  otherCreditIncome: number;
  gasReimbursementIncome: number;
  onTripChargingIncome: number;
  postTripChargingIncome: number;
  negativeBalanceCarryOver: number;
  carPayment: number;
  carManagementTotalExpenses: number;
  carOwnerTotalExpenses: number;
  carManagementSplit?: number | null;
  carOwnerSplit?: number | null;
  // Co-Hosting Split: editable co-host % per month (GLA % is the remainder).
  coHostSplit?: number | null;
  glaSplit?: number | null;
  // Backend-aggregated totals for the "All Cars" view only. These are
  // computed per-car (respecting each car's own split %, 50:50 vs 30:70
  // mode, and ski-racks owner) and then summed. The per-car view does not
  // populate these and should keep using the local formula helpers.
  mgmtIncome?: number;
  ownerIncome?: number;
  // Backend-computed Car Owner/Management Split dollar amounts for the
  // PER-CAR view (computeCarMonthSplits — the sole remaining implementation
  // of the split formula). Absent if the server-side computation failed for
  // this month (wrapped in a try/catch), so callers must distinguish
  // `undefined` from a genuine 0 rather than defaulting silently.
  /**
   * Set by the backend when this month's split computation threw. The
   * computed* fields below are then absent, and the UI must show an em dash
   * rather than $0.00 — a failure is not a zero.
   */
  splitsUnavailable?: boolean;
  computedCarOwnerSplit?: number;
  computedCarManagementSplit?: number;
  computedCarManagementTotalExpenses?: number;
  computedCarOwnerTotalExpenses?: number;
}

export interface DirectDeliveryMonth {
  month: number;
  laborCarCleaning: number;
  laborDelivery: number;
  parkingAirport: number;
  parkingAirportNotReimbursed: number;
  parkingLot: number;
  uberLyftLime: number;
}

export interface CogsMonth {
  month: number;
  autoBodyShopWreck: number;
  alignment: number;
  battery: number;
  brakes: number;
  carPayment: number;
  carInsurance: number;
  carSeats: number;
  cleaningSuppliesTools: number;
  emissions: number;
  gpsSystem: number;
  keyFob: number;
  laborCleaning: number;
  licenseRegistration: number;
  mechanic: number;
  oilLube: number;
  parts: number;
  skiRacks: number;
  tickets: number;
  tiredAirStation: number;
  tires: number;
  towingImpoundFees: number;
  uberLyftLime: number;
  windshield: number;
  wipers: number;
}

export interface ParkingFeeLaborMonth {
  month: number;
  glaParkingFee: number;
  laborCleaning: number;
}

export interface ReimbursedBillsMonth {
  month: number;
  electricReimbursed: number;
  electricNotReimbursed: number;
  gasReimbursed: number;
  gasNotReimbursed: number;
  gasServiceRun: number;
  parkingAirport: number;
  uberLyftLimeNotReimbursed: number;
  uberLyftLimeReimbursed: number;
  // Expenses Towing/Impound Fees - Not Reimbursed (Cathy, 2026-12-02).
  towingImpoundFeesNotReimbursed: number;
  // Expenses Oil/Lube - Not Reimbursed (Cathy, 2026-12-16).
  oilLubeNotReimbursed: number;
  creditToCarOwner: number;
}

export interface OfficeSupportMonth {
  month: number;
  accountingProfessionalFees: number;
  advertizing: number;
  bankCharges: number;
  detailMobile: number;
  charitableContributions: number;
  computerInternet: number;
  deliveryPostageFreight: number;
  detailShopEquipment: number;
  duesSubscription: number;
  generalAdministrative: number;
  healthWellness: number;
  laborSales: number;
  laborSoftware: number;
  laborHumanResources: number;
  laborMarketing: number;
  laborSellingCarsCommission: number;
  laborStaffCleaningDetailing: number;
  laborStaffCommissions: number;
  laborStaffDrivers: number;
  laborStaffInspection: number;
  legalProfessional: number;
  marketing: number;
  mealsEntertainment: number;
  officeExpense: number;
  equipment: number;
  staffAppreciationMeal: number;
  officeRent: number;
  outsideStaffContractors: number;
  parkNJetBooth: number;
  printing: number;
  referral: number;
  repairsMaintenance: number;
  salesTax: number;
  securityCameras: number;
  shippingFreightDelivery: number;
  suppliesMaterials: number;
  taxesLicense: number;
  telephone: number;
  travel: number;
  depreciationExpense: number;
  vehicleDepreciationExpense: number;
  // QuickBooks categories (Cathy, 2026-11-25).
  wagesCleaning: number;
  wagesDrivers: number;
  wagesHumanResources: number;
  wagesOwner: number;
  payrollTaxes: number;
  detailShopChemicals: number;
  ownerDistributions: number;
  storageUnit: number;
  utilities: number;
  furniture: number;
  // EV Charges = QuickBooks Auto:Electric Charge (Cathy, 2026-11-26).
  evCharges: number;
  quickbooksPaymentsFees: number;
  benefits: number;
  lifeInsurance: number;
  badDebt: number;
  vehicleLoanInterestExpense: number;
  // EBITDA: QuickBooks Insurance Car Fleet bill (Cathy, 2026-12-01).
  carInsurancePaid?: number;
  // EBITDA: GPS paid in QuickBooks, Bouncie and Amazon trackers (Cathy, 2026-12-03).
  gpsPaidBouncie?: number;
  gpsPaidAmazon?: number;
  // EBITDA: Income – Invoice Markup, from the Commisions: Invoice tab (Cathy, 2026-12-08).
  invoiceMarkupCharged?: number;
  invoiceMarkupPaid?: number;
  // EBITDA "Income Turo Claims" (Cathy, 2026-12-16).
  turoClaimsIncome?: number;
  lotSubleaseIncome?: number;
  cardBankInterestExpense: number;
  // All-Cars EBITDA manual entry (stored at car_id = 0, same pattern as
  // parking_airport_qb). Not meaningful on per-car rows.
  amortizationExpense: number;
  // EBITDA Taxes. Kept distinct from taxesLicense above (which backs the
  // operational "Taxes and License" row in OPERATING EXPENSES (OFFICE
  // SUPPORT)) so edits to one do not silently change the other.
  ebitdaTaxes: number;
}

export interface HistoryMonth {
  month: number;
  daysRented: number | null;
  carsAvailableForRent: number | null;
  tripsTaken: number | null;
  daysRentedSource?: string;
  tripsTakenSource?: string;
  rentalMetricsWarning?: string | null;
  /** True when a blank month has a conflict for staff to review (e.g. overlapping trips), not just no trips. */
  rentalReviewNeeded?: boolean;
  /** Sum of trips' driven distance (miles) for trips that STARTED in this
   *  month. Sourced from turo_trips.miles_driven with total_distance as
   *  fallback. May be 0 when no Turo data is available. */
  totalMiles?: number;
  /** Average days between date_booked and trip_start across booked trips
   *  that started in this month. Standard booking-lead-time KPI. */
  avgLeadTimeDays?: number;
  /** Sum of all individual lead-time values for this month (for weighted year totals). */
  totalLeadTimeDays?: number;
  /** Number of trips that contributed a lead-time value this month. */
  tripsWithLeadTime?: number;
}

export interface ParkingAirportQBMonth {
  month: number;
  totalParkingAirport: number;
}

export interface DynamicSubcategory {
  id: number;
  name: string;
  displayOrder: number;
  values: Array<{ month: number; value: number }>;
}

export interface IncomeExpenseData {
  formulaSetting: FormulaSetting | null;
  incomeExpenses: IncomeExpenseMonth[];
  directDelivery: DirectDeliveryMonth[];
  cogs: CogsMonth[];
  parkingFeeLabor: ParkingFeeLaborMonth[];
  reimbursedBills: ReimbursedBillsMonth[];
  officeSupport: OfficeSupportMonth[];
  history: HistoryMonth[];
  parkingAirportQB: ParkingAirportQBMonth[];
  dynamicSubcategories?: {
    directDelivery: DynamicSubcategory[];
    cogs: DynamicSubcategory[];
    parkingFeeLabor: DynamicSubcategory[];
    reimbursedBills: DynamicSubcategory[];
  };
  /** All Cars only: INCOME DISTRIBUTION sums per month, each car with its own % (backend). */
  incomeDistribution?: { month: number; mgmt: Record<string, number>; owner: Record<string, number> }[];
}

export interface EditingCell {
  category: string;
  field: string;
  month: number;
  value: number;
}
