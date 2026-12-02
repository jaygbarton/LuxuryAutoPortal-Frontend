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
