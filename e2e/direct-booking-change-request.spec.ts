import { expect, test, type Page } from "@playwright/test";

// After booking, a renter can ask to change their trip from their own booking page. They see the new price first.
// Sending it only asks: the booking stays as it is until staff approve it, and the renter can withdraw it meanwhile.
const TOKEN = "tok_change";
const BASE = `/api/direct-rentals/bookings/${TOKEN}`;
const WEEKLY_RULE = "Weekly discount (20% off) applies because your trip is 7 days or longer. If the trip is shortened below 7 days, this discount is removed and the trip is re-priced.";
const weekQuote = { days: 7, rentalCents: 70000, discountCents: 14000, lines: [{ code: "rental", label: "7 days", amountCents: 70000 }, { code: "discount", label: "Weekly discount", amountCents: -14000, detail: "20% off" }], feeCents: 17584,
  tripTotalCents: 73584, depositCents: 100000, dueNowCents: 173584, includedMiles: 1400, dayRates: [], additionalMileCents: 40, discount: { label: "Weekly discount", percent: 20, minDays: 7, rule: WEEKLY_RULE }, discountHint: null };
const nineQuote = { ...weekQuote, days: 9, rentalCents: 90000, discountCents: 18000, lines: [{ code: "rental", label: "9 days", amountCents: 90000 }, { code: "discount", label: "Weekly discount", amountCents: -18000, detail: "20% off" }, { code: "delivery", label: "Delivery", amountCents: 5000 }],
  tripTotalCents: 99864, dueNowCents: 199864, includedMiles: 1800 };
const customer = { firstName: "Kelsey", lastName: "Reid", email: "kelsey@example.test", phone: "801-555-0100", dateOfBirth: "1995-04-09", address: "1 Main St", city: "Provo", state: "UT", zip: "84601",
  licenseNumber: "D1234567", licenseState: "UT", licenseExpiry: "2029-04-09", employer: "", employerCity: "", employerState: "", employerPhone: "" };
const NO_CHANGE = { canRequest: true, onlyReturn: false, pending: null, last: null };
const booking = (patch: Record<string, unknown> = {}) => ({ token: TOKEN, reference: "GLA-ABC123", status: "confirmed", holdExpiresAt: null, version: 6,
  car: { id: 5, name: "2023 GMC Yukon XL", year: 2023 }, start: "2026-12-20T10:00", end: "2026-12-27T10:00", timezone: "America/Denver", locationName: "GLA lot", extras: [], quote: weekQuote, customer,
  license: { status: "verified", online: false, reason: null },
  insurance: { choice: "bonzah", status: "verified", company: "State Farm", policyNumber: "P-123", agent: "", agentPhone: "", reasons: [], protectionLabel: null, protectionCents: 0, policyNumberIssued: null, proofUploaded: true, proofFileName: "bonzah.png", ownProofUploaded: true, covered: true, canResubmit: false },
  agreement: { signed: true, signedAt: "2026-12-01T18:05:00Z", signedName: "Kelsey Reid", changedSinceSigning: false }, payment: { status: "paid", paidCents: 173584 },
  providers: { payment: true, licence: false, insurance: true, rentalInsurance: false, testMode: false }, rentalInsuranceOptions: [], rentalInsuranceSite: "https://goldenluxuryauto.bonzah.com/",
  steps: { details: true, license: true, insurance: true, agreement: true, payment: true, next: "done" }, change: NO_CHANGE, ...patch });
const options = { ...NO_CHANGE,
  locations: [{ id: 21, name: "GLA lot", feeCents: 0, custom: false, isHome: true }, { id: 22, name: "SLC Airport, 776 N Terminal Dr", feeCents: 5000, custom: false, isHome: false }, { id: 23, name: "Custom Delivery (up to 15 miles)", feeCents: 7500, custom: true, isHome: false }],
  extras: [{ id: 3, label: "Car Seat", unitCents: 2000, perDay: true, maxQuantity: 3 }, { id: 9, label: "Prepaid Fuel", unitCents: 15000, perDay: false, maxQuantity: 1 }],
  current: { locationId: 21, locationName: "GLA lot", deliveryCents: 0, customDelivery: false, deliveryAddress: "", extras: [] }, customDeliveryMiles: 15,
  rules: { minimumDays: 1, maxDays: 60, advanceNoticeHours: 12 } };
const side = (end: string, q: typeof weekQuote) => ({ start: "2026-12-20 10:00", end, days: q.days, rentalCents: q.rentalCents, discountCents: q.discountCents, discountLabel: "Weekly discount", discountPercent: 20, tripTotalCents: q.tripTotalCents, dueNowCents: q.dueNowCents });
/** Two more days, returned at the airport: what the server prices for the renter. */
const longer = { before: side("2026-12-27 10:00", weekQuote), after: side("2026-12-29 10:00", nineQuote), differenceCents: 26280, available: true, reason: null, datesChanged: true,
  details: ["Pick-up and return location: SLC Airport, 776 N Terminal Dr (was GLA lot). Delivery: $50.00 (was $0.00)."], quote: nineQuote, discount: null, rule: WEEKLY_RULE,
  money: "If we approve it, you pay $262.80 more. We email you a secure payment link.", notes: ["Make sure your own insurance and your Bonzah trip insurance cover the new dates. We check them before approving."] };
const taken = { ...longer, after: side("2027-01-02 10:00", { ...nineQuote, days: 13, tripTotalCents: 141912 }), differenceCents: 68328, available: false, details: [],
  reason: "The car is not available for those dates. Try other dates, or call the rental office." };
const asked = { id: 41, status: "pending", createdAt: "2026-12-09T19:00:00Z", decidedAt: null, note: "My flight home moved.", staffNote: "", start: "2026-12-20 10:00", end: "2026-12-29 10:00", days: 9,
  beforeTotalCents: 73584, afterTotalCents: 99864, differenceCents: 26280, details: longer.details };

async function site(page: Page, first: ReturnType<typeof booking>) {
  await page.clock.setFixedTime(new Date("2026-12-09T19:00:00Z")); // noon on Wednesday, December 9 in Utah
  const calls: { method: string; path: string; body: any }[] = [], errors: string[] = [];
  const state = { booking: first, priceMoved: false };
  page.on("pageerror", e => errors.push(e.message));
  await page.route(url => url.pathname.startsWith("/api/"), route => {
    const request = route.request(), path = new URL(request.url()).pathname, method = request.method();
    let body: any = null;
    try { body = request.postDataJSON(); } catch { body = null; }
    if (path.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: {} });
    if (!path.startsWith(BASE)) return route.fulfill({ json: {} });
    calls.push({ method, path: path.slice(BASE.length), body });
    if (path === BASE) return route.fulfill({ json: { booking: state.booking } });
    if (path === `${BASE}/change` && method === "GET") return route.fulfill({ json: { options: { ...options, onlyReturn: state.booking.status === "active" } } });
    if (path === `${BASE}/change/preview`) return route.fulfill({ json: { change: body.end > "2026-12-30T10:00" ? taken : longer } });
    if (path === `${BASE}/change` && state.priceMoved) { state.priceMoved = false; return route.fulfill({ status: 409, json: { success: false, error: "The price changed since you checked it. Look at the new total and send it again." } }); }
    if (path === `${BASE}/change`) { state.booking = booking({ change: { canRequest: false, onlyReturn: false, pending: { ...asked, note: body.note ?? "" }, last: null } }); return route.fulfill({ json: { booking: state.booking } }); }
    if (path === `${BASE}/change/withdraw`) { state.booking = booking(); return route.fulfill({ json: { booking: state.booking } }); }
    return route.fulfill({ status: 404, json: { success: false, error: `Not mocked: ${method} ${path}` } });
  });
  return { errors, state, sent: (method: string, path: string) => calls.filter(c => c.method === method && c.path === path).map(c => c.body) };
}
const shot = async (page: Page, name: string) => { if (process.env.DIRECT_BOOKINGS_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.DIRECT_BOOKINGS_SCREENSHOT_DIR}/${name}-${page.viewportSize()!.width}.png`, fullPage: true }); };
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "no sideways scrolling").toBe(true);

test.use({ timezoneId: "America/Denver" });

for (const width of [390, 1280]) test.describe(`A renter changes their booking at ${width}px`, () => {
  test.use({ viewport: { width, height: 900 } });

  test("asks for new dates and another location, sees the price first, and can withdraw the request", async ({ page }) => {
    const { errors, sent, state } = await site(page, booking());
    await page.goto(`/book/checkout/${TOKEN}`);
    const invite = page.locator("[data-change-booking]");
    await expect(invite.getByRole("heading", { name: "Need to change your trip?" })).toBeVisible({ timeout: 25_000 });
    await invite.getByRole("button", { name: "Change my booking" }).click();

    // The form starts as the booking is, and prices nothing until something differs.
    const form = page.locator("[data-change-form]"), send = form.getByRole("button", { name: "Send request" });
    await expect(form).toContainText("Nothing changes, and nothing is charged, until we approve it.");
    await expect(form.getByLabel("Pick-up date")).toHaveValue("2026-12-20");
    await expect(form.getByLabel("Return date")).toHaveValue("2026-12-27");
    await expect(form.getByLabel("Return time")).toHaveValue("10:00");
    await expect(form.getByLabel("Pick-up and return location")).toHaveValue("21");
    await expect(form.getByText("Pick-up must be at least 12 hours from now. Trips are 1 to 60 days.")).toBeVisible();
    await expect(form.getByText("Change the dates, the pick-up location or the extras to see the new price.")).toBeVisible();
    await expect(send).toBeDisabled();
    expect(sent("POST", "/change/preview")).toEqual([]);

    // Dates the car is not free for: the reason is shown and nothing can be sent.
    await form.getByLabel("Return date").fill("2027-01-02");
    await expect(form.getByRole("alert")).toHaveText("The car is not available for those dates. Try other dates, or call the rental office.");
    await expect(send).toBeDisabled();

    // Two more days, returned at the airport.
    await form.getByLabel("Return date").fill("2026-12-29");
    await form.getByLabel("Pick-up and return location").selectOption("22");
    const preview = form.locator("[data-change-preview]");
    await expect(preview).toContainText("Tue, Dec 29 at 10:00 AM");
    await expect(preview).toContainText("7 days · $735.84");
    await expect(preview).toContainText("9 days · $998.64");
    await expect(preview).toContainText("Pick-up and return location: SLC Airport, 776 N Terminal Dr (was GLA lot).");
    await expect(preview.locator("[data-change-money]")).toHaveText("+$262.80 on the trip total. If we approve it, you pay $262.80 more. We email you a secure payment link.");
    await expect(preview).toContainText("Make sure your own insurance and your Bonzah trip insurance cover the new dates.");
    await form.getByLabel("Anything we should know?").fill("My flight home moved.");
    await shot(page, "renter-change-form");
    await fits(page);

    // The price moved between looking and sending: the renter is told, and sends again.
    state.priceMoved = true;
    await send.click();
    await expect(form.getByRole("alert")).toHaveText("The price changed since you checked it. Look at the new total and send it again.");
    await send.click();
    const request = { start: "2026-12-20T10:00", end: "2026-12-29T10:00", locationId: 22, note: "My flight home moved.", expectedTotalCents: 99864 };
    expect(sent("POST", "/change")).toEqual([request, request]);

    // The request waits for the team. The booking itself has not changed.
    const waiting = page.locator("[data-change-pending]");
    await expect(waiting.getByRole("heading", { name: "Your change is with our team" })).toBeVisible();
    await expect(waiting).toContainText("Tue, Dec 29 at 10:00 AM (9 days), for a new trip total of $998.64");
    await expect(waiting).toContainText("Until then your booking stays exactly as it is.");
    await expect(waiting).toContainText("Your note: My flight home moved.");
    await expect(form).toHaveCount(0);
    await expect(page.locator("[data-price-breakdown]")).toContainText("$735.84");
    await shot(page, "renter-change-waiting");
    await fits(page);

    // Withdrawn: the renter can ask for something else.
    await waiting.getByRole("button", { name: "Withdraw this request" }).click();
    await expect(waiting).toHaveCount(0);
    expect(sent("POST", "/change/withdraw")).toHaveLength(1);
    await expect(invite.getByRole("button", { name: "Change my booking" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("is told when the request was declined, and can only move the return once the trip has started", async ({ page }) => {
    const declined = { ...asked, status: "declined", decidedAt: "2026-12-08T20:00:00Z", createdAt: "2026-12-07T19:00:00Z", staffNote: "The car is booked again on the 28th." };
    const { errors, sent } = await site(page, booking({ status: "active", start: "2026-12-05T10:00", end: "2026-12-12T10:00", change: { canRequest: true, onlyReturn: true, pending: null, last: declined } }));
    await page.goto(`/book/checkout/${TOKEN}`);
    await expect(page.locator("[data-change-answer=declined]")).toHaveText("We could not make the change you asked for on Dec 7. The car is booked again on the 28th. Your booking stays as it was. To talk it through, call 801-346-1394.", { timeout: 25_000 });
    await expect(page.locator("[data-change-booking]")).toContainText("Ask for a later or earlier return.");
    await page.getByRole("button", { name: "Change my booking" }).click();
    const form = page.locator("[data-change-form]");
    await expect(form).toContainText("Your trip has started, so you can ask for a new return date or time.");
    await expect(form.getByLabel("Pick-up date")).toBeDisabled();
    await expect(form.locator("[data-change-options]")).toHaveCount(0); // no location or extras once the car is out
    await expect(form.getByText("Pick a new return date or time to see the new price.")).toBeVisible();
    await form.getByLabel("Return time").selectOption("18:00");
    await expect(form.locator("[data-change-preview]")).toBeVisible();
    expect(sent("POST", "/change/preview")).toEqual([{ start: "2026-12-05T10:00", end: "2026-12-12T18:00" }]);
    await form.getByRole("button", { name: "Keep my booking as it is" }).click();
    await expect(form).toHaveCount(0);
    await fits(page);
    expect(errors).toEqual([]);
  });

  test("sees that an approved change was made, and nothing to change on a finished trip", async ({ page }) => {
    const approved = { ...asked, status: "approved", decidedAt: "2026-12-08T20:00:00Z" };
    await site(page, booking({ status: "completed", start: "2026-11-20T10:00", end: "2026-11-29T10:00", quote: nineQuote, change: { canRequest: false, onlyReturn: false, pending: null, last: approved } }));
    await page.goto(`/book/checkout/${TOKEN}`);
    await expect(page.locator("[data-change-answer=approved]")).toHaveText("We made the change you asked for on Dec 8. Your trip above shows it.", { timeout: 25_000 });
    await expect(page.getByRole("button", { name: "Change my booking" })).toHaveCount(0);
  });
});
