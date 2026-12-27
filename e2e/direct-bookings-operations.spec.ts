import { expect, test, type Page } from "@playwright/test";

// Operations > Direct Bookings: the staff side of bookings made on our own website, and keeping Turo in step.
// The network is mocked, so these run without a server and never touch real bookings, email or Turo.
const ROOT = "/api/admin/direct-rentals";
const quote = { days: 3, rentalCents: 30000, discountCents: 0, lines: [{ code: "rental", label: "3 days", amountCents: 30000 }], feeCents: 0, tripTotalCents: 30000,
  depositCents: 100000, dueNowCents: 130000, includedMiles: 600, dayRates: [], additionalMileCents: 48 };
const rows = () => [
  { id: 7, carId: 5, locationName: "GLA lot", reference: "GLA-ABC123", status: "confirmed", car: "2023 GMC Yukon XL", start: "2026-12-10T10:00", end: "2026-12-13T10:00", customer: "Kelsey Reid", email: "kelsey@example.test", phone: "801-555-0100",
    licenseStatus: "needs_review", insuranceStatus: "needs_review", insuranceChoice: "bonzah", insuranceProvider: "bonzah_proof", paymentStatus: "paid", dueNowCents: 130000, paidCents: 130000, signed: true, needsAttention: false, depositCents: 100000, depositRefundedCents: 0 },
  { id: 8, carId: 6, locationName: "GLA lot", reference: "GLA-DONE01", status: "completed", car: "2024 Lexus GX", start: "2026-11-01T10:00", end: "2026-11-04T10:00", customer: "Sam Ortiz", email: "sam@example.test", phone: "801-555-0111",
    licenseStatus: "verified", insuranceStatus: "verified", insuranceChoice: "own", insuranceProvider: null, paymentStatus: "paid", dueNowCents: 130000, paidCents: 130000, signed: true, needsAttention: false, depositCents: 100000, depositRefundedCents: 0 },
  { id: 9, carId: 12, locationName: "Salt Lake City Airport", reference: "GLA-FINE01", status: "confirmed", car: "2022 Tesla Model Y", start: "2026-12-20T10:00", end: "2026-12-22T10:00", customer: "Ana Park", email: "ana@example.test", phone: "801-555-0122",
    licenseStatus: "verified", insuranceStatus: "verified", insuranceChoice: "own", insuranceProvider: null, paymentStatus: "paid", dueNowCents: 90000, paidCents: 90000, signed: true, needsAttention: false, depositCents: 0, depositRefundedCents: 0 },
  { id: 11, carId: 8, locationName: "GLA lot", reference: "GLA-TRIP01", status: "active", car: "2021 Ford Bronco", start: "2026-12-08T09:00", end: "2026-12-11T11:30", customer: "Lee Tran", email: "lee@example.test", phone: "801-555-0133",
    licenseStatus: "verified", insuranceStatus: "verified", insuranceChoice: "own", insuranceProvider: null, paymentStatus: "paid", dueNowCents: 90000, paidCents: 90000, signed: true, needsAttention: false, depositCents: 0, depositRefundedCents: 0 },
  { id: 12, carId: 5, locationName: "GLA lot", reference: "GLA-ASK001", status: "requested", car: "2023 GMC Yukon XL", start: "2026-12-12T10:00", end: "2026-12-14T10:00", customer: "Rae Kim", email: "rae@example.test", phone: "801-555-0144",
    licenseStatus: "needs_review", insuranceStatus: "verified", insuranceChoice: "own", insuranceProvider: null, paymentStatus: "unpaid", dueNowCents: 90000, paidCents: 0, signed: true, needsAttention: false, depositCents: 0, depositRefundedCents: 0 },
  { id: 13, carId: 9, locationName: "GLA lot", reference: "GLA-GONE01", status: "cancelled", car: "2022 Honda Civic", start: "2026-10-01T10:00", end: "2026-10-03T10:00", customer: "Pat Lowe", email: "pat@example.test", phone: "",
    licenseStatus: "verified", insuranceStatus: "verified", insuranceChoice: "own", insuranceProvider: null, paymentStatus: "unpaid", dueNowCents: 50000, paidCents: 0, signed: false, needsAttention: false, depositCents: 0, depositRefundedCents: 0 },
];
// A trial run paid with Stripe's test key: only listed when test bookings are asked for.
const testRow = { id: 10, carId: 5, locationName: "GLA lot", reference: "GLA-C38572", status: "confirmed", car: "2023 GMC Yukon XL", start: "2026-12-15T10:00", end: "2026-12-16T10:00", customer: "Test Renter", email: "test@example.test", phone: "",
  licenseStatus: "verified", insuranceStatus: "verified", insuranceChoice: "own", insuranceProvider: null, paymentStatus: "paid", dueNowCents: 110000, paidCents: 110000, signed: true, needsAttention: false, depositCents: 100000, depositRefundedCents: 0, isTest: true };
const sums = { trips: 2, rentalCents: 86000, extrasCents: 4000, deliveryCents: 12000, feesCents: 17584, insuranceCents: 0, depositsHeldCents: 200000, depositsReturnedCents: 100000, refundsCents: 9854, collectedCents: 219584 };
const noSums = Object.fromEntries(Object.keys(sums).map(k => [k, 0]));
const NO_ADDRESS_FLAG = 'Has no address of its own, so the booking page shows it to renters as "Golden Luxury Auto, 50 South Redwood Road, Salt Lake City, UT" with a $120.00 delivery fee. That is this car\'s free home location: a renter picking the car up there should not pay a delivery fee.';
const HOME_FLAG = 'Charges $120.00 for the same address as this car\'s free home location ("Golden Luxury Auto"). A renter picking the car up there should not pay a delivery fee.';
const detail = (patch: Record<string, unknown> = {}) => ({
  id: 7, reference: "GLA-ABC123", status: "confirmed", version: 4, createdAt: "2026-12-01T18:00:00Z", holdExpiresAt: null,
  car: { id: 5, name: "GMC Yukon XL", year: 2023, plate: "RVW1809" }, start: "2026-12-10T10:00", end: "2026-12-13T10:00", locationName: "GLA lot", quote, customDelivery: { miles: 12.4, limitMiles: 15 },
  customer: { firstName: "Kelsey", lastName: "Reid", email: "kelsey@example.test", phone: "801-555-0100", insuranceCompany: "State Farm", insurancePolicyNumber: "P-123", insuranceEvidence: {},
    ownInsuranceProof: { proofUrl: "https://storage.test/onboarding-docs/card.jpg", fileName: "card.jpg" }, bonzahProof: { proofUrl: "https://storage.test/onboarding-docs/bonzah.png", fileName: "bonzah.png", policyNumber: "BZ-77" } },
  licenseStatus: "needs_review", licenseProvider: null, insuranceChoice: "bonzah", insuranceStatus: "needs_review", insuranceProvider: "bonzah_proof",
  protectionLabel: "Bonzah rental insurance (bought by renter on Golden Luxury Auto's Bonzah page)", protectionCents: 0, protectionPolicyId: null,
  paymentStatus: "paid", paidCents: 130000, paidAt: null, depositRefundedCents: 0, canRefundOnline: false,
  agreement: { sections: [], fields: {}, defaults: {}, edited: [], signed: true, signedRevision: 1, signedAt: "2026-12-01T18:05:00Z", signedName: "Kelsey Reid" },
  staffNotes: "Called the renter.", customerUrl: "https://goldenluxuryauto.com/book/checkout/tok", ...patch });
// A week booked with the weekly discount, and what the server answers when it is cut to five days or stretched to nine.
const WEEKLY_RULE = "Weekly discount (20% off) applies because your trip is 7 days or longer. If the trip is shortened below 7 days, this discount is removed and the trip is re-priced.";
const THREE_DAY_RULE = "3+ day discount (3% off) applies because your trip is 3 days or longer. If the trip is shortened below 3 days, this discount is removed and the trip is re-priced.";
const weekQuote = { days: 7, rentalCents: 70000, discountCents: 14000, lines: [{ code: "rental", label: "7 days", amountCents: 70000 }, { code: "discount", label: "Weekly discount", amountCents: -14000, detail: "20% off" }], feeCents: 17584,
  tripTotalCents: 73584, depositCents: 100000, dueNowCents: 173584, includedMiles: 1400, dayRates: [], additionalMileCents: 40, discount: { label: "Weekly discount", percent: 20, minDays: 7, rule: WEEKLY_RULE }, discountHint: null };
const fiveQuote = { ...weekQuote, days: 5, rentalCents: 50000, discountCents: 1500, lines: [{ code: "rental", label: "5 days", amountCents: 50000 }, { code: "discount", label: "3+ day discount", amountCents: -1500, detail: "3% off" }],
  tripTotalCents: 63730, dueNowCents: 163730, includedMiles: 1000, discount: { label: "3+ day discount", percent: 3, minDays: 3, rule: THREE_DAY_RULE }, discountHint: { label: "Weekly discount", percent: 20, minDays: 7, addDays: 2, text: "Add 2 more days to get 20% off." } };
const side = (start: string, end: string, q: typeof weekQuote) => ({ start, end, days: q.days, rentalCents: q.rentalCents, discountCents: q.discountCents, discountLabel: q.discount.label, discountPercent: q.discount.percent, tripTotalCents: q.tripTotalCents, dueNowCents: q.dueNowCents });
const WEEK = { start: "2026-12-10 10:00", end: "2026-12-17 10:00" };
const shorter = (saved = false) => ({ before: side(WEEK.start, WEEK.end, weekQuote), after: side(WEEK.start, "2026-12-15 10:00", fiveQuote), differenceCents: -9854,
  discount: { changed: true, text: "The trip is now 5 days, so the Weekly discount (20% off) no longer applies. The 3+ day discount (3% off) applies to the whole trip instead." }, rule: THREE_DAY_RULE, hint: "Add 2 more days to get 20% off.",
  available: true, reason: null, added: [], removed: [{ start: "2026-12-15 10:00", end: WEEK.end }], warnings: [],
  settlement: { kind: "refund", amountCents: 9854, online: true, text: saved ? 'The renter is owed $98.54 back. Use "Refund difference" to return it to their card.' : 'The renter will be owed $98.54 back. After saving, use "Refund difference" to return it to their card.' },
  agreementNote: 'The signed agreement keeps the dates and price the renter signed. This change is written on it under "Trip change", so no new signature is needed.',
  turoNote: "Turo jobs are added to reopen the days no longer used and close the new ones.", renter: "kelsey@example.test is emailed the new dates and total." });
const busy = () => ({ ...shorter(), after: side(WEEK.start, "2026-12-19 10:00", { ...weekQuote, days: 9, rentalCents: 90000, discountCents: 18000, tripTotalCents: 94608, dueNowCents: 194608 }), differenceCents: 21024, removed: [], added: [{ start: WEEK.end, end: "2026-12-19 10:00" }],
  discount: { changed: false, text: "The Weekly discount (20% off) still applies." }, rule: WEEKLY_RULE, hint: null, available: false,
  reason: "The car is not free for the added days: it has a Turo trip from Fri, Dec 18 at 10:00 AM to Mon, Dec 21 at 10:00 AM. Bookings need 3 hours between them.",
  settlement: { kind: "owes", amountCents: 21024, online: true, text: "The renter will owe $210.24. A payment link is emailed to them when you save." } });
/** What the booking's trip can be changed to: the car's pick-up locations and the extras on offer. */
const tripOptions = (current: Record<string, unknown> = {}) => ({
  locations: [{ id: 21, name: "GLA lot", feeCents: 0, custom: false, isHome: true }, { id: 22, name: "SLC Airport, 776 N Terminal Dr", feeCents: 5000, custom: false, isHome: false }, { id: 23, name: "Custom Delivery (up to 15 miles)", feeCents: 7500, custom: true, isHome: false }],
  extras: [{ id: 3, label: "Car Seat", unitCents: 2000, perDay: true, maxQuantity: 3 }, { id: 9, label: "Prepaid Fuel", unitCents: 15000, perDay: false, maxQuantity: 1 }],
  current: { locationId: 21, locationName: "GLA lot", deliveryCents: 0, customDelivery: false, deliveryAddress: "", extras: [], ...current }, customDeliveryMiles: 15 });
/** The same week picked up at the airport with two car seats: $50 delivery and $280 of seats, plus fees. */
const editedQuote = { ...weekQuote, lines: [...weekQuote.lines, { code: "extra:3", label: "Car Seat x2", amountCents: 28000 }, { code: "delivery", label: "Delivery", amountCents: 5000 }], tripTotalCents: 108504, dueNowCents: 208504 };
const edited = (saved = false) => ({ before: side(WEEK.start, WEEK.end, weekQuote), after: side(WEEK.start, WEEK.end, editedQuote), differenceCents: 34920,
  discount: { changed: false, text: "The Weekly discount (20% off) still applies." }, rule: WEEKLY_RULE, hint: null, available: true, reason: null, added: [], removed: [], warnings: [],
  datesChanged: false, location: { before: "GLA lot", after: "SLC Airport, 776 N Terminal Dr", beforeFeeCents: 0, afterFeeCents: 5000 }, extras: { before: "none", after: "Car Seat x2" },
  details: ["Pick-up and return location: SLC Airport, 776 N Terminal Dr (was GLA lot). Delivery: $50.00 (was $0.00).", "Extras: Car Seat x2 (was none)."],
  settlement: { kind: "owes", amountCents: 34920, online: true, text: saved ? "The renter owes $349.20. A payment link was emailed to them." : "The renter will owe $349.20. A payment link is emailed to them when you save." },
  agreementNote: 'The signed agreement keeps the trip and price the renter signed. This change is written on it under "Trip change", so no new signature is needed.',
  turoNote: "The dates stay the same, so nothing changes on Turo.", renter: "kelsey@example.test is emailed the new details and total." });
/** The cars a booking can be moved to, and what the Escalade offers: its own locations, the same extras. */
const CARS = [{ id: 6, label: "2024 Cadillac Escalade", plate: "ESC2024" }, { id: 5, label: "2023 GMC Yukon XL", plate: "RVW1809" }];
const escaladeOptions = () => ({ ...tripOptions(), carId: 6, canChangeCar: true, cars: CARS,
  locations: [{ id: 31, name: "GLA lot", feeCents: 0, custom: false, isHome: true }, { id: 32, name: "SLC Airport, 776 N Terminal Dr", feeCents: 6000, custom: false, isHome: false }],
  current: { locationId: 31, locationName: "GLA lot", deliveryCents: 0, customDelivery: false, deliveryAddress: "", extras: [] } });
/** The same week in the Escalade at $150 a day. */
const escaladeQuote = { ...weekQuote, rentalCents: 105000, discountCents: 21000, lines: [{ code: "rental", label: "7 days", amountCents: 105000 }, { code: "discount", label: "Weekly discount", amountCents: -21000, detail: "20% off" }], tripTotalCents: 110376, dueNowCents: 210376 };
const moved = (saved = false) => ({ before: side(WEEK.start, WEEK.end, weekQuote), after: side(WEEK.start, WEEK.end, escaladeQuote), differenceCents: 36792,
  discount: { changed: false, text: "The Weekly discount (20% off) still applies." }, rule: WEEKLY_RULE, hint: null, available: true, reason: null, added: [WEEK], removed: [WEEK],
  warnings: ["The whole trip is priced at the 2024 Cadillac Escalade's prices for today, with its own length discount.", "The renter's insurance was checked for the 2023 GMC Yukon XL. Check that it also covers the 2024 Cadillac Escalade."],
  datesChanged: false, car: { before: "2023 GMC Yukon XL", after: "2024 Cadillac Escalade" }, location: null, extras: null, details: ["Vehicle: 2024 Cadillac Escalade (was 2023 GMC Yukon XL)."],
  settlement: { kind: "owes", amountCents: 36792, online: true, text: saved ? "The renter owes $367.92. A payment link was emailed to them." : "The renter will owe $367.92. Saving emails them a payment link for it." },
  agreementNote: 'The signed agreement keeps the vehicle, dates and price the renter signed. The 2024 Cadillac Escalade is written on it under "Replacement vehicle" and the change under "Trip change", so no new signature is needed.',
  turoNote: "Turo jobs are added to reopen the 2023 GMC Yukon XL's days and close the trip's days on the 2024 Cadillac Escalade.", renter: "kelsey@example.test is emailed the new vehicle and total." });
/** A change the renter asked for from their booking page: back two days early. */
const renterRequest = (patch: Record<string, unknown> = {}) => ({ id: 41, status: "pending", createdAt: "2026-12-08T17:00:00Z", decidedAt: null, note: "My flight home moved to the 15th.", staffNote: "",
  start: "2026-12-10 10:00", end: "2026-12-15 10:00", days: 5, beforeTotalCents: 73584, afterTotalCents: 63730, differenceCents: -9854, details: [],
  change: { ...shorter(), settlement: { ...shorter().settlement, text: 'The renter will be owed $98.54 back. After approving, use "Refund difference" to return it to their card.' } }, problem: null, ...patch });
const job = (patch: Record<string, unknown> = {}) => ({ id: 3, bookingId: 7, carId: 5, action: "block", start: "2026-12-10 10:00", end: "2026-12-13 10:00", status: "pending", attempts: 0, note: "", doneBy: null, doneAt: null,
  createdAt: "2026-12-03T18:00:00Z", minutesWaiting: 22, reference: "GLA-ABC123", renter: "Kelsey Reid", bookingStatus: "confirmed",
  car: { name: "GMC Yukon XL", year: 2023, plate: "RVW1809", turoUrl: "https://turo.com/us/en/suv-rental/united-states/salt-lake-city-ut/gmc/yukon-xl/1234567", turoListingId: "1234567" },
  instruction: "On Turo, mark 2023 GMC Yukon XL (plate RVW1809) unavailable from Thu, Dec 10 at 10:00 AM to Sun, Dec 13 at 10:00 AM (vehicle's local time). It was booked directly with Golden Luxury Auto for those dates.", ...patch });

async function site(page: Page, user: Record<string, unknown> = { isAdmin: true, isEmployee: false }) {
  await page.clock.setFixedTime(new Date("2026-12-09T19:00:00Z")); // noon on Wednesday, December 9 in Utah
  const calls: { method: string; path: string; body: any }[] = [], errors: string[] = [];
  const state = {
    booking: detail(),
    /** What the booking's trip has now, as "Edit trip" is told. */
    tripCurrent: {} as Record<string, unknown>,
    /** Whether the booking can be moved to another car (it can before pick-up). */
    canChangeCar: false,
    emails: [{ id: 2, kind: "confirmation", label: "Booking confirmation", audience: "renter", recipient: "kelsey@example.test", subject: "Your Golden Luxury Auto rental is confirmed (GLA-ABC123)", lines: ["Hi Kelsey,", "Your rental is confirmed."], status: "sent", error: null, sentBy: null, createdAt: "2026-12-01T18:06:00Z" },
      { id: 1, kind: "staff_new_booking", label: "New booking", audience: "staff", recipient: "staff", subject: "New direct rental GLA-ABC123", lines: ["Kelsey Reid"], status: "failed", error: "SMTP down", sentBy: null, createdAt: "2026-12-01T18:06:00Z" }] as any[],
    jobs: [job()] as any[],
    /** Turo trips in the way of booking 7, as its own page is told, and whether the server refuses to confirm it for them. */
    bookingConflicts: [] as any[],
    unmatched: [] as any[],
    extras: [{ id: 1, label: "Child seat", description: "One child seat.", unitCents: 2000, perDay: false, maxQuantity: 2 }] as any[],
    conflicts: [{ bookingId: 7, reference: "GLA-ABC123", renter: "Kelsey Reid", car: "2023 GMC Yukon XL", plate: "RVW1809", bookingStart: "2026-12-10 10:00", bookingEnd: "2026-12-13 10:00",
      reservationId: "62485497", guest: "Sam Guest", tripStart: "2026-12-11 10:00", tripEnd: "2026-12-14 10:00", kind: "overlap", firstSeenAt: "2026-12-03T18:05:00Z", handledAt: null, handledBy: null, note: "" }] as any[],
    agent: { enabled: false, notes: "", startUrl: "", defaultStartUrl: "https://turo.com/us/en/your-car/{listing}/calendar", configured: true, model: "claude-opus-5-5", maxSteps: 40,
      runners: [{ name: "office-pc", lastSeenAt: "2026-12-03T18:20:00Z", online: true, signedInAs: "Andy Zhang" }], signIn: { enabled: true, mailbox: true, maxPerHour: 3 },
      priceModel: "claude-haiku-5-5",
      runs: [{ id: 1, jobId: 2, kind: "calendar", runner: "office-pc", status: "done", steps: 6, summary: "Dec 1 to 4 show as unavailable.", model: "claude-opus-5-5", inputTokens: 1, outputTokens: 1, log: [{ at: "", text: "Open the calendar" }, { at: "", text: "Done: Dec 1 to 4 show as unavailable." }], startedAt: "2026-11-28T18:00:00Z", updatedAt: "2026-11-28T18:02:00Z" }] },
    prices: { settings: { enabled: false, days: 90, scope: "all", hour: 3, notes: "" }, maxAgeDays: 7, lastReadAt: "2026-12-04T10:20:00Z",
      counts: { cars: 4, read: 1, stale: 0, failed: 1, noListing: 1, waiting: 0, working: 0 },
      cars: [
        { carId: 5, name: "GMC Yukon XL", year: 2023, plate: "RVW1809", hasListing: true, listed: true, todayCents: 15000, minCents: 12000, maxCents: 18500, days: 90, through: "2027-03-03", syncedAt: "2026-12-04T10:20:00Z", stale: false,
          discounts: { threeDay: 10, oneWeek: 20, oneMonth: null }, lastStatus: "done", lastNote: "", lastAttemptAt: "2026-12-04T10:20:00Z", job: null },
        { carId: 6, name: "Tesla Model Y", year: 2024, plate: "TSL0006", hasListing: true, listed: true, todayCents: null, minCents: null, maxCents: null, days: 0, through: null, syncedAt: null, stale: false,
          discounts: null, lastStatus: "failed", lastNote: "The agent stopped for a person: Turo is asking to sign in.", lastAttemptAt: "2026-12-04T10:22:00Z", job: null },
        { carId: 7, name: "Honda Civic", year: 2022, plate: "HND0007", hasListing: false, listed: true, todayCents: null, minCents: null, maxCents: null, days: 0, through: null, syncedAt: null, stale: false, discounts: null, lastStatus: "", lastNote: "", lastAttemptAt: null, job: null },
        { carId: 8, name: "Ford Bronco", year: 2021, plate: "FRD0008", hasListing: true, listed: false, todayCents: null, minCents: null, maxCents: null, days: 0, through: null, syncedAt: null, stale: false, discounts: null, lastStatus: "", lastNote: "", lastAttemptAt: null, job: null },
      ] as any[] },
  };
  /** Price discounts: one on every vehicle, and each vehicle's own. A vehicle gets the bigger of the two. */
  const off = { all: 0, cars: {} as Record<number, number> };
  const inForce = (id: number) => Math.max(off.all, off.cars[id] ?? 0), after = (cents: number, id: number) => Math.round(cents * (100 - inForce(id)) / 100);
  const fleet = () => ({ turoPrices: state.prices.settings.enabled, priceDiscounts: { allPercent: off.all, maxPercent: 90 }, vehicles: plainFleet().map(v => ({ ...v, priceDiscountPercent: off.cars[v.id] ?? 0, priceDiscountInForce: inForce(v.id), discountedDailyCents: after(v.dailyCents, v.id) })) });
  const plainFleet = () => ([
    { id: 5, name: "GMC Yukon XL", year: 2023, plate: "RVW1809", locationTag: "slc", listed: true, dailyCents: 10000, threeDayPercent: 0, oneWeekPercent: 0, oneMonthPercent: 0, eligible: true, offered: true,
      turo: { todayCents: 15000, minCents: 12000, maxCents: 18500, days: 90, syncedAt: "2026-12-04T10:20:00Z", stale: false, hasListing: true, inUse: state.prices.settings.enabled } },
    { id: 6, name: "Tesla Model Y", year: 2024, plate: "TSL0006", locationTag: "slc", listed: true, dailyCents: 0, threeDayPercent: 0, oneWeekPercent: 0, oneMonthPercent: 0, eligible: true, offered: false,
      turo: { todayCents: null, minCents: null, maxCents: null, days: 0, syncedAt: null, stale: false, hasListing: true, inUse: false },
      problems: [{ blocks: true, text: "No price. Type a daily price; until then it is not offered." }] },
    { id: 9, name: "Honda Civic", year: 2022, plate: "HND0007", locationTag: "nc", listed: true, dailyCents: 0, threeDayPercent: 0, oneWeekPercent: 0, oneMonthPercent: 0, eligible: false, offered: false,
      turo: { todayCents: null, minCents: null, maxCents: null, days: 0, syncedAt: null, stale: false, hasListing: false, inUse: false },
      problems: [{ blocks: true, text: "Not a Utah car. Direct bookings are only set up for Utah cars, so it is not offered." },
        { blocks: false, text: "No Turo link on the car's record. Its Turo calendar cannot be closed for a direct booking and its Turo prices cannot be read. Add the Turo listing link on the car's record." }] },
  ]);
  page.on("pageerror", e => errors.push(e.message));
  await page.route(url => url.pathname.startsWith("/api/"), route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname, method = request.method();
    let body: any = null;
    try { body = request.postDataJSON(); } catch { body = null; }
    const ok = (json: object) => route.fulfill({ json: { success: true, ...json } });
    if (path === "/api/auth/me") return route.fulfill({ json: { user: { id: 1, email: "admin@example.test", fullname: "Andy Zhang", name: "Andy Zhang", roleName: "Admin", isClient: false, effectiveTimezone: "America/Denver", ...user } } });
    if (!path.startsWith(ROOT)) return route.fulfill({ json: { success: true, data: [], events: [], notifications: [], unreadCount: 0, total: 0, count: 0 } });
    calls.push({ method, path: path.slice(ROOT.length), body });
    const overview = () => ({ jobs: state.jobs, conflicts: state.conflicts, open: state.jobs.filter(j => ["pending", "working", "failed"].includes(j.status)).length,
      unhandledConflicts: state.conflicts.filter(c => !c.handledAt).length, overdueMinutes: 15, turnaroundHours: 3, agent: state.agent, prices: state.prices, unmatched: state.unmatched });
    const withTests = url.searchParams.get("tests") === "include";
    if (path === ROOT) return ok({ bookings: withTests ? [...rows(), testRow] : rows(), cars: { 5: { photo: null, plate: "RVW1809" }, 6: { photo: null, plate: "LEX0006" }, 8: { photo: null, plate: "FRD0008" }, 12: { photo: null, plate: null } } });
    if (path === `${ROOT}/host/calendar`) {
      const from = url.searchParams.get("from")!, to = url.searchParams.get("to")!, n = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
      return ok({ from, to, today: "2026-12-09", turoPrices: true, cars: [
        { id: 5, name: "GMC Yukon XL", year: 2023, plate: "RVW1809", photo: null, priceDiscountPercent: inForce(5), cents: Array(n).fill(after(15000, 5)), sources: "t".repeat(n), turoReadAt: "2026-12-04T10:20:00Z", baseCents: 10000, offered: true },
        { id: 6, name: "Tesla Model Y", year: 2024, plate: "TSL0006", photo: null, cents: Array(n).fill(9000), sources: "b".repeat(n), turoReadAt: null, baseCents: 9000, offered: true },
        { id: 8, name: "Ford Bronco", year: 2021, plate: "FRD0008", photo: null, cents: Array(n).fill(0), sources: "-".repeat(n), turoReadAt: null, baseCents: 0, offered: false }],
      bars: [{ carId: 5, kind: "direct", start: "2026-12-10 10:00", end: "2026-12-13 10:00", ref: "7", label: "Kelsey Reid · GLA-ABC123", status: "confirmed" },
        { carId: 6, kind: "turo", start: "2026-12-10 12:00", end: "2026-12-12 12:00", ref: "62485497", label: "Sam Guest", status: "" },
        { carId: 8, kind: "block", start: "2026-12-09 00:00", end: "2026-12-11 00:00", ref: "", label: "Blocked off", status: "" },
        { carId: 8, kind: "maintenance", start: "2026-12-11 08:00", end: "2026-12-12 17:00", ref: "", label: "Maintenance", status: "" }] });
    }
    if (path === `${ROOT}/host/messages`) return ok({ messages: state.emails.map(e => ({ ...e, bookingId: 7, reference: "GLA-ABC123", renter: "Kelsey Reid", car: "2023 GMC Yukon XL" })) });
    if (path === `${ROOT}/host/delivery-distance`) { const far = /Provo/.test(url.searchParams.get("address") ?? "");
      return ok({ distance: { status: "measured", miles: far ? 39.6 : 12.4, limitMiles: 15, within: !far } }); }
    if (path === `${ROOT}/host/locations`) return ok({ locations: [
      { id: 1, carId: 850, car: "2023 GMC Yukon XL", plate: "RVW1809", name: "Golden Luxury Auto", address: "50 South Redwood Road, North Salt Lake, UT 84054", feeCents: 0, isHome: true, flag: null },
      { id: 2, carId: 850, car: "2023 GMC Yukon XL", plate: "RVW1809", name: "Golden Luxury Auto, 50 South Redwood Road", address: "50 S Redwood Rd, North Salt Lake, UT 84054", feeCents: 12000, isHome: false, flag: HOME_FLAG },
      { id: 3, carId: 850, car: "2023 GMC Yukon XL", plate: "RVW1809", name: "Salt Lake City Airport", address: "776 N Terminal Dr, Salt Lake City, UT 84122", feeCents: 12000, isHome: false, flag: null },
      { id: 4, carId: 850, car: "2023 GMC Yukon XL", plate: "RVW1809", name: "Location", address: "", feeCents: 12000, isHome: false, flag: NO_ADDRESS_FLAG },
      { id: 5, carId: 850, car: "2023 GMC Yukon XL", plate: "RVW1809", name: "Custom Delivery (up to 15 miles)", address: "The renter types the address", feeCents: 12000, isHome: false, flag: null }] });
    if (path === `${ROOT}/host/earnings`) { const year = Number(url.searchParams.get("year"));
      return ok({ year, months: Array.from({ length: 12 }, (_, i) => ({ month: `${year}-${String(i + 1).padStart(2, "0")}`, ...(i === 11 ? sums : noSums) })), cars: [{ carId: 5, name: "2023 GMC Yukon XL", ...sums }], totals: sums, testBookingsLeftOut: 1 }); }
    if (path === `${ROOT}/host/transactions`) return ok({ transactions: [
      ...(withTests ? [{ id: 13, bookingId: 10, reference: "GLA-C38572", renter: "Test Renter", car: "2023 GMC Yukon XL", kind: "payment", method: "card", amountCents: 110000, note: "Booking payment", by: null, at: "2026-12-06T18:00:00Z" }] : []),
      { id: 12, bookingId: 7, reference: "GLA-ABC123", renter: "Kelsey Reid", car: "2023 GMC Yukon XL", kind: "refund", method: "card", amountCents: 9854, note: "Refund for the change of dates", by: "Andy Zhang", at: "2026-12-05T18:10:00Z" },
      { id: 11, bookingId: 7, reference: "GLA-ABC123", renter: "Kelsey Reid", car: "2023 GMC Yukon XL", kind: "payment", method: "card", amountCents: 173584, note: "Booking payment", by: null, at: "2026-12-01T18:06:00Z" },
      { id: null, bookingId: 8, reference: "GLA-DONE01", renter: "Sam Ortiz", car: "2024 Lexus GX", kind: "payment", method: "outside", amountCents: 130000, note: "Booking payment", by: null, at: null }] });
    if (path === `${ROOT}/setup`) return ok({ setup: { bookingPagePublic: false, payment: { online: true, testMode: true, confirmedWithoutRenter: true }, licence: { photoCheckOnline: true },
      insurance: { proofUploads: true, ownPolicyCheckedOnline: false, bonzahSoldInCheckout: false }, turoAgent: { claude: true, readsTuroCodeEmails: true } } });
    if (path === `${ROOT}/extras`) { if (method === "PUT") state.extras = body.extras; return ok({ extras: state.extras, isDefault: true, defaults: state.extras, unlimitedMilesOffCarIds: [], vehicles: [] }); }
    if (path === `${ROOT}/price-discount`) { off.all = body.allPercent; return ok(fleet()); }
    if (path === `${ROOT}/vehicles/5`) { off.cars[5] = body.priceDiscountPercent; return ok({ vehicle: fleet().vehicles[0] }); }
    if (path === `${ROOT}/vehicles/9`) return ok({ vehicle: { ...fleet().vehicles[2], listed: body.listed, problems: [] } });
    if (path === `${ROOT}/turo-sync`) return ok(overview());
    if (path === `${ROOT}/turo-sync/conflicts/handled`) { Object.assign(state.conflicts[0], { handledAt: "2026-12-03T18:30:00Z", handledBy: "Andy Zhang", note: body.note ?? "" }); return ok({}); }
    if (path === `${ROOT}/turo-sync/jobs/3/done`) { Object.assign(state.jobs[0], { status: "done", doneBy: "Andy Zhang", doneAt: "2026-12-03T18:31:00Z" }); return ok({ job: state.jobs[0] }); }
    if (path === `${ROOT}/turo-sync/prices`) { Object.assign(state.prices.settings, body); return ok({ prices: state.prices }); }
    if (path === `${ROOT}/turo-sync/prices/read`) {
      const cars = state.prices.cars.filter(c => c.hasListing && !c.job && (!body.carIds || body.carIds.includes(c.carId)));
      for (const car of cars) car.job = "pending";
      state.prices.counts.waiting += cars.length;
      return ok({ queued: cars.length, alreadyWaiting: 0, noListing: body.carIds ? [] : ["2022 Honda Civic (HND0007)"], prices: state.prices });
    }
    if (path === `${ROOT}/turo-sync/prices/import`) {
      // The server's checks in small: a car in the fleet by id or plate, a real day, a believable price.
      const result = { saved: 0, rejected: [] as any[], rejectedTotal: 0, cars: [] as any[] };
      for (const entry of body.cars) {
        const car = state.prices.cars.find(c => (entry.carId != null ? c.carId === entry.carId : c.plate === String(entry.plate).toUpperCase().replace(/[^A-Z0-9]/g, "")));
        if (!car) { result.rejected.push({ car: String(entry.carId ?? entry.plate), carId: null, date: null, reason: entry.carId != null ? "not a car in the fleet" : "no car in the fleet has this plate" }); continue; }
        const good = entry.prices.filter((p: any) => /^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number(p.price) >= 10);
        for (const p of entry.prices) if (!good.includes(p)) result.rejected.push({ car: String(entry.carId ?? entry.plate), carId: car.carId, date: p.date, reason: /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? `$${p.price} is not a daily price` : "not a date" });
        const days = good.map((p: any) => p.date).sort(), cents = good.map((p: any) => Math.round(Number(p.price) * 100));
        result.saved += good.length;
        result.cars.push({ carId: car.carId, name: car.name, year: car.year, plate: car.plate, saved: good.length, rejected: entry.prices.length - good.length, from: days[0] ?? null, through: days.at(-1) ?? null, discounts: null });
        if (good.length) Object.assign(car, { days: good.length, through: days.at(-1), minCents: Math.min(...cents), maxCents: Math.max(...cents), syncedAt: "2026-12-05T17:00:00Z", stale: false, lastStatus: "done", lastNote: "Imported" });
      }
      result.rejectedTotal = result.rejected.length;
      state.prices.counts.read = state.prices.cars.filter(c => c.days > 0 && !c.stale).length;
      state.prices.counts.failed = state.prices.cars.filter(c => c.lastStatus === "failed").length;
      return ok(result);
    }
    if (path === `${ROOT}/turo-sync/prices/cancel`) { const n = state.prices.counts.waiting; for (const car of state.prices.cars) car.job = null; state.prices.counts.waiting = 0; return ok({ cancelled: n, prices: state.prices }); }
    if (path === `${ROOT}/vehicles`) return ok(fleet());
    if (path === `${ROOT}/turo-sync/agent`) { Object.assign(state.agent, body); return ok({ agent: state.agent }); }
    if (path === `${ROOT}/7/emails/preview`) return ok({ to: "kelsey@example.test", subject: `${body.subject || "A message about your rental"} (GLA-ABC123)`, lines: ["Hi Kelsey,", body.body, "Questions? Call the rental office at 801-346-1394."], link: { label: "View your booking", url: "https://x.test" } });
    if (path === `${ROOT}/7/emails` && method === "POST") { state.emails.unshift({ id: 3, kind: body.kind, label: "Message from staff", audience: "renter", recipient: "kelsey@example.test", subject: `${body.subject} (GLA-ABC123)`, lines: [body.body], status: "sent", error: null, sentBy: "Andy Zhang", createdAt: "2026-12-03T18:40:00Z" }); return ok({ emails: state.emails }); }
    if (path === `${ROOT}/7/emails`) return ok({ emails: state.emails, sendable: [{ kind: "booking_confirmed", label: "Request confirmed" }, { kind: "insurance_rejected", label: "Insurance needs attention" }, { kind: "message", label: "Message from staff" }], turo: state.jobs, conflicts: state.bookingConflicts });
    if (path === `${ROOT}/terms`) return ok({ terms: "## 8. Charges\n\nAll charges are subject to final audit.\n\n## 9. Other\n\nEdited by the office.", isDefault: false, defaultTerms: "## 8. Charges\n\nStandard.", version: "V16.0 · December 2026",
      changes: [{ version: "V16.0 · December 2026", changes: ["Section 8 (Charges): new paragraph on length-of-trip discounts."] }], discountClause: "Length-of-trip discounts are based on the number of rental days.", hasDiscountClause: false });
    if (path === `${ROOT}/7/trip-options` && url.searchParams.get("carId") === "6") return ok({ options: escaladeOptions() });
    if (path === `${ROOT}/7/trip-options`) return ok({ options: { ...tripOptions(state.tripCurrent), ...(state.canChangeCar ? { carId: 5, canChangeCar: true, cars: CARS } : {}) } });
    if (path === `${ROOT}/7/dates/preview` && body.carId) return ok({ change: moved() });
    if (path === `${ROOT}/7/dates` && body.carId) {
      state.booking = { ...state.booking, car: { id: 6, name: "Cadillac Escalade", year: 2024, plate: "ESC2024" }, quote: escaladeQuote, version: body.version + 1,
        balance: { owedByRenterCents: 36792, owedToRenterCents: 0, paymentLink: { amountCents: 36792, sentAt: "2026-12-05T18:00:00Z" }, canPayOnline: true, canRefundOnline: true },
        tripChanges: [{ id: 3, before: moved().before, after: moved().after, differenceCents: 36792, counted: true, discountNote: moved().discount.text, detailNote: moved().details.join(" "), changedBy: "Andy Zhang", createdAt: "2026-12-05T18:00:00Z" }] } as any;
      return ok({ booking: state.booking, change: moved(true) });
    }
    if (path === `${ROOT}/7/change-request/approve`) {
      state.booking = { ...state.booking, changeRequest: null, end: "2026-12-15T10:00", quote: fiveQuote, version: body.version + 1, balance: { owedByRenterCents: 0, owedToRenterCents: 9854, paymentLink: null, canPayOnline: true, canRefundOnline: true },
        tripChanges: [{ id: 4, before: shorter().before, after: shorter().after, differenceCents: -9854, counted: true, discountNote: shorter().discount.text, detailNote: "Asked for by the renter.", changedBy: "Andy Zhang", createdAt: "2026-12-09T18:00:00Z" }] } as any;
      return ok({ booking: state.booking, change: shorter(true) });
    }
    if (path === `${ROOT}/7/change-request/decline`) { state.booking = { ...state.booking, changeRequest: null } as any; return ok({ booking: state.booking }); }
    if (path === `${ROOT}/7/renter` && method === "PUT") {
      const { version, ...fields } = body;
      state.booking = { ...state.booking, version: version + 1, customer: { ...state.booking.customer, ...fields }, agreement: { ...state.booking.agreement, signed: false } } as any;
      return ok({ booking: state.booking, signAgain: true });
    }
    if (path === `${ROOT}/7/dates/preview` && (body.locationId || body.extras)) return ok({ change: edited() });
    if (path === `${ROOT}/7/dates` && (body.locationId || body.extras)) {
      state.tripCurrent = { locationId: 22, locationName: "SLC Airport, 776 N Terminal Dr", deliveryCents: 5000, extras: [{ id: 3, label: "Car Seat", unitCents: 2000, perDay: true, quantity: 2 }] };
      state.booking = { ...state.booking, locationName: "SLC Airport, 776 N Terminal Dr", customDelivery: null, quote: editedQuote, version: body.version + 1,
        balance: { owedByRenterCents: 34920, owedToRenterCents: 0, paymentLink: { amountCents: 34920, sentAt: "2026-12-05T18:00:00Z" }, canPayOnline: true, canRefundOnline: true },
        tripChanges: [{ id: 2, before: edited().before, after: edited().after, differenceCents: 34920, counted: true, discountNote: edited().discount.text, detailNote: edited().details.join(" "), changedBy: "Andy Zhang", createdAt: "2026-12-05T18:00:00Z" }] } as any;
      state.emails.unshift({ id: 6, kind: "dates_changed", label: "Dates changed", audience: "renter", recipient: "kelsey@example.test", subject: "Your rental was updated (GLA-ABC123)", lines: ["Hi Kelsey,", "We updated your rental. The dates stay the same."], status: "sent", error: null, sentBy: "Andy Zhang", createdAt: "2026-12-05T18:00:00Z" });
      return ok({ booking: state.booking, change: edited(true) });
    }
    if (path === `${ROOT}/7/dates/preview`) return ok({ change: body.end > "2026-12-17T10:00" ? busy() : shorter() });
    if (path === `${ROOT}/7/dates`) {
      state.booking = { ...state.booking, start: body.start, end: body.end, quote: fiveQuote, version: body.version + 1, balance: { owedByRenterCents: 0, owedToRenterCents: 9854, paymentLink: null, canPayOnline: true, canRefundOnline: true },
        tripChanges: [{ id: 1, before: shorter().before, after: shorter().after, differenceCents: -9854, counted: true, discountNote: shorter().discount.text, changedBy: "Andy Zhang", createdAt: "2026-12-05T18:00:00Z" }] } as any;
      state.jobs.push(job({ id: 4, action: "unblock", start: "2026-12-15 10:00", end: WEEK.end }));
      state.emails.unshift({ id: 5, kind: "dates_changed", label: "Dates changed", audience: "renter", recipient: "kelsey@example.test", subject: "Your rental dates changed (GLA-ABC123)", lines: ["Hi Kelsey,", "Return: Tue, Dec 15 at 10:00 AM."], status: "sent", error: null, sentBy: "Andy Zhang", createdAt: "2026-12-05T18:00:00Z" });
      return ok({ booking: state.booking, change: shorter(true) });
    }
    if (path === `${ROOT}/7/refund`) { state.booking = { ...state.booking, version: body.version + 1, depositRefundedCents: body.amountCents, balance: { owedByRenterCents: 0, owedToRenterCents: 0, paymentLink: null, canPayOnline: true, canRefundOnline: true } } as any; return ok({ booking: state.booking }); }
    if (path === `${ROOT}/7` && method === "PATCH" && ["confirmed", "active"].includes(body.status) && state.bookingConflicts.some(c => !c.handledAt)) return route.fulfill({ status: 409, json: { success: false, field: "status",
      error: "Not confirmed: Turo trip 62485497 (Sam Guest) has this car from Fri, Dec 11 at 10:00 AM to Mon, Dec 14 at 10:00 AM, the same time as this booking. Neither booking was cancelled. Move one of them (change this booking's dates, or move or cancel the Turo trip on Turo), or mark the double booking as handled under Turo sync, and then confirm." } });
    if (path === `${ROOT}/7` && method === "PATCH") { const { version, ...rest } = body; state.booking = { ...state.booking, ...rest, version: version + 1 }; return ok({ booking: state.booking }); }
    if (path === `${ROOT}/7`) return ok({ booking: state.booking });
    return route.fulfill({ status: 404, json: { success: false, error: `Not mocked: ${method} ${path}` } });
  });
  return { calls, errors, state, sent: (method: string, path: string) => calls.filter(c => c.method === method && c.path === path).map(c => c.body) };
}
/** Set DIRECT_BOOKINGS_SCREENSHOT_DIR to keep pictures of each screen for a visual check. */
const shot = async (page: Page, name: string) => { if (process.env.DIRECT_BOOKINGS_SCREENSHOT_DIR) await page.waitForTimeout(400); /* let a dialog finish fading in */ if (process.env.DIRECT_BOOKINGS_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.DIRECT_BOOKINGS_SCREENSHOT_DIR}/${name}-${page.viewportSize()!.width}.png`, fullPage: true }); };
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "no sideways scrolling").toBe(true);

test.use({ timezoneId: "America/Denver" });

for (const width of [390, 1280]) test.describe(`Direct Bookings at ${width}px`, () => {
  test.use({ viewport: { width, height: 900 } });

  test("the sub-menu follows Turo's order; Booked groups trips by day; History, Notifications and test bookings", async ({ page }) => {
    const { errors } = await site(page);
    await page.goto("/admin/operations?tab=direct-bookings");
    await expect(page.getByRole("heading", { name: "Direct Bookings" })).toBeVisible({ timeout: 25_000 });
    const menu = page.locator("[data-host-menu]");
    await expect(menu.getByRole("button")).toHaveText(["Calendar", "Booked", "History", "Messages", /^Notifications\s*3$/, "Listings", "Locations", "Extras", "Earnings", "Transaction history", "Agreement terms", "Booking page", /^Turo sync\s*2$/]); // one job and one double booking
    await expect(menu.getByRole("button", { name: "Booked" })).toHaveAttribute("aria-current", "page");
    if (width >= 1024) await expect(page.getByRole("link", { name: "Direct Bookings", exact: true })).toHaveAttribute("href", "/admin/operations?tab=direct-bookings");

    // Booked: a card for what happens next on each trip, under the day it happens.
    const booked = page.locator("[data-booked]");
    await expect(booked.locator("[data-trip-day] h4")).toHaveText([/^Today\s*Wed, Dec 9$/, /^Tomorrow\s*Thu, Dec 10$/, "Fri, Dec 11", "Sat, Dec 12", "Sun, Dec 20"]);
    await expect(booked.locator("[data-trip-day='2026-12-09'] [data-trip-line]")).toHaveText("In progress");
    await expect(booked.locator("[data-trip-day='2026-12-11'] [data-trip-line]")).toHaveText("Ends at 11:30 AM");
    await expect(booked.locator("[data-trip-day='2026-12-12'] [data-trip-line]")).toHaveText("Needs payment");
    await expect(booked.locator("[data-trip-day='2026-12-20'] [data-trip-line]")).toHaveText("Starts at 10:00 AM");
    const card = booked.locator("[data-trip-card='7']");
    await expect(card.locator("[data-trip-line]")).toHaveText("Checks to do");
    for (const text of ["Starts at 10:00 AM", "GMC Yukon XL 2023", "GLA lot", "Kelsey Reid", "GLA-ABC123", "RVW1809", "Check insurance proofs"]) await expect(card).toContainText(text);
    await expect(booked.locator("[data-test-booking]")).toHaveCount(0); // test bookings stay out unless asked for
    await fits(page);
    await shot(page, "booked");

    await booked.getByLabel("Vehicle").selectOption({ label: "Tesla Model Y 2022" });
    await expect(booked.locator("[data-trip-card]")).toHaveCount(1);
    await booked.getByLabel("Vehicle").selectOption({ label: "All vehicles" });
    await booked.getByLabel("Show test bookings").check();
    await expect(page).toHaveURL(/tests=1/);
    await expect(booked.locator("[data-trip-card='10'] [data-test-booking]")).toHaveText("Test");
    await booked.getByLabel("Show test bookings").uncheck();
    await expect(booked.locator("[data-trip-card='10']")).toHaveCount(0);

    // History: what is over, newest first, with search.
    await menu.getByRole("button", { name: "History", exact: true }).click();
    await expect(page).toHaveURL(/view=history/);
    const history = page.locator("[data-history]");
    await expect(history.locator("[data-rental-list]").getByRole("button")).toHaveText([/Lexus GX 2024.*Sam Ortiz.*Refund deposit \$1,000\.00.*Returned/, /Honda Civic 2022.*Cancelled/]);
    await history.getByLabel("Search history").fill("ortiz");
    await expect(history.locator("[data-rental-list]").getByRole("button")).toHaveCount(1);
    await history.getByLabel("Search history").fill("nobody");
    await expect(history.getByText("No trips match.")).toBeVisible();
    await shot(page, "history");

    // Notifications: what was "To do". A link saved before the new layout still lands here.
    await page.goto("/admin/operations?tab=direct-bookings&view=todo");
    await expect(menu.getByRole("button", { name: /Notifications/ })).toHaveAttribute("aria-current", "page", { timeout: 25_000 });
    const list = page.locator("[data-notifications] [data-rental-list]");
    await expect(list.getByRole("button")).toHaveCount(3);
    await expect(list.getByText("Refund deposit $1,000.00")).toBeVisible();
    await expect(list.getByText("Check license")).toHaveCount(2);
    await expect(list.getByText("Take payment $900.00")).toBeVisible();
    await expect(list.getByText("Ana Park")).toHaveCount(0);
    await shot(page, "notifications");
    await fits(page);
    expect(errors).toEqual([]);
  });

  test("Turo sync: deal with a double booking, tick off a calendar job, and switch the agent on", async ({ page }) => {
    const { errors, sent } = await site(page);
    await page.goto("/admin/operations?tab=direct-bookings&view=turo");
    const conflict = page.locator("[data-turo-conflict='62485497']");
    await expect(conflict.getByText("Double booking", { exact: true })).toBeVisible({ timeout: 25_000 });
    await expect(conflict.getByText("Both bookings hold this car at the same time")).toBeVisible();
    await expect(conflict.getByRole("link", { name: "Open Turo trip" })).toHaveAttribute("href", "https://turo.com/reservation/62485497/details");
    await shot(page, "turo");
    await conflict.getByRole("button", { name: "Mark handled" }).click();
    await conflict.getByLabel("What was done").fill("Moved the Turo guest to the Tahoe.");
    await conflict.getByRole("button", { name: "Save" }).click();
    await expect(conflict.getByText("Handled by Andy Zhang")).toBeVisible();
    expect(sent("POST", "/turo-sync/conflicts/handled")).toEqual([{ bookingId: 7, reservationId: "62485497", note: "Moved the Turo guest to the Tahoe." }]);

    const todo = page.locator("[data-turo-job='3']");
    await expect(todo.getByText("unavailable from Thu, Dec 10 at 10:00 AM to Sun, Dec 13 at 10:00 AM")).toBeVisible();
    await expect(todo.getByText("waiting 22 min")).toBeVisible();
    await todo.getByRole("button", { name: "I did this on Turo" }).click();
    await expect(page.getByText("Nothing to do. Every direct booking's dates are closed on Turo.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recently done" })).toBeVisible();

    const agent = page.locator("[data-turo-agent]");
    await expect(agent.getByText("office-pc: connected")).toBeVisible();
    // Staff can see, and switch off, the agent signing back in with the codes Turo emails.
    const signIn = agent.locator("[data-agent-sign-in]");
    await expect(signIn.getByRole("checkbox", { name: /Sign back in to Turo by itself/ })).toBeChecked();
    await expect(signIn).toContainText("never a phone code");
    await agent.getByLabel("How our Turo calendar works").fill("Click the day, choose Unavailable, then Save.");
    await agent.getByRole("button", { name: "Save notes" }).click();
    await agent.getByRole("button", { name: "Switch on" }).click();
    await expect(agent.getByRole("button", { name: "Switch off" })).toBeVisible();
    await agent.getByText("First page the agent opens").click();
    await agent.getByRole("textbox", { name: "First page the agent opens" }).fill("https://turo.com/us/en/your-car/{listing}/availability");
    await agent.getByRole("button", { name: "Save address" }).click();
    await expect(agent.getByRole("button", { name: "Save address" })).toBeDisabled();
    expect(sent("PUT", "/turo-sync/agent")).toEqual([{ notes: "Click the day, choose Unavailable, then Save." }, { enabled: true }, { startUrl: "https://turo.com/us/en/your-car/{listing}/availability" }]);
    await agent.getByText("Job 2 · 6 steps").click();
    await expect(agent.getByText("Done: Dec 1 to 4 show as unavailable.")).toBeVisible();
    await shot(page, "turo-after");
    await fits(page);
    expect(errors).toEqual([]);
  });

  test("Turo prices: see what was read, read again, and switch the booking page over to them", async ({ page }) => {
    const { errors, sent, state } = await site(page);
    state.agent.enabled = true;
    await page.goto("/admin/operations?tab=direct-bookings&view=turo");
    const prices = page.locator("[data-turo-prices]");
    await expect(prices.getByRole("heading", { name: /Prices from Turo/ })).toBeVisible({ timeout: 25_000 });
    await expect(prices.getByText("Not in use", { exact: true })).toBeVisible();
    await expect(prices.getByText("While this is off, prices can still be read here so you can check them first.")).toBeVisible();
    await expect(prices.locator("[data-price-counts]")).toContainText("1 of 3"); // the Civic has no Turo link, so it is not counted
    await expect(prices.locator("[data-price-counts]")).toContainText("1 could not be read, 1 with no Turo link");

    // What was read for each car, and why one could not be.
    const yukon = prices.locator("[data-price-car='5']");
    await expect(yukon).toContainText("$150");
    await expect(yukon).toContainText("$120 to $185");
    await expect(yukon).toContainText("Mar 3 (90 days)");
    await expect(yukon).toContainText("3+ days 10%, 7+ days 20%");
    const tesla = prices.locator("[data-price-car='6']");
    await expect(tesla.getByText("Could not be read", { exact: true })).toBeVisible();
    await expect(tesla.getByText("Turo is asking to sign in.")).toBeVisible();
    await expect(prices.locator("[data-price-car='7']").getByText("No Turo link", { exact: true })).toBeVisible();
    await expect(prices.locator("[data-price-car='7']").getByRole("button")).toHaveCount(0);
    await shot(page, "turo-prices");
    if (process.env.DIRECT_BOOKINGS_SCREENSHOT_DIR) await prices.locator("[data-price-cars]").screenshot({ path: `${process.env.DIRECT_BOOKINGS_SCREENSHOT_DIR}/turo-price-cars-${width}.png` });

    // One car, then every car.
    await tesla.getByRole("button", { name: "Read Tesla Model Y prices now" }).click();
    await expect(tesla.getByText("Waiting to be read", { exact: true })).toBeVisible();
    await prices.getByRole("button", { name: "Read prices now", exact: true }).click();
    await expect(prices.getByRole("button", { name: "Cancel the 3 waiting reads" })).toBeVisible();
    expect(sent("POST", "/turo-sync/prices/read")).toEqual([{ carIds: [6] }, {}]);
    await prices.getByRole("button", { name: "Cancel the 3 waiting reads" }).click();
    await expect(prices.getByRole("button", { name: /Cancel the/ })).toHaveCount(0);

    // Settings: an impossible number of days is not sent.
    await prices.getByLabel("Days ahead to read").fill("400");
    await expect(prices.getByText("Choose between 14 and 180 days.")).toBeVisible();
    await prices.getByLabel("Days ahead to read").fill("60");
    await prices.getByLabel("Which cars to read").selectOption("listed");
    await prices.getByLabel("Nightly read starts at").selectOption("2");
    await prices.getByRole("button", { name: "Save", exact: true }).click();
    await prices.getByLabel("Where prices are on our Turo").fill("The price is under each day number.");
    await prices.getByRole("button", { name: "Save notes" }).click();
    await prices.getByRole("button", { name: "Use Turo prices" }).click();
    await expect(prices.getByText("In use", { exact: true })).toBeVisible();
    await expect(prices.getByText("Every night at 2:00 AM every car is read again.")).toBeVisible();
    expect(sent("PUT", "/turo-sync/prices")).toEqual([{ days: 60, scope: "listed", hour: 2 }, { notes: "The price is under each day number." }, { enabled: true }]);
    await shot(page, "turo-prices-on");
    await fits(page);

    // Vehicles > Listings now says where each car's price comes from, and the typed price is the fallback.
    await page.goto("/admin/operations?tab=direct-bookings&view=listings");
    const dialog = page.locator("[data-listings]");
    await expect(dialog.getByText("Turo's prices are in use")).toBeVisible({ timeout: 25_000 });
    await expect(dialog.locator("[data-fleet-car='5'] [data-fleet-turo]")).toHaveText("Turo: $150 today, $120 to $185 over 90 days");
    await expect(dialog.locator("[data-fleet-car='5']").getByText("Fallback price ($)")).toBeVisible();
    await expect(dialog.locator("[data-fleet-car='6'] [data-fleet-turo]")).toHaveText("Turo prices not read yet");
    await shot(page, "vehicles-turo");
    expect(errors).toEqual([]);
  });

  test("Turo prices without the agent: paste a list, see what was saved and what was not, and switch them on", async ({ page }) => {
    const { errors, sent, state } = await site(page);
    state.agent.enabled = false; state.agent.runners = []; // no agent and no office computer
    for (const car of state.prices.cars) car.job = car.carId === 5 ? "pending" : null; // a read nobody will ever do is still in line for the Yukon
    await page.goto("/admin/operations?tab=direct-bookings&view=turo");
    const prices = page.locator("[data-turo-prices]");
    await expect(prices.getByText("The Turo agent is switched off, so it is not reading prices. Import prices instead, or switch the agent on above.")).toBeVisible({ timeout: 25_000 });

    await prices.getByRole("button", { name: "Import prices" }).click();
    const box = page.getByRole("dialog");
    await expect(box.getByRole("heading", { name: "Import prices from Turo" })).toBeVisible();
    await expect(box.getByRole("button", { name: "Import", exact: true })).toBeDisabled();
    await box.getByLabel("Prices to import").fill(["car,date,price", "tsl0006, 2026-12-10, 89.50", "TSL0006\t12/11/2026\t$95", "7,2026-12-10,75", "7,2026-02-31x,75", "7,2026-12-11,3",
      "999,2026-12-10,120", "NOPE123,2026-12-10,120", "a line with no price"].join("\n"));
    await expect(box.locator("[data-import-count]")).toHaveText("7 prices for 4 cars to import. 1 line cannot be read and will be left out.");
    await box.getByRole("button", { name: "Import", exact: true }).click();

    const result = box.locator("[data-import-result]");
    await expect(result.getByRole("status")).toHaveText("Saved 3 prices for 2 cars. 5 lines were not saved.");
    await expect(result.locator("[data-import-saved] li")).toHaveText([/2024 Tesla Model Y \(TSL0006\)\s*2 days, Dec 10, 2026 to Dec 11, 2026/, /2022 Honda Civic \(HND0007\)\s*1 day, Dec 10, 2026/]);
    await expect(result.locator("[data-import-rejected] li")).toHaveText(["Line 9 (a line with no price): needs a car, a date and a price", "7, 2026-02-31x: not a date", "7, 2026-12-11: $3 is not a daily price",
      "999: not a car in the fleet", "NOPE123: no car in the fleet has this plate"]);
    expect(sent("POST", "/turo-sync/prices/import")).toEqual([{ cars: [
      { plate: "tsl0006", prices: [{ date: "2026-12-10", price: "89.50" }, { date: "2026-12-11", price: "95" }] },
      { carId: 7, prices: [{ date: "2026-12-10", price: "75" }, { date: "2026-02-31x", price: "75" }, { date: "2026-12-11", price: "3" }] },
      { carId: 999, prices: [{ date: "2026-12-10", price: "120" }] }, { plate: "NOPE123", prices: [{ date: "2026-12-10", price: "120" }] }] }]);
    await shot(page, "turo-price-import");
    await fits(page);
    await result.getByRole("button", { name: "Done" }).click();
    await expect(box).toHaveCount(0);

    // Imported cars read as imported: the failed Tesla is cleared, and the Civic needs no Turo link.
    const tesla = prices.locator("[data-price-car='6']"), civic = prices.locator("[data-price-car='7']");
    await expect(tesla.getByText("Imported", { exact: true })).toHaveCount(2); // the badge and the "Imported" date
    await expect(tesla).toContainText("$90 to $95");
    await expect(tesla.getByText("Turo is asking to sign in.")).toHaveCount(0);
    await expect(civic.getByText("Imported", { exact: true })).toHaveCount(2);
    await expect(civic.getByText("No Turo link", { exact: true })).toHaveCount(0);
    await expect(prices.locator("[data-price-counts]")).toContainText("3 of 4"); // the Civic now counts too
    await expect(prices.locator("[data-price-car='5']").getByText("Waiting to be read", { exact: true })).toBeVisible(); // the agent's own prices keep their own label

    // Switching the prices on needs no agent; the screen says they must be imported again in time.
    await prices.getByRole("button", { name: "Use Turo prices" }).click();
    await expect(prices.getByText("In use", { exact: true })).toBeVisible();
    await expect(prices.getByText("The agent is switched off, so prices are not re-read at night. Import them again at least every 7 days to keep them in use.")).toBeVisible();
    await expect(prices.getByText(/Every night at/)).toHaveCount(0);
    expect(sent("PUT", "/turo-sync/prices")).toEqual([{ enabled: true }]);
    await shot(page, "turo-prices-imported");
    await fits(page);
    expect(errors).toEqual([]);
  });

  test("a booking: move the pick-up, add extras and correct the renter's details", async ({ page }) => {
    const { errors, sent, state } = await site(page);
    state.booking = detail({ start: "2026-12-10T10:00", end: "2026-12-17T10:00", quote: weekQuote, paidCents: 173584, canChangeDates: true, tripChanges: [], customDelivery: null,
      balance: { owedByRenterCents: 0, owedToRenterCents: 0, paymentLink: null, canPayOnline: true, canRefundOnline: true } }) as any;
    await page.goto("/admin/operations?tab=direct-bookings&booking=7");
    const dialog = page.locator("[data-trip-page='7']");
    await expect(dialog.locator("[data-trip-reference]")).toHaveText("GLA-ABC123", { timeout: 25_000 });

    // Edit trip: the location and extras start as the booking has them, and nothing is priced until something differs.
    await dialog.getByRole("button", { name: "Edit trip" }).click();
    const change = page.locator("[data-change-dates]");
    const location = change.getByLabel("Pick-up and return location");
    await expect(location).toHaveValue("21");
    const save = change.getByRole("button", { name: "Save changes" });
    await expect(save).toBeDisabled();
    await expect(change.getByLabel("Car Seat")).not.toBeChecked();

    // Custom delivery asks for the address before it prices anything.
    await location.selectOption("23");
    await expect(change.getByRole("alert")).toHaveText("Type the full address where the car should be delivered.");
    await expect(save).toBeDisabled();
    expect(sent("POST", "/7/dates/preview")).toEqual([]);

    // The airport and two car seats, on the same dates.
    await location.selectOption("22");
    await change.getByLabel("Car Seat", { exact: false }).first().check();
    await change.getByLabel("Car Seat quantity").selectOption("2");
    const preview = change.locator("[data-dates-preview]");
    await expect(preview.getByRole("row", { name: /Location/ })).toContainText("SLC Airport, 776 N Terminal Dr");
    await expect(preview.getByRole("row", { name: /Delivery fee/ })).toContainText("$50.00");
    await expect(preview.getByRole("row", { name: /Extras/ })).toContainText("Car Seat x2");
    await expect(preview.getByRole("row", { name: /Trip total/ })).toContainText("$1,085.04");
    await expect(preview.locator("[data-dates-difference]")).toContainText("+$349.20");
    await expect(preview.locator("[data-dates-settlement]")).toContainText("The renter will owe $349.20.");
    await expect(preview).toContainText("The dates stay the same, so nothing changes on Turo.");
    await shot(page, "booking-edit-trip");
    await fits(page);
    await save.click();
    await expect(change).toHaveCount(0);
    expect(sent("POST", "/7/dates")).toEqual([{ start: "2026-12-10T10:00", end: "2026-12-17T10:00", locationId: 22, extras: [{ id: 3, quantity: 2 }], version: 4, expectedTotalCents: 108504 }]);

    // Back on the booking: the new place, what changed in the history, and what the renter owes.
    await expect(dialog.locator("[data-trip-places]")).toContainText("SLC Airport, 776 N Terminal Dr");
    const changes = dialog.locator("[data-trip-changes]");
    await expect(changes.locator("[data-trip-change]")).toContainText("Pick-up and return location: SLC Airport, 776 N Terminal Dr (was GLA lot).");
    await expect(changes.locator("[data-trip-change]")).toContainText("Extras: Car Seat x2 (was none).");
    await expect(changes.locator("[data-balance=owes]")).toContainText("The renter owes $349.20 for the change to the trip.");
    // Opening the editor again shows the trip as it now is.
    await dialog.getByRole("button", { name: "Edit trip" }).click();
    await expect(change.getByLabel("Pick-up and return location")).toHaveValue("22");
    await expect(change.getByLabel("Car Seat quantity")).toHaveValue("2");
    await change.getByRole("button", { name: "Keep it as it is" }).click();

    // The renter's email was typed wrong: staff correct it, and are told the agreement has to be signed again.
    await dialog.locator("[data-trip-renter]").getByRole("button", { name: "Edit renter details" }).click();
    const renter = page.locator("[data-edit-renter]");
    await expect(renter.getByLabel("Email")).toHaveValue("kelsey@example.test");
    const saveRenter = renter.getByRole("button", { name: "Save renter details" });
    await expect(saveRenter).toBeDisabled();
    await expect(renter.locator("[data-renter-signing]")).toContainText("they have to sign it again from their booking link");
    await renter.getByLabel("Email").fill("kelsey.reid");
    await expect(renter.getByRole("alert")).toHaveText("Type a full email address, like name@example.com.");
    await expect(saveRenter).toBeDisabled();
    await renter.getByLabel("Email").fill("kelsey.reid@example.test");
    await renter.getByLabel("Phone").fill("801-555-0199");
    await shot(page, "booking-edit-renter");
    await fits(page);
    await saveRenter.click();
    await expect(renter).toHaveCount(0);
    expect(sent("PUT", "/7/renter")).toEqual([{ email: "kelsey.reid@example.test", phone: "801-555-0199", version: 5 }]);
    await expect(dialog.locator("[data-trip-renter]")).toContainText("kelsey.reid@example.test");
    await expect(dialog.locator("[data-trip-renter]")).toContainText("801-555-0199");
    await expect(page.getByText("The renter has to sign the agreement again.", { exact: false }).first()).toBeVisible();
    await fits(page);
    expect(errors).toEqual([]);
  });

  test("a booking: move it to another car and see the new price first", async ({ page }) => {
    const { errors, sent, state } = await site(page);
    state.canChangeCar = true;
    state.booking = detail({ start: "2026-12-10T10:00", end: "2026-12-17T10:00", quote: weekQuote, paidCents: 173584, canChangeDates: true, canChangeCar: true, tripChanges: [], customDelivery: null,
      balance: { owedByRenterCents: 0, owedToRenterCents: 0, paymentLink: null, canPayOnline: true, canRefundOnline: true } }) as any;
    await page.goto("/admin/operations?tab=direct-bookings&booking=7");
    const dialog = page.locator("[data-trip-page='7']");
    await expect(dialog.locator("[data-trip-reference]")).toHaveText("GLA-ABC123", { timeout: 25_000 });
    await dialog.getByRole("button", { name: "Edit trip" }).click();
    const change = page.locator("[data-change-dates]"), car = change.getByLabel("Vehicle"), save = change.getByRole("button", { name: "Save changes" });
    // The booked car is the one selected, and marked as such.
    await expect(car).toHaveValue("5");
    await expect(car.locator("option:checked")).toHaveText("2023 GMC Yukon XL · RVW1809 (booked)");
    await expect(change.getByText("Change the dates, the vehicle, the pick-up location or the extras to see the new price.")).toBeVisible();
    await expect(save).toBeDisabled();

    // The Escalade: its own pick-up locations load, the same place is picked on it, and the whole trip is re-priced.
    await car.selectOption("6");
    const location = change.getByLabel("Pick-up and return location");
    await expect(location).toHaveValue("31");
    await expect(location.locator("option")).toHaveText(["GLA lot (no fee)", "SLC Airport, 776 N Terminal Dr ($60.00)"]);
    const preview = change.locator("[data-dates-preview]");
    await expect(preview.getByRole("row", { name: /Vehicle/ })).toContainText("2024 Cadillac Escalade");
    await expect(preview.getByRole("row", { name: /^Rental/ })).toContainText("$1,050.00");
    await expect(preview.getByRole("row", { name: /Trip total/ })).toContainText("$1,103.76");
    await expect(preview.locator("[data-dates-difference]")).toContainText("+$367.92");
    await expect(preview).toContainText("The whole trip is priced at the 2024 Cadillac Escalade's prices for today");
    await expect(preview).toContainText("Turo jobs are added to reopen the 2023 GMC Yukon XL's days and close the trip's days on the 2024 Cadillac Escalade.");
    await expect(preview).toContainText('written on it under "Replacement vehicle"');
    expect(sent("POST", "/7/dates/preview")).toEqual([{ start: "2026-12-10T10:00", end: "2026-12-17T10:00", carId: 6, locationId: 31 }]);
    await shot(page, "booking-move-car");
    await fits(page);

    // Back to the booked car: nothing to save again, and the location is the booking's own.
    await car.selectOption("5");
    await expect(location).toHaveValue("21");
    await expect(save).toBeDisabled();

    await car.selectOption("6");
    await expect(location).toHaveValue("31");
    await expect(save).toBeEnabled();
    await save.click();
    await expect(change).toHaveCount(0);
    expect(sent("POST", "/7/dates")).toEqual([{ start: "2026-12-10T10:00", end: "2026-12-17T10:00", carId: 6, locationId: 31, version: 4, expectedTotalCents: 110376 }]);
    await expect(dialog.getByRole("heading", { name: "Cadillac Escalade 2024" })).toBeVisible();
    await expect(page.getByText("Moved to the 2024 Cadillac Escalade", { exact: true }).first()).toBeVisible();
    const changes = dialog.locator("[data-trip-changes]");
    await expect(changes.locator("[data-trip-change]")).toContainText("Vehicle: 2024 Cadillac Escalade (was 2023 GMC Yukon XL).");
    await expect(changes.locator("[data-balance=owes]")).toContainText("The renter owes $367.92 for the change to the trip.");
    await fits(page);
    expect(errors).toEqual([]);
  });

  test("a booking: approve the change a renter asked for, or decline it with a reason", async ({ page }) => {
    const { errors, sent, state } = await site(page);
    const asked = () => detail({ start: "2026-12-10T10:00", end: "2026-12-17T10:00", quote: weekQuote, paidCents: 173584, canRefundOnline: true, canChangeDates: true, tripChanges: [], changeRequest: renterRequest(),
      balance: { owedByRenterCents: 0, owedToRenterCents: 0, paymentLink: null, canPayOnline: true, canRefundOnline: true } }) as any;
    state.booking = asked();
    await page.goto("/admin/operations?tab=direct-bookings&booking=7");
    const dialog = page.locator("[data-trip-page='7']");
    await expect(dialog.locator("[data-trip-reference]")).toHaveText("GLA-ABC123", { timeout: 25_000 });

    // The request sits on the booking with what approving it would do. Nothing has changed yet.
    const request = dialog.locator("[data-change-request]");
    await expect(request.getByRole("heading", { name: "The renter asked to change this trip" })).toBeVisible();
    await expect(request).toContainText("Nothing has changed yet");
    await expect(request.locator("[data-request-note]")).toHaveText("Their note: My flight home moved to the 15th.");
    await expect(request.getByRole("row", { name: /Return/ })).toContainText("Tue, Dec 15 at 10:00 AM");
    await expect(request.getByRole("row", { name: /Trip total/ })).toContainText("$637.30");
    await expect(request.locator("[data-dates-difference]")).toContainText("−$98.54");
    await expect(request.locator("[data-dates-settlement]")).toHaveText('The renter will be owed $98.54 back. After approving, use "Refund difference" to return it to their card.');
    await shot(page, "booking-change-request");
    await fits(page);

    // Declining asks why first, and emails the renter the reason.
    await request.getByRole("button", { name: "Decline" }).click();
    await request.getByLabel("Why it cannot be made (emailed to the renter)").fill("The car is booked again on the 15th.");
    await request.getByRole("button", { name: "Back" }).click();
    await request.getByRole("button", { name: "Decline" }).click();
    await expect(request.getByLabel("Why it cannot be made (emailed to the renter)")).toHaveValue("The car is booked again on the 15th.");
    await request.getByRole("button", { name: "Decline and email the renter" }).click();
    await expect(request).toHaveCount(0);
    expect(sent("POST", "/7/change-request/decline")).toEqual([{ requestId: 41, reason: "The car is booked again on the 15th." }]);
    await expect(page.getByText("Change declined", { exact: true }).first()).toBeVisible();
    await expect(dialog.locator("[data-trip-changes]")).toHaveCount(0); // the booking is as it was

    // The renter asks again; this time it is approved, and the trip changes as if staff had edited it.
    state.booking = asked();
    await page.reload();
    await expect(request.getByRole("heading", { name: "The renter asked to change this trip" })).toBeVisible({ timeout: 25_000 });
    await request.getByRole("button", { name: "Approve change" }).click();
    await expect(request).toHaveCount(0);
    expect(sent("POST", "/7/change-request/approve")).toEqual([{ version: 4, requestId: 41, expectedTotalCents: 63730 }]);
    await expect(page.getByText("Change approved", { exact: true }).first()).toBeVisible();
    const changes = dialog.locator("[data-trip-changes]");
    await expect(changes.locator("[data-trip-change]")).toContainText("Asked for by the renter.");
    await expect(changes.locator("[data-balance=owed]")).toContainText("The renter is owed $98.54 back for the change to the trip.");

    // A request that can no longer be made as asked says so, and can only be declined.
    state.booking = detail({ canChangeDates: true, tripChanges: [], changeRequest: renterRequest({ change: null, problem: "This can no longer be made as it was asked: Nothing was changed. Pick new dates, another pick-up location or different extras. Decline it, and make the change yourself with Edit trip if it is still wanted." }) }) as any;
    await page.reload();
    await expect(request.getByRole("alert")).toContainText("This can no longer be made as it was asked", { timeout: 25_000 });
    await expect(request.getByRole("button", { name: "Approve change" })).toBeDisabled();
    await expect(request.getByRole("button", { name: "Decline" })).toBeEnabled();
    await fits(page);
    expect(errors).toEqual([]);
  });

  test("a booking: change the dates, see the price and discount before and after, and refund the difference", async ({ page }) => {
    const { errors, sent, state } = await site(page);
    state.booking = detail({ start: "2026-12-10T10:00", end: "2026-12-17T10:00", quote: weekQuote, paidCents: 173584, canRefundOnline: true, canChangeDates: true, tripChanges: [],
      balance: { owedByRenterCents: 0, owedToRenterCents: 0, paymentLink: null, canPayOnline: true, canRefundOnline: true } }) as any;
    await page.goto("/admin/operations?tab=direct-bookings&booking=7");
    const dialog = page.locator("[data-trip-page='7']");
    await expect(dialog.locator("[data-trip-reference]")).toHaveText("GLA-ABC123", { timeout: 25_000 });
    // Staff see the same rule the renter saw, under the discount line.
    await expect(dialog.locator("[data-discount-rule]")).toHaveText(WEEKLY_RULE);
    await dialog.getByRole("button", { name: "Edit trip" }).click();
    const change = page.locator("[data-change-dates]");
    await expect(change.getByText("Change the dates, the pick-up location or the extras to see the new price.")).toBeVisible();
    const save = change.getByRole("button", { name: "Save changes" });
    await expect(save).toBeDisabled();

    // Added days the car is not free for: the reason is shown and nothing can be saved.
    await change.getByLabel("New return date").fill("2026-12-19");
    await expect(change.getByRole("alert")).toContainText("The car is not free for the added days: it has a Turo trip");
    await expect(save).toBeDisabled();

    // A shorter trip: the weekly discount goes, the 3-day one applies, and the difference is owed back.
    await change.getByLabel("New return date").fill("2026-12-15");
    const preview = change.locator("[data-dates-preview]");
    await expect(preview.getByRole("row", { name: /Length discount/ })).toContainText("Weekly discount (20% off)");
    await expect(preview.getByRole("row", { name: /Length discount/ })).toContainText("3+ day discount (3% off)");
    await expect(preview.getByRole("row", { name: /Trip total/ })).toContainText("$735.84");
    await expect(preview.getByRole("row", { name: /Trip total/ })).toContainText("$637.30");
    await expect(preview.locator("[data-dates-difference]")).toContainText("−$98.54");
    await expect(preview.locator("[data-dates-discount]")).toHaveText("The trip is now 5 days, so the Weekly discount (20% off) no longer applies. The 3+ day discount (3% off) applies to the whole trip instead.");
    await expect(preview.locator("[data-dates-settlement]")).toContainText("The renter will be owed $98.54 back.");
    await expect(preview).toContainText("no new signature is needed");
    await shot(page, "booking-change-dates");
    await fits(page);
    expect(sent("POST", "/7/dates")).toEqual([]); // looking saves nothing
    await save.click();
    await expect(change).toHaveCount(0);
    expect(sent("POST", "/7/dates")).toEqual([{ start: "2026-12-10T10:00", end: "2026-12-15T10:00", version: 4, expectedTotalCents: 63730 }]);

    // Back on the booking: the new price, the change in the history, the Turo job, and the money to return.
    await expect(dialog.locator("[data-discount-rule]")).toHaveText(THREE_DAY_RULE);
    const changes = dialog.locator("[data-trip-changes]");
    await expect(changes.locator("[data-trip-change]")).toContainText("(7 days, $735.84)");
    await expect(changes.locator("[data-trip-change]")).toContainText("(5 days, $637.30)");
    await expect(changes.locator("[data-trip-change]")).toContainText("by Andy Zhang");
    await expect(dialog.locator("[data-booking-turo]")).toContainText("Reopen these dates on Turo");
    await expect(changes.locator("[data-balance=owed]")).toContainText("The renter is owed $98.54 back for the change to the trip.");
    await changes.getByRole("button", { name: "Refund difference" }).click();
    await shot(page, "booking-dates-changed");
    await changes.getByRole("button", { name: "Send $98.54 back to their card" }).click();
    await expect(changes.locator("[data-balance=owed]")).toHaveCount(0);
    expect(sent("POST", "/7/refund")).toEqual([{ amountCents: 9854, tripChange: true, version: 5 }]);
    await expect(dialog.locator("[data-email-list]").getByText("Dates changed", { exact: true })).toBeVisible();
    await fits(page);
    expect(errors).toEqual([]);
  });

  test("agreement terms: what the new version changed, and a prompt when edited terms lack the new paragraph", async ({ page }) => {
    const { errors, sent } = await site(page);
    await page.goto("/admin/operations?tab=direct-bookings");
    await page.locator("[data-host-menu]").getByRole("button", { name: "Agreement terms" }).click({ timeout: 25_000 });
    await expect(page).toHaveURL(/view=terms/);
    const dialog = page.locator("[data-terms]");
    await expect(dialog.locator("[data-terms-changes]")).toContainText("Standard terms V16.0 · December 2026: what changed");
    await expect(dialog.locator("[data-terms-changes]")).toContainText("new paragraph on length-of-trip discounts");
    const missing = dialog.locator("[data-terms-missing-clause]");
    await expect(missing).toContainText("do not have the new paragraph on length-of-trip discounts");
    await missing.getByRole("button", { name: "Add the paragraph to the Charges section" }).click();
    await expect(missing).toHaveCount(0);
    await shot(page, "terms-changes");
    await dialog.getByRole("button", { name: "Save terms" }).click();
    // The paragraph lands at the end of section 8, before section 9.
    await expect.poll(() => sent("PUT", "/terms")).toEqual([{ terms: "## 8. Charges\n\nAll charges are subject to final audit.\n\nLength-of-trip discounts are based on the number of rental days.\n\n## 9. Other\n\nEdited by the office." }]);
    expect(errors).toEqual([]);
  });

  test("a booking: rejecting insurance asks why, and emails are listed, previewed and sent", async ({ page }) => {
    const { errors, sent } = await site(page);
    await page.goto("/admin/direct-rentals?booking=7"); // the old address still opens the booking
    await expect(page).toHaveURL(/\/admin\/operations\?.*tab=direct-bookings/);
    const dialog = page.locator("[data-trip-page='7']");
    await expect(dialog.locator("[data-trip-reference]")).toHaveText("GLA-ABC123", { timeout: 25_000 });
    await expect(dialog.locator("[data-booking-turo]")).toContainText("Close these dates on Turo: not done yet, waiting 22 min");
    // Both insurance proofs are one click away for staff to check.
    await expect(dialog.getByTestId("link-own-insurance-proof")).toHaveAttribute("href", /card\.jpg/);
    await expect(dialog.getByTestId("link-bonzah-proof")).toHaveAttribute("href", /bonzah\.png/);
    // Staff are told what to check now that renters buy on GLA's own Bonzah page, in their own name.
    await expect(dialog.locator("[data-bonzah-check]")).toHaveText("Check it is in the renter's name and covers the trip dates. The order is also in the Bonzah partner portal.");
    await expect(dialog.getByText("State Farm · P-123")).toBeVisible();
    await expect(dialog.getByText("Policy BZ-77")).toBeVisible();

    await dialog.getByLabel("Insurance check").selectOption("failed");
    const why = dialog.locator("[data-reject-reason]");
    await shot(page, "booking-reject");
    await expect(why.getByRole("button", { name: "Reject and email the renter" })).toBeDisabled();
    expect(sent("PATCH", "/7")).toEqual([]); // nothing is saved, and nobody emailed, until a reason is given
    await why.getByRole("textbox").fill("The Bonzah policy is not in the renter's name.");
    await why.getByRole("button", { name: "Reject and email the renter" }).click();
    await expect(why).toHaveCount(0);
    expect(sent("PATCH", "/7")).toEqual([{ insuranceStatus: "failed", staffNotes: "Called the renter.\nThe Bonzah policy is not in the renter's name.", version: 4 }]);

    const emails = dialog.locator("[data-email-list]");
    await expect(emails.getByText("Booking confirmation")).toBeVisible();
    await expect(emails.getByText("Not sent")).toBeVisible(); // the failed staff email is on the record too
    const send = dialog.getByRole("button", { name: "Send email" });
    await dialog.getByLabel("Subject").fill("Gate code");
    await dialog.getByLabel("Message", { exact: true }).fill("The gate code is 4411.");
    await expect(send).toBeDisabled(); // preview first
    await dialog.getByRole("button", { name: "Preview" }).click();
    await expect(dialog.locator("[data-email-preview]")).toContainText("Gate code (GLA-ABC123)");
    await shot(page, "booking-emails");
    await send.click();
    await expect(emails.getByText("Message from staff")).toBeVisible();
    await expect(emails.getByText("by Andy Zhang")).toBeVisible();
    expect(sent("POST", "/7/emails")).toEqual([{ kind: "message", subject: "Gate code", body: "The gate code is 4411." }]);
    await fits(page);
    expect(errors).toEqual([]);
  });
  test("calendar: a row for each car, a column for each day with its price, and bars for what holds the car", async ({ page }) => {
    const { errors } = await site(page);
    await page.goto("/admin/operations?tab=direct-bookings&view=calendar");
    const grid = page.locator("[data-calendar-grid]");
    await expect(grid.locator("[data-calendar-car]")).toHaveCount(3, { timeout: 25_000 });
    // Today is marked and is the first day on screen; each column says its weekday and date.
    const today = grid.locator("[data-today]");
    await expect(today).toHaveAttribute("data-day-head", "2026-12-09");
    await expect(today).toContainText("Wed");
    await expect(today).toBeInViewport();
    await expect(grid.locator("[data-calendar-car='5']")).toContainText("GMC Yukon XL 2023");
    await expect(grid.locator("[data-calendar-car='5']")).toContainText("RVW1809");
    await expect(grid.locator("[data-calendar-car='8']")).toContainText("not offered");
    // Weekends are shaded differently from weekdays.
    const tint = (day: string) => grid.locator(`[data-day-head='${day}']`).evaluate(el => getComputedStyle(el).backgroundColor);
    expect(await tint("2026-12-12")).not.toBe(await tint("2026-12-10"));
    expect(await tint("2026-12-09")).not.toBe(await tint("2026-12-10"));

    // Bars: direct in the brand gold, Turo in a second color, block-offs and maintenance in grey.
    const bar = (kind: string) => grid.locator(`[data-bar='${kind}']`);
    await expect(bar("direct")).toHaveText("Kelsey Reid · GLA-ABC123");
    await expect(bar("turo")).toHaveText("Sam Guest · Turo");
    await expect(bar("block")).toHaveText("Blocked off");
    await expect(bar("maintenance")).toHaveText("Maintenance");
    const color = (kind: string) => bar(kind).evaluate(el => getComputedStyle(el).backgroundColor);
    const [gold, blue, grey, grey2] = [await color("direct"), await color("turo"), await color("block"), await color("maintenance")];
    expect(new Set([gold, blue, grey]).size).toBe(3);
    expect(grey2).toBe(grey);
    // A three-day trip is drawn about three days wide.
    expect(Math.round((await bar("direct").boundingBox())!.width / 56)).toBe(3);
    await shot(page, "calendar");
    await fits(page);

    // A price cell says where the price comes from.
    const detail = page.locator("[data-calendar-detail]");
    await grid.getByRole("button", { name: "GMC Yukon XL 2023, Wed Dec 9: $150" }).click({ position: { x: 28, y: 8 } });
    await expect(detail).toContainText("Wednesday, December 9, 2026: $150.00");
    await expect(detail.locator("[data-price-source]")).toContainText("Turo's price for this day, brought in Dec 4");
    await grid.getByRole("button", { name: "Tesla Model Y 2024, Wed Dec 9: $90" }).click({ position: { x: 28, y: 8 } });
    await expect(detail.locator("[data-price-source]")).toHaveText("The car's typed daily price ($90.00). There is no fresh Turo price for this day.");
    await grid.getByRole("button", { name: "Ford Bronco 2021, Wed Dec 9: no price" }).click({ position: { x: 28, y: 8 } });
    await expect(detail.locator("[data-price-source]")).toContainText("No price. Renters cannot book this car for this day");
    await shot(page, "calendar-price");
    // A Turo trip shows who and when, with a link to it on Turo.
    await bar("turo").click();
    await expect(detail).toContainText("Turo trip: Sam Guest");
    await expect(detail.getByRole("link", { name: /Open Turo trip 62485497/ })).toHaveAttribute("href", "https://turo.com/reservation/62485497/details");
    await detail.getByRole("button", { name: "Close" }).click();
    await expect(detail).toHaveCount(0);

    // The car column stays put while the days scroll sideways.
    const carCell = grid.locator("[data-calendar-car='5'] > div").first(), before = (await carCell.boundingBox())!.x;
    await grid.evaluate(el => { el.scrollLeft += 56 * 20; });
    await expect(grid.locator("[data-day-head='2026-12-29']")).toBeInViewport();
    expect(Math.round((await carCell.boundingBox())!.x)).toBe(Math.round(before));
    await expect(carCell).toBeInViewport();

    // Month by month, and a year ahead without leaving the page.
    const month = page.getByLabel("Month", { exact: true });
    await page.getByRole("button", { name: "Next month" }).click();
    await expect(month).toHaveValue("2027-01");
    await expect(grid.locator("[data-day-head='2027-01-01']")).toBeInViewport();
    await month.fill("2027-12");
    await expect(grid.locator("[data-day-head='2027-12-01']")).toBeInViewport();
    await expect(grid.getByRole("button", { name: "GMC Yukon XL 2023, Wed Dec 1: $150" })).toBeVisible(); // prices a year out
    await page.getByRole("button", { name: "Previous month" }).click();
    await expect(month).toHaveValue("2027-11");
    await page.getByRole("button", { name: "Today" }).click();
    await expect(today).toBeInViewport();

    // Search and filters.
    await page.getByLabel("Search the calendar").fill("tsl0006");
    await expect(grid.locator("[data-calendar-car]")).toHaveCount(1);
    await page.getByLabel("Search the calendar").fill("");
    await page.getByLabel("Show", { exact: true }).selectOption("turo");
    await expect(bar("direct")).toHaveCount(0);
    await expect(bar("turo")).toHaveCount(1);
    await page.getByLabel("Show", { exact: true }).selectOption("");
    await page.getByLabel("Booking status").selectOption("active");
    await expect(bar("direct")).toHaveCount(0);
    await page.getByLabel("Booking status").selectOption("confirmed");
    await page.getByLabel("Vehicle").selectOption("5");
    await expect(grid.locator("[data-calendar-car]")).toHaveCount(1);

    // A direct booking's bar opens the trip as a page; Back returns to the calendar.
    await bar("direct").click();
    await expect(page).toHaveURL(/booking=7/);
    const trip = page.locator("[data-trip-page='7']");
    await expect(trip.locator("[data-trip-reference]")).toHaveText("GLA-ABC123");
    await trip.getByRole("button", { name: "Back to Calendar" }).click();
    await expect(grid).toBeVisible();
    await fits(page);
    expect(errors).toEqual([]);
  });

  test("the trip page: car and dates, renter, places, money, checks and marking a test booking", async ({ page }) => {
    const { errors, sent } = await site(page);
    await page.goto("/admin/operations?tab=direct-bookings&booking=7");
    const trip = page.locator("[data-trip-page='7']");
    await expect(trip.locator("[data-trip-reference]")).toHaveText("GLA-ABC123", { timeout: 25_000 });
    await expect(page.getByRole("dialog")).toHaveCount(0); // a page, not a pop-up
    await expect(trip.getByRole("heading", { name: "GMC Yukon XL 2023" })).toBeVisible();
    await expect(trip.locator("header")).toContainText("RVW1809");
    await expect(trip.locator("header")).toContainText("Thu, Dec 10 at 10:00 AM");
    await expect(trip.locator("header")).toContainText("Sun, Dec 13 at 10:00 AM");
    const renter = trip.locator("[data-trip-renter]");
    await expect(renter.getByRole("link", { name: "801-555-0100" })).toHaveAttribute("href", "tel:801-555-0100");
    await expect(renter.getByRole("link", { name: "kelsey@example.test" })).toHaveAttribute("href", "mailto:kelsey@example.test");
    await expect(trip.locator("[data-trip-places]")).toContainText("GLA lot");
    await expect(trip.locator("[data-trip-places] [data-delivery-miles]")).toHaveText("Custom delivery: 12.4 miles from the car's home location in a straight line (the limit is 15).");
    await expect(trip.locator("[data-trip-money]")).toContainText("Paid so far");
    await expect(trip.locator("[data-trip-money]")).toContainText("$1,300.00");
    // Staff never see the stored codes.
    await expect(trip.getByLabel("Insurance check")).toHaveValue("needs_review");
    await expect(trip.getByLabel("Insurance check").locator("option:checked")).toHaveText("To be checked");
    await expect(trip.locator("[data-trip-checks]")).not.toContainText(/needs_review|bonzah_proof/);
    await expect(trip.locator("[data-trip-agreement]")).toContainText("Signed by Kelsey Reid");
    await expect(trip.locator("[data-trip-messages] [data-email-list]").getByText("Booking confirmation")).toBeVisible();
    await expect(trip.locator("[data-booking-turo]")).toContainText("Close these dates on Turo");
    const actions = trip.locator("[data-trip-actions]");
    for (const name of ["Mark picked up", "Cancel booking", "Agreement PDF", "Copy renter link", "Mark as test"]) await expect(actions.getByRole(name === "Agreement PDF" ? "link" : "button", { name })).toBeVisible();
    await shot(page, "trip");
    await fits(page);

    // Marking it a test says so on the page; taking the mark off puts it back.
    await actions.getByRole("button", { name: "Mark as test" }).click();
    await expect(trip.locator("header [data-test-booking]")).toHaveText("Test");
    await expect(trip.locator("[data-trip-test-note]")).toContainText("left out of income");
    await actions.getByRole("button", { name: "Not a test" }).click();
    await expect(trip.locator("[data-test-booking]")).toHaveCount(0);
    await actions.getByRole("button", { name: "Mark picked up" }).click();
    await expect(actions.getByRole("button", { name: "Mark returned" })).toBeVisible();
    expect(sent("PATCH", "/7")).toEqual([{ isTest: true, version: 4 }, { isTest: false, version: 5 }, { status: "active", version: 6 }]);
    await trip.getByRole("button", { name: "Back to Booked" }).click();
    await expect(page.locator("[data-booked]")).toBeVisible();
    await expect(page).not.toHaveURL(/booking=/);
    expect(errors).toEqual([]);
  });

  test("a request with a Turo trip in the way: the page says so, confirming is refused with the reason, and it confirms once handled", async ({ page }) => {
    const { errors, sent, state } = await site(page);
    state.booking = { ...state.booking, status: "requested" } as any;
    state.bookingConflicts = state.conflicts; // the same double booking the Turo sync screen lists
    await page.goto("/admin/operations?tab=direct-bookings&booking=7");
    const trip = page.locator("[data-trip-page='7']");
    await expect(trip.locator("[data-trip-reference]")).toHaveText("GLA-ABC123", { timeout: 25_000 });
    // The booking's own page names the Turo trip, and says nothing was cancelled.
    const notice = trip.locator("[data-trip-turo-conflict='62485497']");
    await expect(notice).toHaveAttribute("role", "alert");
    await expect(notice).toContainText("Double booking with a Turo trip");
    await expect(notice).toContainText("Turo trip 62485497 (Sam Guest) has this car from Fri, Dec 11 at 10:00 AM to Mon, Dec 14 at 10:00 AM, the same time as this booking. Neither booking was cancelled. Move one of them, then mark it handled under Turo sync.");
    await expect(notice.getByRole("link", { name: "Open Turo trip" })).toHaveAttribute("href", "https://turo.com/reservation/62485497/details");
    await shot(page, "trip-turo-conflict");

    // Confirming is refused, in words staff can act on, and the booking stays a request.
    await trip.getByRole("button", { name: "Confirm booking" }).click();
    await expect(page.getByText(/Not confirmed: Turo trip 62485497 \(Sam Guest\) has this car from Fri, Dec 11 at 10:00 AM/).first()).toBeVisible();
    await expect(trip.getByRole("button", { name: "Confirm booking" })).toBeVisible();
    expect(state.booking.status).toBe("requested");

    // One click to the Turo sync screen, where the double booking is marked handled.
    await notice.getByRole("button", { name: "Open Turo sync" }).click();
    await expect(page).toHaveURL(/view=turo/);
    const conflict = page.locator("[data-turo-conflict='62485497']");
    await conflict.getByRole("button", { name: "Mark handled" }).click();
    await conflict.getByLabel("What was done").fill("Moved the Turo guest to the Tahoe.");
    await conflict.getByRole("button", { name: "Save" }).click();
    await expect(conflict.getByText("Handled", { exact: true })).toBeVisible();

    // Back on the booking: the notice is quiet, and the request can now be confirmed.
    await conflict.getByRole("button", { name: "Open direct rental" }).click();
    await expect(notice).toContainText("handled by Andy Zhang");
    await expect(notice).toContainText("Note: Moved the Turo guest to the Tahoe.");
    await expect(notice).not.toHaveAttribute("role", "alert");
    await trip.getByRole("button", { name: "Confirm booking" }).click();
    await expect(trip.getByRole("button", { name: "Mark picked up" })).toBeVisible();
    expect(sent("PATCH", "/7").map(b => b.status)).toEqual(["confirmed", "confirmed"]);
    expect(errors).toEqual([]);
  });

  test("inbox messages, earnings and transaction history leave test bookings out unless asked", async ({ page }) => {
    const { errors, calls } = await site(page);
    await page.goto("/admin/operations?tab=direct-bookings&view=messages");
    const messages = page.locator("[data-messages]");
    await expect(messages.locator("[data-message-list] > li")).toHaveCount(2, { timeout: 25_000 });
    await expect(messages.locator("[data-message-list] > li").first()).toContainText("Kelsey Reid · GLA-ABC123 · 2023 GMC Yukon XL");
    await messages.getByLabel("Which messages").selectOption("failed");
    await expect(messages.locator("[data-message-list] > li")).toHaveCount(1);
    await messages.getByText("New direct rental GLA-ABC123").click();
    await expect(messages.getByText("Could not be sent: SMTP down")).toBeVisible();
    await shot(page, "messages");
    await fits(page);
    await messages.getByRole("button", { name: "Open trip GLA-ABC123" }).click();
    await expect(page.locator("[data-trip-page='7']")).toBeVisible();
    await page.locator("[data-trip-back]").click();

    const menu = page.locator("[data-host-menu]");
    await menu.getByRole("button", { name: "Earnings" }).click();
    const earnings = page.locator("[data-earnings]");
    await expect(earnings.locator("[data-earnings-note]")).toContainText("2 trips in 2026. 1 test booking is left out.");
    await expect(earnings.locator("[data-earnings-summary]")).toContainText("$860.00");
    await expect(earnings.locator("[data-earnings-summary]")).toContainText("$1,000.00"); // deposits still held: 2,000 taken, 1,000 returned
    const december = earnings.getByRole("row", { name: /^December/ });
    for (const text of ["$860.00", "$40.00", "$120.00", "$175.84", "$2,000.00", "$1,000.00", "$98.54"]) await expect(december).toContainText(text);
    await expect(earnings.getByRole("row", { name: /^2023 GMC Yukon XL/ })).toContainText("$860.00");
    await expect(earnings.getByRole("columnheader", { name: "Fees collected" }).first()).toBeVisible();
    await shot(page, "earnings");
    await fits(page);
    await earnings.getByLabel("Year").selectOption("2025");
    await expect(earnings.locator("[data-earnings-note]")).toContainText("in 2025");

    await menu.getByRole("button", { name: "Transaction history" }).click();
    const money = page.locator("[data-transactions]");
    await expect(money.locator("[data-transaction-list] > li")).toHaveCount(3);
    await expect(money.locator("[data-transactions-sum]")).toHaveText("Shown: $3,035.84 in, $98.54 back.");
    await expect(money.locator("[data-transaction-list] > li").first()).toContainText("Refund for the change of dates");
    await expect(money.locator("[data-transaction-list] > li").first()).toContainText("−$98.54");
    await expect(money.locator("[data-transaction-list] > li").last()).toContainText("Outside the website");
    await money.getByLabel("Show test bookings").check();
    await expect(money.locator("[data-transaction-list] > li")).toHaveCount(4);
    await money.getByLabel("Which transactions").selectOption("refund");
    await expect(money.locator("[data-transaction-list] > li")).toHaveCount(1);
    await shot(page, "transactions");
    await fits(page);
    // Only reading: nothing on these screens changes a booking.
    expect(calls.filter(c => c.method !== "GET")).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("price discounts: a percent off every vehicle, a bigger one on one vehicle, and the calendar shows what renters pay", async ({ page }) => {
    const { errors, sent } = await site(page);
    await page.goto("/admin/operations?tab=direct-bookings&view=listings");
    const listings = page.locator("[data-listings]"), every = listings.locator("[data-every-vehicle-discount]"), yukon = listings.locator("[data-fleet-car='5']");
    // Nothing is discounted until someone types a percent.
    await expect(every.locator("[data-every-vehicle-discount-now]")).toHaveText("No discount on every vehicle now.", { timeout: 25_000 });
    await expect(every.getByRole("button", { name: "Save" })).toBeDisabled();
    await expect(listings.locator("[data-fleet-discount]")).toHaveCount(0);

    // Every vehicle: 10% off.
    await every.getByLabel("Discount on every vehicle, percent").fill("10");
    await every.getByRole("button", { name: "Save" }).click();
    await expect(every.locator("[data-every-vehicle-discount-now]")).toHaveText("Every vehicle is 10% off now.");
    expect(sent("PUT", "/price-discount")).toEqual([{ allPercent: 10 }]);
    await expect(yukon.locator("[data-fleet-discount]")).toHaveText("10% off now, from the discount on every vehicle: $90.00 a day instead of $100.00");
    await shot(page, "price-discount-every-vehicle");

    // One vehicle: 25% off. It gets the bigger of the two, not 35%.
    await yukon.getByLabel("GMC Yukon XL price discount").fill("25");
    await yukon.getByRole("button", { name: "Save" }).click();
    await expect(yukon.locator("[data-fleet-discount]")).toHaveText("25% off now: $75.00 a day instead of $100.00");
    expect(sent("PUT", "/vehicles/5")).toEqual([{ listed: true, dailyCents: 10000, threeDayPercent: 0, oneWeekPercent: 0, oneMonthPercent: 0, priceDiscountPercent: 25 }]);
    await expect(yukon.getByRole("button", { name: "Save" })).toBeDisabled();
    // A percent is a whole number from 0 to 90.
    await yukon.getByLabel("GMC Yukon XL price discount").fill("250");
    await expect(yukon.getByLabel("GMC Yukon XL price discount")).toHaveValue("90");
    await yukon.getByLabel("GMC Yukon XL price discount").fill("25");
    await shot(page, "price-discounts");
    await fits(page);

    // The calendar shows the price a renter pays, and says the discount is already off.
    await page.goto("/admin/operations?tab=direct-bookings&view=calendar");
    const grid = page.locator("[data-calendar-grid]");
    await grid.getByRole("button", { name: "GMC Yukon XL 2023, Wed Dec 9: $113" }).click({ position: { x: 28, y: 8 } });
    await expect(page.locator("[data-calendar-detail] [data-price-source]")).toContainText("Shown after the 25% price discount.");
    await expect(page.locator("[data-calendar-discount]")).toHaveText("Price discounts are already taken off.");
    await page.locator("[data-calendar-detail]").getByRole("button", { name: "Close" }).click();

    // Taking the discount on every vehicle off again leaves the one vehicle's own.
    await page.goto("/admin/operations?tab=direct-bookings&view=listings");
    await page.locator("[data-every-vehicle-discount]").getByRole("button", { name: "Remove" }).click();
    await expect(page.locator("[data-every-vehicle-discount-now]")).toHaveText("No discount on every vehicle now.");
    expect(sent("PUT", "/price-discount")).toEqual([{ allPercent: 10 }, { allPercent: 0 }]);
    await expect(page.locator("[data-fleet-car='5'] [data-fleet-discount]")).toHaveText("25% off now: $75.00 a day instead of $100.00");
    expect(errors).toEqual([]);
  });

  test("vehicles: listings say why a ticked car cannot be offered, locations flag a fee at the home address, extras save", async ({ page }) => {
    const { errors, sent, calls } = await site(page);
    await page.goto("/admin/operations?tab=direct-bookings&view=listings");
    const listings = page.locator("[data-listings]");
    await expect(listings.locator("[data-listings-flagged]")).toContainText("2 ticked vehicles have something to fix; 2 cannot be offered until it is fixed", { timeout: 25_000 });
    await expect(listings.locator("[data-fleet-car='6'] [data-fleet-flags]")).toHaveText("Cannot be offered: No price. Type a daily price; until then it is not offered.");
    const civic = listings.locator("[data-fleet-car='9']");
    await expect(civic.locator("[data-fleet-flags] li")).toHaveText([/^Cannot be offered: Not a Utah car\./, /^To fix: No Turo link on the car's record\./]);
    await expect(listings.locator("[data-fleet-car='5'] [data-fleet-flags]")).toHaveCount(0);
    await shot(page, "listings");
    await fits(page);
    await listings.getByRole("button", { name: "Show only these" }).click();
    await expect(listings.locator("[data-fleet-car]")).toHaveCount(2);
    // A ticked car outside Utah can be unticked, and nothing else about it changed.
    await expect(civic.getByLabel("Honda Civic daily price")).toBeDisabled();
    await civic.getByRole("checkbox").uncheck();
    await civic.getByRole("button", { name: "Save" }).click();
    expect(sent("PUT", "/vehicles/9")).toEqual([{ listed: false, dailyCents: 0, threeDayPercent: 0, oneWeekPercent: 0, oneMonthPercent: 0, priceDiscountPercent: 0 }]);

    const menu = page.locator("[data-host-menu]");
    await menu.getByRole("button", { name: "Locations" }).click();
    const locations = page.locator("[data-locations]");
    await expect(locations.locator("[data-locations-flagged]")).toContainText("2 delivery locations charge a fee for a place renters see as the car's free home location. Nothing was changed");
    await expect(locations.locator("[data-location]")).toHaveCount(5);
    await expect(locations.locator("[data-location='4']")).toContainText("No address");
    // The custom delivery is offered to renters under its own name, so it is not flagged.
    await expect(locations.locator("[data-location='5']")).toContainText("Custom Delivery (up to 15 miles)");
    await expect(locations.locator("[data-location='5']")).toContainText("The renter types the address");
    await expect(locations.locator("[data-location='5'] [data-location-flag]")).toHaveCount(0);
    await expect(locations.locator("[data-location='4'] [data-location-flag]")).toContainText('the booking page shows it to renters as "Golden Luxury Auto, 50 South Redwood Road, Salt Lake City, UT" with a $120.00 delivery fee');
    await expect(locations.locator("[data-location='2']")).toContainText("$120.00");
    await expect(locations.locator("[data-location='2'] [data-location-flag]")).toContainText('Charges $120.00 for the same address as this car\'s free home location ("Golden Luxury Auto").');
    await expect(locations.locator("[data-location='1']")).toContainText("Free");
    await expect(locations.locator("[data-location-flag]")).toHaveCount(2);
    await expect(locations.getByRole("link", { name: "Edit locations" })).toHaveAttribute("href", "/admin/rental-listings");
    // Staff can measure an address for a renter who calls.
    const distance = locations.locator("[data-delivery-distance]");
    await expect(distance.getByRole("button", { name: "Measure" })).toBeDisabled();
    await distance.getByLabel("Delivery address to check").fill("445 West Center Street, Provo, UT 84601");
    await distance.getByRole("button", { name: "Measure" }).click();
    await expect(distance.locator("[data-distance-result]")).toHaveText("39.6 miles. More than the 15 miles custom delivery covers: quote a price by hand.");
    await distance.getByLabel("Delivery address to check").fill("10000 Centennial Parkway, Sandy, UT 84070");
    await distance.getByRole("button", { name: "Measure" }).click();
    await expect(distance.locator("[data-distance-result]")).toHaveText("12.4 miles. Within the 15 miles custom delivery covers.");
    expect(calls.find(c => c.path === "/host/delivery-distance")).toMatchObject({ method: "GET" });
    await shot(page, "locations");
    await fits(page);
    await locations.getByRole("button", { name: "Show only these" }).click();
    await expect(locations.locator("[data-location]")).toHaveCount(2);
    expect(calls.filter(c => c.path.startsWith("/host/") && c.method !== "GET")).toEqual([]); // flagged only, never changed

    await menu.getByRole("button", { name: "Extras" }).click();
    const extras = page.locator("[data-extras]");
    await expect(extras.getByLabel("Extra 1 name")).toHaveValue("Child seat");
    await expect(extras.getByRole("button", { name: "Save extras" })).toBeDisabled();
    await extras.getByLabel("Extra 1 price").fill("25");
    await extras.getByRole("button", { name: "Save extras" }).click();
    await expect(extras.getByRole("button", { name: "Save extras" })).toBeDisabled();
    expect(sent("PUT", "/extras")).toEqual([{ extras: [{ id: 1, label: "Child seat", description: "One child seat.", unitCents: 2500, perDay: false, maxQuantity: 2 }], unlimitedMilesOffCarIds: [] }]);
    await fits(page);

    await menu.getByRole("button", { name: "Booking page" }).click();
    const setup = page.locator("[data-booking-page]");
    await expect(setup.getByText("Not open to the public")).toBeVisible();
    await expect(setup.getByText("Card payments are in test mode")).toBeVisible();
    await expect(setup).toContainText("Every booking paid now is marked Test and left out of income.");
    await expect(setup.getByRole("link", { name: "Open the booking page" })).toHaveAttribute("href", "/salt-lake-city/book");
    await shot(page, "booking-page");
    await fits(page);
    expect(errors).toEqual([]);
  });

  test("Turo sync lists Turo trips that match no car, with the reason, and counts them", async ({ page }) => {
    const { errors, state } = await site(page);
    await page.goto("/admin/operations?tab=direct-bookings&view=turo");
    const section = page.locator("[data-turo-unmatched]");
    await expect(section.getByText("None. Every current Turo trip is matched to a car.")).toBeVisible({ timeout: 25_000 });
    state.unmatched = [{ key: "r:70001", reservationId: "70001", guest: "Dana Guest", carName: "Toyota Sienna 2022", vin: null, plate: "TEMP", carLink: null, start: "2026-12-14 10:00", end: "2026-12-18 10:00",
      reason: "The trip has no VIN, no plate and no Turo listing link.", firstSeenAt: "2026-12-09T18:00:00Z" },
    { key: "r:70002", reservationId: "70002", guest: null, carName: "BMW X5 2021", vin: "5UXCR6C0XM9E00001", plate: "ABC1234", carLink: "https://turo.com/us/en/suv-rental/united-states/salt-lake-city-ut/bmw/x5/7654321", start: "2026-12-20 09:00", end: "2026-12-22 09:00",
      reason: "No car's record has VIN 5UXCR6C0XM9E00001, plate ABC1234 or Turo listing 7654321.", firstSeenAt: "2026-12-09T18:00:00Z" }];
    await page.reload();
    await expect(section.getByRole("heading", { name: "Turo trips not matched to a car (2)" })).toBeVisible({ timeout: 25_000 });
    const first = section.locator("[data-unmatched-trip='70001']");
    await expect(first).toContainText("Toyota Sienna 2022");
    await expect(first).toContainText("Mon, Dec 14 at 10:00 AM → Fri, Dec 18 at 10:00 AM");
    await expect(first).toContainText("Guest: Dana Guest · Turo trip 70001");
    await expect(first).toContainText("The trip has no VIN, no plate and no Turo listing link.");
    const second = section.locator("[data-unmatched-trip='70002']");
    await expect(second).toContainText("No car's record has VIN 5UXCR6C0XM9E00001, plate ABC1234 or Turo listing 7654321.");
    await expect(second.getByRole("link", { name: "Turo listing" })).toHaveAttribute("href", /7654321$/);
    await expect(page.locator("[data-host-menu] [data-menu-count='turo']")).toHaveText("4"); // one job, one double booking, two unmatched trips
    await shot(page, "turo-unmatched");
    await fits(page);
    expect(errors).toEqual([]);
  });
});

test("an employee is not shown renters' bookings", async ({ page }) => {
  const { calls } = await site(page, { isAdmin: false, isEmployee: true });
  await page.goto("/admin/operations?tab=direct-bookings");
  await expect(page.getByText("Direct bookings are managed by administrators.")).toBeVisible({ timeout: 25_000 });
  expect(calls).toEqual([]);
});

test("a renter whose insurance was rejected can send new insurance from their booking page", async ({ page }) => {
  const TOKEN = "tok_resubmit", posts: any[] = [];
  const customer = { firstName: "Kelsey", lastName: "Reid", email: "kelsey@example.test", phone: "801-555-0100", dateOfBirth: "1995-04-09", address: "1 Main St", city: "Provo", state: "UT", zip: "84601",
    licenseNumber: "D1234567", licenseState: "UT", licenseExpiry: "2029-04-09", employer: "", employerCity: "", employerState: "", employerPhone: "" };
  const booking = (insurance: Record<string, unknown>) => ({ token: TOKEN, reference: "GLA-ABC123", status: "confirmed", holdExpiresAt: null, version: 6,
    car: { id: 5, name: "2023 GMC Yukon XL", year: 2023 }, start: "2026-12-10T10:00", end: "2026-12-17T10:00", timezone: "America/Denver", locationName: "GLA lot", extras: [], quote: weekQuote, customer,
    license: { status: "needs_review", online: false, reason: null },
    insurance: { choice: "own", status: "failed", company: "State Farm", policyNumber: "P-123", agent: "", agentPhone: "", reasons: [], protectionLabel: null, protectionCents: 0, policyNumberIssued: null, proofUploaded: false, proofFileName: "", canResubmit: true, ...insurance },
    agreement: { signed: true, signedAt: "2026-12-01T18:05:00Z", signedName: "Kelsey Reid", changedSinceSigning: false }, payment: { status: "paid", paidCents: 130000 },
    providers: { payment: true, licence: false, insurance: true, rentalInsurance: false, testMode: false }, rentalInsuranceOptions: [], rentalInsuranceSite: "https://goldenluxuryauto.bonzah.com/",
    steps: { details: true, license: true, insurance: false, agreement: true, payment: true, next: "done" } });
  await page.route(url => url.pathname.startsWith("/api/"), route => {
    const path = new URL(route.request().url()).pathname;
    if (path === `/api/direct-rentals/bookings/${TOKEN}`) return route.fulfill({ json: { booking: booking({}) } });
    if (path === `/api/direct-rentals/bookings/${TOKEN}/insurance/manual`) { posts.push(route.request().postDataJSON()); return route.fulfill({ json: { booking: booking({ choice: "bonzah", status: "needs_review", company: "Geico", policyNumber: "G-999", ownProofUploaded: true, proofUploaded: true, covered: true }) } }); }
    if (path.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: {} });
    return route.fulfill({ json: {} });
  });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/book/checkout/${TOKEN}`);
  const panel = page.locator("[data-resubmit-insurance]");
  await expect(panel.getByRole("heading", { name: "Your insurance needs attention" })).toBeVisible();
  // The price summary says why the discount applies and what a shorter trip does to it.
  await expect(page.locator("[data-price-breakdown] [data-discount-rule]")).toHaveText(WEEKLY_RULE);
  // After booking, either proof can be replaced: the Bonzah proof or the renter's own insurance card. The online check is for new bookings only.
  await expect(panel.getByRole("button", { name: "Verify my insurance" })).toHaveCount(0);
  await expect(panel.locator("[data-insurance-part=bonzah]").getByRole("button", { name: "Send new Bonzah proof" })).toBeDisabled();
  const own = panel.locator("[data-insurance-part=own]"), send = own.getByRole("button", { name: "Send new insurance card" });
  await own.getByLabel("Insurance company").fill("Geico");
  await own.getByLabel("Policy number").fill("G-999");
  await expect(send).toBeDisabled(); // the card itself is required
  await own.getByTestId("input-own-insurance-proof").setInputFiles({ name: "geico.pdf", mimeType: "application/pdf", buffer: Buffer.from("pdf bytes") });
  await shot(page, "renter-resubmit");
  await send.click();
  await expect(page.getByText("We have your insurance and are checking it. We'll email you when it is approved.")).toBeVisible();
  await expect(panel).toHaveCount(0);
  expect(posts).toEqual([{ insuranceCompany: "Geico", insurancePolicyNumber: "G-999", insuranceAgent: "", insuranceAgentPhone: "", file: `data:application/pdf;base64,${Buffer.from("pdf bytes").toString("base64")}`, fileName: "geico.pdf" }]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
