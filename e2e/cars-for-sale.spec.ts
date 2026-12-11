import { expect, test, type Page } from "@playwright/test";

const PAGE = "/salt-lake-city/cars-for-sale";
const ESCALADE = { id: 12, year: 2021, make: "Cadillac", model: "Escalade", trim: "Premium Luxury", color: "Black", mileage: 48210, priceCents: 6_250_000,
  vin: "1GYS4BKL5MR123456", fuelType: "Gas", seats: 7, description: "One owner.\nNew tires in October.", status: "available",
  photos: ["https://example.test/escalade-1.jpg", "https://example.test/escalade-2.jpg"] };
const MODEL_Y = { id: 15, year: 2022, make: "Tesla", model: "Model Y", trim: "", color: "White", mileage: 31250, priceCents: null,
  vin: "", fuelType: "Electric", seats: 5, description: "", status: "sale_pending", photos: [] };
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function site(page: Page, listings: unknown[] = [ESCALADE, MODEL_Y]) {
  const posts: any[] = [], errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route((url) => url.hostname === "example.test" || url.hostname === "images.unsplash.com", (route) => route.fulfill({ contentType: "image/png", body: PIXEL }));
  await page.route((url) => url.pathname.startsWith("/api/"), (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/contact") { posts.push(route.request().postDataJSON()); return route.fulfill({ status: 201, json: { success: true } }); }
    if (url.pathname === "/api/cars-for-sale") return route.fulfill({ json: { success: true, listings } });
    if (url.pathname === "/api/public-page-status") return route.fulfill({ json: { path: url.searchParams.get("path"), isPublic: true, canPreview: false } });
    if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: {} });
    return route.fulfill({ json: [] });
  });
  return { posts, errors };
}

test("Cars for Sale is in the Salt Lake City menu and footer, and not in Wilmington's", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await site(page);
  await page.goto("/wilmington-nc");
  await page.getByTestId("button-nav-pages").hover();
  await expect(page.getByTestId("link-nav-pages-ev-charging")).toBeVisible();
  await expect(page.getByTestId("link-nav-pages-cars-for-sale")).toHaveCount(0);

  await page.goto("/salt-lake-city");
  await expect(page.locator("footer").getByRole("link", { name: "Cars for Sale" })).toHaveAttribute("href", PAGE);
  await page.getByTestId("button-nav-pages").hover();
  await expect(page.getByTestId("link-nav-pages-cars-for-sale")).toHaveAttribute("href", PAGE);
  await page.getByTestId("link-nav-pages-cars-for-sale").click();
  await expect(page).toHaveURL(new RegExp(`${PAGE}$`));
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Used cars for sale");
});

for (const width of [390, 1280]) test(`cars for sale: browse, open a car and ask about it at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const state = await site(page);
  await page.goto(PAGE);
  await expect(page).toHaveTitle("Cars for Sale | Golden Luxury Auto");
  if (width < 1024) {
    await page.getByTestId("button-mobile-menu").click();
    await expect(page.getByTestId("link-mobile-cars-for-sale")).toHaveAttribute("href", PAGE);
    await page.getByTestId("button-mobile-menu").click();
  }

  const cards = page.locator("[data-sale-card]");
  await expect(cards).toHaveCount(2);
  const escalade = cards.nth(0), modelY = cards.nth(1);
  await expect(escalade.getByRole("heading", { name: "2021 Cadillac Escalade" })).toBeVisible();
  await expect(escalade.locator("[data-sale-price]")).toHaveText("$62,500");
  await expect(escalade).toContainText("48,210 miles");
  await expect(escalade).toContainText("Premium Luxury");
  await expect(escalade).not.toContainText("Sale pending");
  // Every photo can be browsed on the card.
  await expect(escalade.getByRole("img", { name: "2021 Cadillac Escalade, photo 1 of 2" })).toBeVisible();
  await escalade.getByRole("button", { name: "Next photo of 2021 Cadillac Escalade" }).click();
  await expect(escalade.getByRole("img", { name: "2021 Cadillac Escalade, photo 2 of 2" })).toBeVisible();
  // No price set shows "Call for price", never "$0".
  await expect(modelY.locator("[data-sale-price]")).toHaveText("Call for price");
  await expect(modelY).toContainText("Sale pending");
  // A car without photos never borrows a stock picture of some other car.
  await expect(modelY.locator("[data-sale-no-photo]")).toHaveText("Photos coming soon");
  await expect(modelY.locator("img")).toHaveCount(0);

  await escalade.getByRole("button", { name: "View details" }).click();
  const dialog = page.locator("[data-sale-dialog]");
  await expect(dialog.getByRole("heading", { name: "2021 Cadillac Escalade" })).toBeVisible();
  await expect(dialog).toContainText("1GYS4BKL5MR123456");
  await expect(dialog).toContainText("New tires in October.");
  await expect(dialog.getByRole("link", { name: "Call 1-800-346-1394" })).toHaveAttribute("href", "tel:+18003461394");
  // The open car is in the address, so a link to one car can be shared.
  await expect(page).toHaveURL(new RegExp(`${PAGE}\\?car=12$`));
  await dialog.getByRole("button", { name: "Ask about this car" }).click();
  await expect(dialog).toHaveCount(0);

  const form = page.getByTestId("form-cars-for-sale");
  await expect(form.getByLabel("Which car?")).toHaveValue("12");
  await form.getByLabel("Full name").fill("Test Buyer");
  await form.getByLabel("Email").fill("buyer@example.test");
  await form.getByLabel("Phone (optional)").fill("801-555-0100");
  await form.getByLabel("Questions (optional)").fill("Can I see it Saturday?");
  await page.getByTestId("button-cars-for-sale-submit").click();
  await expect(page.getByRole("status").filter({ hasText: "Thank you" })).toContainText("about the 2021 Cadillac Escalade");
  expect(state.posts).toEqual([{
    name: "Test Buyer", email: "buyer@example.test", phone: "801-555-0100", subject: "Car for sale inquiry: 2021 Cadillac Escalade",
    message: "Asking about: 2021 Cadillac Escalade Premium Luxury (listing #12)\nVIN: 1GYS4BKL5MR123456\nListed price: $62,500\n\nCan I see it Saturday?",
  }]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(state.errors).toEqual([]);
});

test("a link to one car opens that car", async ({ page }) => {
  await site(page);
  await page.goto(`${PAGE}?car=15`);
  await expect(page.locator("[data-sale-dialog]").getByRole("heading", { name: "2022 Tesla Model Y" })).toBeVisible();
  await expect(page.locator("[data-sale-dialog]")).toContainText("Call for price");
});

test("with nothing listed the page says so and still takes a message", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const state = await site(page, []);
  await page.goto("/cars-for-sale");
  await expect(page.locator("[data-sale-empty]")).toContainText("No cars are listed for sale right now.");
  await expect(page.locator("[data-sale-card]")).toHaveCount(0);
  await page.getByRole("button", { name: "Tell us what you're looking for" }).click();
  const form = page.getByTestId("form-cars-for-sale");
  await expect(form.getByLabel("Which car?")).toHaveCount(0);
  await form.getByLabel("Full name").fill("Test Buyer");
  await form.getByLabel("Email").fill("buyer@example.test");
  await page.getByTestId("button-cars-for-sale-submit").click();
  await expect(page.getByRole("status").filter({ hasText: "Thank you" })).toBeVisible();
  expect(state.posts).toEqual([{ name: "Test Buyer", email: "buyer@example.test", subject: "Cars for sale inquiry", message: "Asking about the cars Golden Luxury Auto has for sale." }]);
  expect(state.errors).toEqual([]);
});

test("a failed load says so and can be retried, instead of looking like an empty lot", async ({ page }) => {
  await site(page);
  let fail = true;
  await page.route((url) => url.pathname === "/api/cars-for-sale", (route) => fail
    ? route.fulfill({ status: 500, json: { success: false, error: "down" } })
    : route.fulfill({ json: { success: true, listings: [ESCALADE] } }));
  await page.goto(PAGE);
  await expect(page.getByRole("alert")).toContainText("could not be loaded", { timeout: 15_000 });
  await expect(page.locator("[data-sale-empty]")).toHaveCount(0);
  fail = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("[data-sale-card]")).toHaveCount(1);
});

test.describe("staff screen", () => {
  const LISTING = { ...ESCALADE, carId: null, updatedAt: "2026-12-02T10:00:00.000Z", soldAt: null };
  const FLEET_CAR = { id: 7, label: "2022 Tesla Model Y (ABC123)", year: 2022, make: "Tesla", model: "Model Y", trim: "Long Range", color: "White", mileage: 31250, vin: "5YJYGDEE1NF123456", fuelType: "Electric", seats: 5 };

  async function staff(page: Page) {
    const writes: { method: string; path: string; body: any }[] = [], errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route((url) => url.hostname === "example.test", (route) => route.fulfill({ contentType: "image/png", body: PIXEL }));
    await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
      const request = route.request(), path = new URL(request.url()).pathname;
      let result: any = { success: true, data: [], total: 0, notifications: [], unreadCount: 0 };
      if (path === "/api/auth/me") result = { user: { id: 7, firstName: "Test", lastName: "Admin", roleName: "Admin", isAdmin: true, isEmployee: false, isClient: false, isCoHost: false, isSuperAdmin: true, effectiveTimezone: "America/Denver", tourCompleted: true } };
      if (path === "/api/me/contractor-policy") result = { data: { hasEmployee: true, agreed: true, mustSign: false, agreement: null, policy: { version: 1 } } };
      if (path === "/api/admin/cars-for-sale/fleet") result = { success: true, cars: [FLEET_CAR] };
      if (path === "/api/admin/cars-for-sale/fleet/7") result = { success: true, car: { ...FLEET_CAR, photos: ["https://example.test/y-1.jpg", "https://example.test/y-2.jpg"] } };
      if (path === "/api/admin/cars-for-sale/photos") { writes.push({ method: "POST", path, body: "photos" }); result = { success: true, urls: ["https://example.test/new.jpg"] }; }
      else if (path.startsWith("/api/admin/cars-for-sale") && request.method() !== "GET") { writes.push({ method: request.method(), path, body: request.postDataJSON() }); result = { success: true, listing: LISTING }; }
      else if (path === "/api/admin/cars-for-sale") result = { success: true, listings: [LISTING, { ...LISTING, id: 13, make: "GMC", model: "Yukon", status: "draft", photos: [], priceCents: null, vin: "" }] };
      await route.fulfill({ json: result });
    });
    return { writes, errors };
  }

  for (const width of [390, 1280]) test(`add a car from the fleet, fix a mistake and save at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const state = await staff(page);
    // The old address still works: it opens the Cars for Sale section under Operations.
    await page.goto("/admin/cars-for-sale");
    await expect(page).toHaveURL(/\/admin\/operations\?tab=cars-for-sale$/);
    await expect(page.getByRole("heading", { name: "Cars for Sale" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Operations", level: 1 })).toBeVisible();
    if (width >= 1024) {
      // In the menu it sits under Operations, after One-Way Rentals, and no longer as a link of its own.
      const links = await page.locator('aside a[href^="/admin/"]').evaluateAll(all => all.map(a => a.getAttribute("href")));
      expect(links.filter(href => href?.includes("cars-for-sale"))).toEqual(["/admin/operations?tab=cars-for-sale"]);
      expect(links.indexOf("/admin/operations?tab=cars-for-sale")).toBe(links.indexOf("/admin/operations?tab=one-way-rentals") + 1);
    }
    await expect(page.getByText("1 of 2 listings are on the website now.")).toBeVisible();
    await expect(page.locator("[data-sale-list] > li")).toHaveCount(2);
    await expect(page.locator("[data-sale-list] > li").nth(1)).toContainText("Call for price");

    await page.getByRole("button", { name: "Add a car" }).click();
    const editor = page.locator("[data-sale-editor]");
    await expect(editor.getByRole("button", { name: "Save listing" })).toBeDisabled();
    await editor.getByLabel("Start from a car already in the system").selectOption("7");
    await expect(editor.getByLabel("Model")).toHaveValue("Model Y");
    await expect(editor.getByLabel("VIN")).toHaveValue("5YJYGDEE1NF123456");
    await expect(editor.getByLabel("Miles")).toHaveValue("31250");
    await expect(editor.locator("[data-sale-photos] li")).toHaveCount(2);

    await editor.getByLabel("Price").fill("about 40k");
    await expect(editor.getByRole("alert")).toContainText("Enter the price as a number");
    await expect(editor.getByRole("button", { name: "Save listing" })).toBeDisabled();
    await editor.getByLabel("Price").fill("$41,900");
    await editor.getByLabel("Description").fill("Clean title.");
    // The second photo becomes the cover, and an uploaded photo is added after it.
    await editor.getByRole("button", { name: "Move photo 2 earlier" }).click();
    await editor.getByLabel("Choose photos").setInputFiles({ name: "front.png", mimeType: "image/png", buffer: PIXEL });
    await expect(editor.locator("[data-sale-photos] li")).toHaveCount(3);
    await editor.getByLabel("Status").selectOption("available");
    await editor.getByRole("button", { name: "Save listing" }).click();
    await expect(editor).toHaveCount(0);
    expect(state.writes).toEqual([
      { method: "POST", path: "/api/admin/cars-for-sale/photos", body: "photos" },
      { method: "POST", path: "/api/admin/cars-for-sale", body: { carId: 7, year: 2022, make: "Tesla", model: "Model Y", trim: "Long Range", color: "White", mileage: 31250, priceCents: 4_190_000,
        vin: "5YJYGDEE1NF123456", fuelType: "Electric", seats: 5, description: "Clean title.", status: "available",
        photos: ["https://example.test/y-2.jpg", "https://example.test/y-1.jpg", "https://example.test/new.jpg"] } },
    ]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(state.errors).toEqual([]);
  });

  test("mark a car sold, and remove a listing only after confirming", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const state = await staff(page);
    await page.goto("/admin/cars-for-sale");
    await page.locator("[data-sale-list] > li").first().getByRole("button").click();
    const editor = page.locator("[data-sale-editor]");
    await expect(editor.getByLabel("Price")).toHaveValue("62500");
    await editor.getByLabel("Status").selectOption("sold");
    await editor.getByRole("button", { name: "Save listing" }).click();
    await expect(editor).toHaveCount(0);
    expect(state.writes).toHaveLength(1);
    expect(state.writes[0]).toMatchObject({ method: "PUT", path: "/api/admin/cars-for-sale/12", body: { status: "sold", priceCents: 6_250_000, make: "Cadillac" } });

    await page.locator("[data-sale-list] > li").first().getByRole("button").click();
    await editor.getByRole("button", { name: "Remove listing" }).click();
    expect(state.writes).toHaveLength(1);
    await editor.getByRole("button", { name: "Keep it" }).click();
    await editor.getByRole("button", { name: "Remove listing" }).click();
    await editor.getByRole("button", { name: "Yes, remove" }).click();
    await expect(editor).toHaveCount(0);
    expect(state.writes[1]).toMatchObject({ method: "DELETE", path: "/api/admin/cars-for-sale/12" });
  });
});
