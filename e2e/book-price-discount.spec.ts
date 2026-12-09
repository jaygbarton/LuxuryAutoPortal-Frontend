import { expect, test, type Page } from "@playwright/test";

// A price discount staff put on a car (or on every car): the renter sees the reduced price, the usual one crossed out, and what they save.
const car = (id: number, name: string, extra: object = {}) => ({ id, name, year: 2023, make: name.split(" ")[0], model: name.split(" ").slice(1).join(" "), trim: null, color: null, seats: 5, doors: 4,
  fuelType: "Gas", cityMpg: null, hwyMpg: null, city: "Salt Lake City", state: "UT", photos: [], fromDailyCents: 12000, discounts: [], minimumDays: 1, available: null, reason: null, trip: null, ...extra });
const REDUCED = { fromDailyCents: 9000, priceDiscountPercent: 25, fullFromDailyCents: 12000 };
const rules = { minimumDays: 1, maxDays: 60, advanceNoticeHours: 12, turnaroundHours: 2, minimumDriverAge: 21, depositCents: 100000, includedMilesPerDay: 200, fees: [],
  tripCharges: { refuelFeeCents: 1000, cleaningViolationCents: 15000, cleaningViolationMaxCents: 25000, smokingViolationCents: 25000, lateGraceMinutes: 30, lateFullDayFromMinutes: 120, lateFeeCents: 5000 } };
const detail = { ...car(1, "Cadillac Escalade", REDUCED), description: "", guidelines: "", features: [], faq: [], extras: [], locations: [{ id: 11, name: "50 South Redwood Road, Salt Lake City, Utah", feeCents: 0, isHome: true, custom: false }] };
const quote = { days: 3, rentalCents: 27000, discountCents: 0, feeCents: 0, tripTotalCents: 27000, depositCents: 100000, dueNowCents: 127000, includedMiles: 600, dayRates: [],
  priceDiscount: { percent: 25, fullRentalCents: 36000, savedCents: 9000 }, lines: [{ code: "rental", label: "3 days", amountCents: 27000, detail: "$90.00 a day, after 25% off the usual price" }] };

async function site(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route((url) => url.hostname === "images.unsplash.com", (route) => route.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") }));
  await page.route((url) => url.pathname.startsWith("/api/"), (route) => {
    const url = new URL(route.request().url()), dated = url.searchParams.has("start");
    if (url.pathname === "/api/direct-rentals/vehicles") return route.fulfill({ json: { success: true, vehicles: [
      car(1, "Cadillac Escalade", { ...REDUCED, ...(dated ? { available: true, trip: { days: 3, tripTotalCents: 27000, averageDailyCents: 9000 } } : {}) }),
      car(2, "Toyota Camry", dated ? { available: true, trip: { days: 3, tripTotalCents: 36000, averageDailyCents: 12000 } } : {})] } });
    if (url.pathname === "/api/direct-rentals/vehicles/1") return route.fulfill({ json: { success: true, vehicle: detail, rules } });
    if (url.pathname.endsWith("/calendar")) return route.fulfill({ json: { success: true, days: [{ day: "2027-03-10", cents: 9000, fullCents: 12000, status: "free" }] } });
    if (url.pathname === "/api/direct-rentals/quote") return route.fulfill({ json: { success: true, available: true, reason: null, quote } });
    if (url.pathname === "/api/public-page-status") return route.fulfill({ json: { path: url.searchParams.get("path"), isPublic: true, canPreview: false } });
    if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: {} });
    return route.fulfill({ json: [] });
  });
  return errors;
}
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no sideways scrolling").toBe(true);
const shot = async (page: Page, name: string) => { if (process.env.DIRECT_BOOKINGS_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.DIRECT_BOOKINGS_SCREENSHOT_DIR}/${name}-${page.viewportSize()!.width}.png`, fullPage: true }); };

for (const width of [390, 1280]) test.describe(`a discounted car on the booking page at ${width}px`, () => {
  test.use({ viewport: { width, height: 900 } });

  test("the card shows the reduced price with the usual one crossed out; a car with no discount is unchanged", async ({ page }) => {
    const errors = await site(page);
    await page.goto("/salt-lake-city/book");
    const escalade = page.locator("[data-book-card]").filter({ hasText: "Cadillac Escalade" }), camry = page.locator("[data-book-card]").filter({ hasText: "Toyota Camry" });
    await expect(escalade.locator("[data-price-off]")).toHaveText("25% off");
    await expect(escalade.locator("[data-usual-price]")).toHaveText("Usually $120");
    await expect(escalade).toContainText("$90 /day");
    await expect(camry.locator("[data-price-off]")).toHaveCount(0);
    await expect(camry.locator("[data-usual-price]")).toHaveCount(0);
    await expect(camry).toContainText("From $120 /day");
    await shot(page, "book-discount-cards");
    await fits(page);
    // With dates chosen the card shows the trip's price, already reduced, and keeps the badge.
    await page.goto("/salt-lake-city/book?start=2027-03-10T09:30&end=2027-03-13T09:30");
    await expect(escalade).toContainText("$90 /day · $270 total");
    await expect(escalade.locator("[data-price-off]")).toHaveText("25% off");
    expect(errors).toEqual([]);
  });

  test("the vehicle page says the prices already include the discount, and the price summary says what it saves", async ({ page }) => {
    const errors = await site(page);
    await page.goto("/salt-lake-city/book?start=2027-03-10T09:30&end=2027-03-13T09:30&car=1");
    const note = page.locator("[data-price-off-note]");
    await expect(note).toContainText("25% off");
    await expect(note).toContainText("$90 a day. The prices below already include it.");
    await expect(note.locator("[data-usual-price]")).toHaveText("Usually $120");
    const summary = page.locator("[data-price-breakdown]");
    await expect(summary).toContainText("$90.00 a day, after 25% off the usual price");
    await expect(summary.locator("[data-price-discount]")).toHaveText("25% off: usually $360.00, you save $90.00.");
    await expect(summary).toContainText("Trip total$270.00");
    if (process.env.DIRECT_BOOKINGS_SCREENSHOT_DIR) for (const [name, part] of [["dates", "#book-dates"], ["summary", "[data-price-breakdown]"]])
      await page.locator(part).screenshot({ path: `${process.env.DIRECT_BOOKINGS_SCREENSHOT_DIR}/book-discount-${name}-${width}.png` });
    await fits(page);
    expect(errors).toEqual([]);
  });
});
