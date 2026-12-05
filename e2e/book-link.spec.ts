import { expect, test, type Page } from "@playwright/test";

// The link the phone and text agents send once they know the renter's dates, times and type of car.
const car = (id: number, name: string, extra: object = {}) => ({ id, name, year: 2023, make: name.split(" ")[0], model: name.split(" ").slice(1).join(" "), trim: null, color: null, seats: 5, doors: 4,
  fuelType: "Gas", cityMpg: null, hwyMpg: null, city: "Salt Lake City", state: "UT", photos: [], fromDailyCents: 12000, discounts: [], minimumDays: 1,
  available: true, reason: null, trip: { days: 3, tripTotalCents: 45000, averageDailyCents: 12000 }, ...extra });
const FLEET = [car(1, "Cadillac Escalade", { seats: 7 }), car(2, "Toyota Camry"), car(3, "Ford F-150"), car(4, "GMC Yukon", { seats: 8 })];

async function site(page: Page) {
  const searches: string[] = [];
  await page.route((url) => url.hostname === "images.unsplash.com", (route) => route.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") }));
  await page.route((url) => url.pathname.startsWith("/api/"), (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/direct-rentals/vehicles") { searches.push(url.search); return route.fulfill({ json: { success: true, vehicles: FLEET } }); }
    if (url.pathname === "/api/public-page-status") return route.fulfill({ json: { path: url.searchParams.get("path"), isPublic: true, canPreview: false } });
    if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: {} });
    return route.fulfill({ json: [] });
  });
  return searches;
}

test("a link with dates, times and a type opens the booking page already narrowed to that", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const searches = await site(page);
  await page.goto("/salt-lake-city/book?start=2027-03-10T09:30&end=2027-03-13T17:00&type=SUVs");
  const cards = page.locator("[data-book-card]");
  await expect(cards).toHaveCount(2);
  await expect(cards.getByRole("heading", { level: 3 })).toHaveText(["Cadillac Escalade", "GMC Yukon"]);
  // Availability was asked for exactly the times in the link.
  expect(searches.at(-1)).toBe(`?start=${encodeURIComponent("2027-03-10T09:30")}&end=${encodeURIComponent("2027-03-13T17:00")}`);
  await expect(page.locator("[data-dates-filter]")).toContainText("Mar 10");
  await expect(page.getByRole("status").filter({ hasText: "available" })).toContainText("2 available");
  // The type shows as an active filter the renter can clear, and stays in the address when the page is shared.
  await expect(page).toHaveURL(/type=suv/);
  await page.getByRole("button", { name: /Filters/ }).click();
  await expect(page.getByRole("checkbox", { name: "SUV" })).toBeChecked();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(cards).toHaveCount(4);
  await expect(page).not.toHaveURL(/type=/);
  await expect(page).toHaveURL(/start=2027-03-10T09%3A30&end=2027-03-13T17%3A00$/);
});

test("more than one type, or a type we do not have, never leaves the renter at a dead end", async ({ page }) => {
  await site(page);
  await page.goto("/salt-lake-city/book?type=truck,sedan");
  await expect(page.locator("[data-book-card]").getByRole("heading", { level: 3 })).toHaveText(["Ford F-150", "Toyota Camry"]);
  await expect(page).toHaveURL(/\?type=truck,sedan$/);
  // An unrecognised type is ignored: every vehicle is shown.
  await page.goto("/salt-lake-city/book?type=spaceship");
  await expect(page.locator("[data-book-card]")).toHaveCount(4);
  // A real type with nothing listed says so, with a way back to every vehicle.
  await page.goto("/salt-lake-city/book?type=van");
  await expect(page.getByText("No vehicles match your search.")).toBeVisible();
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.locator("[data-book-card]")).toHaveCount(4);
});

test("custom delivery is offered under its own name, asks for the address, and says to inquire beyond 15 miles", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await site(page);
  const sent: any[] = [];
  const detail = { ...car(1, "Cadillac Escalade"), description: "", guidelines: "", features: [], faq: [], extras: [],
    locations: [{ id: 11, name: "50 South Redwood Road, Salt Lake City, Utah", feeCents: 0, isHome: true, custom: false },
      { id: 12, name: "Salt Lake City International Airport, 776 North Terminal Drive, Salt Lake City, Utah", feeCents: 5000, isHome: false, custom: false },
      { id: 13, name: "Custom Delivery (up to 15 miles)", feeCents: 12000, isHome: false, custom: true }],
    customDelivery: { miles: 15, farther: "Custom Delivery (more than 15 miles): please inquire for pricing" } };
  const rules = { minimumDays: 1, maxDays: 60, advanceNoticeHours: 12, turnaroundHours: 2, minimumDriverAge: 21, depositCents: 100000, includedMilesPerDay: 200, fees: [],
    tripCharges: { refuelFeeCents: 1000, cleaningViolationCents: 15000, cleaningViolationMaxCents: 25000, smokingViolationCents: 25000, lateGraceMinutes: 30, lateFullDayFromMinutes: 120, lateFeeCents: 5000 } };
  const quote = (deliveryCents: number) => ({ days: 3, rentalCents: 36000, discountCents: 0, feeCents: 0, tripTotalCents: 36000 + deliveryCents, depositCents: 100000, dueNowCents: 136000 + deliveryCents, includedMiles: 600, dayRates: [],
    lines: [{ code: "rental", label: "3 days", amountCents: 36000 }, ...(deliveryCents ? [{ code: "delivery", label: "Delivery", amountCents: deliveryCents }] : [])] });
  await page.route((url) => url.pathname.startsWith("/api/direct-rentals/") && url.pathname !== "/api/direct-rentals/vehicles", (route) => {
    const url = new URL(route.request().url()), body = route.request().postDataJSON?.() ?? null;
    if (url.pathname === "/api/direct-rentals/vehicles/1") return route.fulfill({ json: { success: true, vehicle: detail, rules } });
    if (url.pathname.endsWith("/calendar")) return route.fulfill({ json: { success: true, days: [] } });
    if (url.pathname === "/api/direct-rentals/quote") return route.fulfill({ json: { success: true, available: true, reason: null, quote: quote(body?.locationId === 13 ? 12000 : 0) } });
    if (url.pathname === "/api/direct-rentals/bookings") { sent.push(body);
      if (body?.locationId === 13 && String(body.deliveryAddress ?? "").trim().length < 8) return route.fulfill({ status: 400, json: { success: false, error: "Type the full address where you want the car delivered.", field: "deliveryAddress" } });
      return route.fulfill({ json: { success: true, booking: { token: "tok123" } } }); }
    return route.fulfill({ json: { success: true } });
  });
  await page.goto("/salt-lake-city/book?start=2027-03-10T09:30&end=2027-03-13T17:00&car=1");
  const picker = page.locator("[data-pickup-location]"), place = picker.getByLabel("Pick-up and return location");
  // The home location is chosen to start with, and no address is asked for.
  await expect(place).toHaveValue("11");
  await expect(picker.getByLabel("Delivery address")).toHaveCount(0);
  await expect(place.locator("option")).toHaveText(["50 South Redwood Road, Salt Lake City, Utah", "Salt Lake City International Airport, 776 North Terminal Drive, Salt Lake City, Utah (+$50)",
    "Custom Delivery (up to 15 miles) (+$120)", "Custom Delivery (more than 15 miles): please inquire for pricing"]);
  expect(await place.locator("option").last().evaluate((o: HTMLOptionElement) => o.disabled)).toBe(true); // not sold online
  await place.selectOption("13");
  if (process.env.DIRECT_BOOKINGS_SCREENSHOT_DIR) await picker.screenshot({ path: `${process.env.DIRECT_BOOKINGS_SCREENSHOT_DIR}/custom-delivery.png` });
  await expect(picker.locator("[data-delivery-address]")).toContainText("up to 15 miles from the car's home location. More than 15 miles? Please inquire for pricing: call 801-346-1394.");
  // Without an address the booking is not made, and the renter is told what is missing.
  await page.locator("[data-book-car]").click();
  await expect(page.getByRole("alert")).toContainText("Type the full address where you want the car delivered.");
  await picker.getByLabel("Delivery address").fill("1234 East Main Street, Sandy, UT 84070");
  await page.locator("[data-book-car]").click();
  await expect(page).toHaveURL(/\/book\/checkout\/tok123$/);
  expect(sent.at(-1)).toMatchObject({ carId: 1, locationId: 13, deliveryAddress: "1234 East Main Street, Sandy, UT 84070" });
  // Nothing wider than the phone screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
