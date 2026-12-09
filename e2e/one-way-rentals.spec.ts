import { expect, test, type Page } from "@playwright/test";

/**
 * One-Way Rentals, with the server mocked: every page at phone and desktop
 * width, and the paths a driver, an owner and staff take through it.
 */
const API = "/api/one-way-rentals";

const trip = (over: Record<string, unknown> = {}) => ({
  id: 1, ownerId: 7, ownerName: "Golden Luxury Auto", year: 2024, make: "BMW", model: "X5", vehicleType: "suv", seats: 5, transmission: "Automatic",
  images: [], originCity: "Salt Lake City", originState: "UT", originArea: "SLC Airport", destCity: "Las Vegas", destState: "NV", destArea: "The Strip",
  earliestPickup: "2030-06-01", latestDropoff: "2030-06-10", daysAllowed: 3, extraDaysAvailable: 2, extraDayPrice: 40, pricePerDay: 1,
  milesAllowed: 600, distanceMiles: 420, fuelReimbursement: 50, deposit: 250, minAge: 21,
  description: "A clean SUV that needs to be in Las Vegas.", ownerTerms: "Return with a full tank.", isPromo: true, status: "open", createdAt: "2030-05-01T12:00:00.000Z",
  ...over,
});
const TRIPS = [
  trip(),
  trip({ id: 2, year: 2023, make: "Mercedes-Benz", model: "Sprinter", vehicleType: "van", seats: 12, originCity: "Denver", originState: "CO", originArea: "Downtown",
    destCity: "Salt Lake City", destState: "UT", destArea: "Diamond Parking", pricePerDay: 5, deposit: 500, isPromo: false }),
  trip({ id: 3, year: 2022, make: "Winnebago", model: "View", vehicleType: "rv", seats: 4, originCity: "Phoenix", originState: "AZ", originArea: "Sky Harbor",
    destCity: "Denver", destState: "CO", destArea: "Airport", pricePerDay: 25, deposit: 1000, minAge: 25, isPromo: false }),
];
const request = (over: Record<string, unknown> = {}) => ({
  id: 11, tripId: 1, driverId: 5, ownerId: 7, pickupDate: "2030-06-02", dropoffDate: "2030-06-05", baseDays: 3, extraDays: 0, relocationFee: 3, deposit: 250, totalDue: 253,
  agreedTerms: true, paymentStatus: "unpaid", status: "pending", driverNote: "", paymentLink: null, paidAt: null, createdAt: "2030-05-20T12:00:00.000Z", trip: TRIPS[0], photos: [],
  ...over,
});
const driver = { id: 5, email: "driver@example.com", fullName: "Dana Driver", phone: "801-555-0100", dateOfBirth: "1990-01-01", driverStatus: "pending", hasLicenseFront: true, hasLicenseBack: false };
const me = (roles: { admin?: boolean; owner?: boolean } = {}) => ({
  success: true, user: { id: 5, email: "driver@example.com", name: "Dana Driver" },
  profile: { fullName: "Dana Driver", phone: "801-555-0100", dateOfBirth: "1990-01-01", hasLicenseFront: false, hasLicenseBack: false, driverStatus: "pending", isOwner: !!roles.owner },
  roles: { admin: !!roles.admin, owner: !!roles.owner }, unread: 1,
});
const OVERVIEW = {
  success: true, stats: { openTrips: 3, requestsThisMonth: 2, paidRevenue: 3 },
  applications: [{ id: 21, userId: 9, email: "fleet@example.com", companyName: "Wasatch Fleet", contactName: "Sam Owner", phone: "801-555-0111", website: "", city: "Salt Lake City", fleetSize: "6-20", message: "We move cars every week.", status: "pending", createdAt: "2030-05-02T12:00:00.000Z" }],
  drivers: [driver], trips: TRIPS.map((t, i) => ({ ...t, locked: i === 0 })),
  requests: [request({ paymentStatus: "paid", paidAt: "2030-05-21T12:00:00.000Z", driver })],
  messages: [{ id: 31, name: "Pat Asker", email: "pat@example.com", message: "Do you deliver to Boise?", handledAt: null, createdAt: "2030-05-03T12:00:00.000Z" }],
  alerts: [{ id: 41, email: "alert@example.com", fromCity: "Salt Lake City, UT", toCity: "Las Vegas, NV", handledAt: null, createdAt: "2030-05-04T12:00:00.000Z" }],
  setup: { sectionPublic: true, paymentsConnected: false, paymentCheckReady: false },
};

type Options = { signedIn?: boolean; admin?: boolean; owner?: boolean; portal?: boolean; isPublic?: boolean; canPreview?: boolean; paymentsConnected?: boolean; requests?: any[] };

async function site(page: Page, options: Options = {}) {
  const calls: { method: string; path: string; body: any }[] = [], errors: string[] = [];
  const state = { requests: options.requests ?? [request()] };
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route((url) => url.pathname.startsWith("/api/"), (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    const ok = (json: Record<string, unknown> = {}) => route.fulfill({ json: { success: true, ...json } });
    if (url.pathname === "/api/public-page-status")
      return route.fulfill({ json: { path: url.searchParams.get("path"), canPreview: !!options.canPreview,
        isPublic: options.isPublic !== false || url.searchParams.get("path") !== "/one-way-rentals" } });
    // The staff portal needs the site's own signed-in administrator; the public pages are tested signed out of it.
    if (options.portal && url.pathname === "/api/auth/me")
      return route.fulfill({ json: { user: { id: 1, email: "admin@example.test", fullname: "Pat Staff", name: "Pat Staff", roleName: "Admin", isAdmin: true, isEmployee: false, isClient: false, effectiveTimezone: "America/Denver" } } });
    if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: {} });
    if (!url.pathname.startsWith(API)) return route.fulfill({ json: options.portal ? { success: true, data: [], events: [], notifications: [], unreadCount: 0, total: 0, count: 0 } : [] });
    const path = url.pathname.slice(API.length);
    if (method !== "GET") calls.push({ method, path, body: req.postDataJSON?.() ?? null });
    const signedOut = () => route.fulfill({ status: 401, json: { success: false, error: "Please sign in to continue." } });

    if (path === "/setup") return ok({ paymentsConnected: !!options.paymentsConnected });
    if (path === "/trips") return ok({ trips: TRIPS });
    const one = path.match(/^\/trips\/(\d+)$/);
    if (one) {
      const found = TRIPS.find((t) => t.id === Number(one[1]));
      return found ? ok({ trip: found, mine: null }) : route.fulfill({ status: 404, json: { success: false, error: "This trip is no longer available." } });
    }
    if (path === "/alerts" || path === "/messages") return ok();
    if (!options.signedIn) return signedOut();

    if (path === "/me") return route.fulfill({ json: me(options) });
    if (path === "/me/profile" || path === "/me/license") return ok({ profile: { ...me(options).profile, hasLicenseFront: true } });
    if (path === "/requests" && method === "POST") {
      const saved = request({ id: 12, ...req.postDataJSON() });
      state.requests = [saved, ...state.requests];
      return ok({ request: saved, paymentLink: null, paymentError: false, paymentsConnected: !!options.paymentsConnected });
    }
    if (path === "/requests/mine") return ok({ requests: state.requests });
    const cancel = path.match(/^\/requests\/(\d+)\/cancel$/);
    if (cancel) {
      state.requests = state.requests.map((r) => (r.id === Number(cancel[1]) ? { ...r, status: "cancelled" } : r));
      return ok({ request: state.requests.find((r) => r.id === Number(cancel[1])) });
    }
    if (/^\/requests\/\d+\/photos$/.test(path)) return method === "GET" ? ok({ photos: [] }) : ok({ photo: { id: 51, requestId: 11, phase: "pickup", url: "/api/one-way-rentals/photos/51", createdAt: null } });
    if (/^\/requests\/\d+\/status$/.test(path)) return ok({ request: request({ paymentStatus: "paid", status: req.postDataJSON().status }) });
    if (path === "/notifications") return ok({ notifications: [{ id: 61, title: "Request saved — awaiting payment", body: "Salt Lake City → Las Vegas", link: "/one-way-rentals/my-trips", read: false, createdAt: "2030-05-20T12:00:00.000Z" }] });
    if (path === "/notifications/read") return ok();
    if (path === "/owner-applications/mine") return ok({ application: null });
    if (path === "/owner-applications") return ok({ application: { id: 22, companyName: req.postDataJSON().companyName, status: "pending", createdAt: null } });
    if (path === "/owner/trips") return method === "GET" ? ok({ trips: TRIPS.map((t, i) => ({ ...t, locked: i === 0 })) }) : ok({ trip: trip({ id: 9, ...req.postDataJSON() }) });
    if (/^\/owner\/trips\/\d+/.test(path)) return ok({ trip: TRIPS[1] });
    if (path === "/owner/requests") return ok({ requests: OVERVIEW.requests });
    if (path === "/admin/overview") return options.admin ? route.fulfill({ json: OVERVIEW }) : route.fulfill({ status: 403, json: { success: false, error: "Staff only." } });
    if (path.startsWith("/admin/")) return ok();
    return route.fulfill({ status: 404, json: { success: false, error: "Not found" } });
  });
  return { calls, errors, state };
}

/** No sideways scrolling, one main heading, nothing thrown, and the site's own header and footer. */
async function looksRight(page: Page, errors: string[]) {
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("nav").first()).toBeVisible();
  await expect(page.locator("footer")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "page scrolls sideways").toBeLessThanOrEqual(1);
  // The section never names another relocation marketplace.
  expect(await page.locator("body").innerText()).not.toMatch(new RegExp(["imo", "ova"].join(""), "i"));
  expect(errors).toEqual([]);
  // OWR_SHOTS=<folder> saves a picture of each page for a person to look over.
  if (process.env.OWR_SHOTS) {
    // Parts of a page fade in as they come into view, so walk down the page first.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((done) => setTimeout(done, 120)); }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(900);
    const name = new URL(page.url()).pathname.replace(/^\/one-way-rentals\/?/, "").replace(/\//g, "-") || "home";
    await page.screenshot({ path: `${process.env.OWR_SHOTS}/${name}-${page.viewportSize()?.width}.png`, fullPage: true });
  }
}

const PUBLIC_PAGES: [string, RegExp][] = [
  ["/one-way-rentals", /./],
  ["/one-way-rentals/trips", /./],
  ["/one-way-rentals/trips/1", /BMW X5/],
  ["/one-way-rentals/how-it-works", /./],
  ["/one-way-rentals/list-your-vehicle", /./],
  ["/one-way-rentals/terms", /./],
  ["/one-way-rentals/privacy", /./],
  ["/one-way-rentals/about", /./],
  ["/one-way-rentals/contact", /./],
];
const SIGNED_IN_PAGES = ["/one-way-rentals/book/1", "/one-way-rentals/my-trips", "/one-way-rentals/account", "/one-way-rentals/notifications", "/one-way-rentals/supplier"];

for (const width of [390, 1280]) {
  test(`every public page at ${width}px`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 900 });
    const { errors } = await site(page);
    for (const [path, heading] of PUBLIC_PAGES) {
      await page.goto(path);
      await expect(page.locator("h1"), path).toContainText(heading);
      await looksRight(page, errors);
    }
  });

  test(`every signed-in page at ${width}px`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 900 });
    const { errors } = await site(page, { signedIn: true, admin: true, owner: true });
    for (const path of SIGNED_IN_PAGES) {
      await page.goto(path);
      await expect(page.locator("h1"), path).toBeVisible();
      await looksRight(page, errors);
    }
  });
}

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const sent = (calls: { method: string; path: string; body: any }[], method: string, path: string) => calls.find((c) => c.method === method && c.path === path);

for (const width of [390, 1280]) test(`finding a trip: city search, filters and a deal alert at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { calls, errors } = await site(page);
  await page.goto("/one-way-rentals");

  // Typing two letters offers cities, the ones with trips first.
  await page.getByTestId("owr-city-from-input").fill("Salt");
  await page.getByRole("option", { name: /Salt Lake City, UT/ }).first().click();
  await expect(page.getByTestId("owr-city-from-input")).toHaveValue("Salt Lake City, UT");
  await page.getByTestId("owr-search-submit").click();
  await expect(page).toHaveURL(/\/one-way-rentals\/trips\?from=Salt\+Lake\+City%2C\+UT$/);
  await expect(page.getByTestId("owr-trip-count")).toHaveText("1 deal found");
  await expect(page.getByTestId("owr-trip-card-1")).toBeVisible();
  await expect(page.getByTestId("owr-trip-card-2")).toHaveCount(0);

  // Filters narrow the full list.
  await page.goto("/one-way-rentals/trips");
  await expect(page.getByTestId("owr-trip-count")).toHaveText("3 deals found");
  await page.getByTestId("owr-filter-type-rv").click();
  await expect(page.getByTestId("owr-trip-count")).toHaveText("1 deal found");
  await expect(page.getByTestId("owr-trip-card-3")).toBeVisible();

  // A city with no trips offers a deal alert, filled in with that city.
  await page.goto("/one-way-rentals/trips");
  await page.getByTestId("owr-city-from-input").fill("Boise");
  await page.getByTestId("owr-city-from-alert").click();
  await expect(page).toHaveURL(/alertFrom=Boise.*#deal-alerts$/);
  await expect(page.getByTestId("owr-deal-alert-from")).toHaveValue(/Boise/);
  await page.getByTestId("owr-deal-alert-to").fill("Las Vegas, NV");
  await page.getByTestId("owr-deal-alert-email").fill("alert@example.com");
  await page.getByTestId("owr-deal-alert-submit").click();
  await expect(page.getByTestId("owr-deal-alert-saved")).toBeVisible();
  expect(sent(calls, "POST", "/alerts")?.body).toMatchObject({ email: "alert@example.com", toCity: "Las Vegas, NV" });

  // The questions and the contact form.
  await expect(page.getByTestId("owr-faq").getByRole("button")).toHaveCount(14);
  await page.goto("/one-way-rentals/contact");
  await page.getByTestId("owr-contact-name").fill("Pat Asker");
  await page.getByTestId("owr-contact-email-input").fill("pat@example.com");
  await page.getByTestId("owr-contact-message").fill("Do you deliver to Boise?");
  await page.getByTestId("owr-contact-submit").click();
  await expect(page.getByTestId("owr-contact-sent")).toBeVisible();
  expect(sent(calls, "POST", "/messages")?.body).toMatchObject({ name: "Pat Asker", email: "pat@example.com", message: "Do you deliver to Boise?" });
  expect(errors).toEqual([]);
});

test("a visitor is sent to the site's own sign-in and comes back to the trip", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await site(page);
  await page.goto("/one-way-rentals/trips/1");
  await expect(page.getByTestId("owr-trip-sign-in")).toHaveAttribute("href", "/admin/login?next=%2Fone-way-rentals%2Fbook%2F1");
  await expect(page.getByTestId("owr-nav-sign-up")).toHaveAttribute("href", /^\/signup\?next=%2Fone-way-rentals/);
  // A page that needs an account says so instead of showing an empty screen.
  await page.goto("/one-way-rentals/my-trips");
  await expect(page.locator("main").getByRole("link", { name: /sign in/i }).first()).toHaveAttribute("href", "/admin/login?next=%2Fone-way-rentals%2Fmy-trips");
});

for (const width of [390, 1280]) test(`a driver requests a trip, then cancels it at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const { calls, errors } = await site(page, { signedIn: true, requests: [] });
  await page.goto("/one-way-rentals/trips/1");
  await page.getByTestId("owr-trip-request").click();
  await expect(page).toHaveURL(/\/one-way-rentals\/book\/1$/);

  // The price shown follows the rule: daily price x included days + extra days x extra-day price, plus the deposit.
  await expect(page.getByTestId("owr-quote-fee")).toHaveText("$3");
  await page.getByTestId("owr-pickup-date").fill("2030-06-02");
  await page.getByTestId("owr-extra-days").fill("1");
  await expect(page.getByTestId("owr-quote-fee")).toHaveText("$43");
  await expect(page.getByTestId("owr-quote-deposit")).toHaveText("$250");
  await expect(page.getByTestId("owr-quote-total")).toHaveText("$293");
  await expect(page.getByTestId("owr-payments-not-connected")).toBeVisible();
  await expect(page.getByTestId("owr-booking-rules")).toContainText("returned within 14 days");

  await expect(page.getByTestId("owr-book-submit")).toBeDisabled();
  await page.getByTestId("owr-agree").click();
  await page.getByTestId("owr-book-submit").click();
  await expect(page).toHaveURL(/\/one-way-rentals\/my-trips$/);
  expect(sent(calls, "POST", "/requests")?.body).toMatchObject({ tripId: 1, pickupDate: "2030-06-02", extraDays: 1, agreedTerms: true });

  await expect(page.getByTestId("owr-my-trip-12")).toContainText("Salt Lake City");
  await page.getByTestId("owr-cancel-12").click();
  await expect(page.getByTestId("owr-cancel-dialog")).toBeVisible();
  await page.getByTestId("owr-cancel-confirm").click();
  await expect(page.getByTestId("owr-my-trip-12")).toContainText(/cancelled/i);
  expect(sent(calls, "POST", "/requests/12/cancel")).toBeTruthy();
  expect(errors).toEqual([]);
});

test("a driver saves their profile, uploads a license and adds trip photos", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const { calls, errors } = await site(page, { signedIn: true });
  await page.goto("/one-way-rentals/account");
  await page.getByTestId("owr-profile-name").fill("Dana R. Driver");
  await page.getByTestId("owr-profile-save").click();
  await expect.poll(() => sent(calls, "PUT", "/me/profile")?.body?.fullName).toBe("Dana R. Driver");
  await page.getByTestId("owr-license-input-front").setInputFiles({ name: "front.png", mimeType: "image/png", buffer: PNG });
  await expect.poll(() => sent(calls, "POST", "/me/license")?.body?.side).toBe("front");
  expect(sent(calls, "POST", "/me/license")?.body.file).toMatch(/^data:image\/png;base64,/);

  await page.goto("/one-way-rentals/my-trips");
  await page.getByTestId("owr-photos-button-11").click();
  await page.getByTestId("owr-photo-input-pickup-11").setInputFiles({ name: "pickup.png", mimeType: "image/png", buffer: PNG });
  await expect.poll(() => sent(calls, "POST", "/requests/11/photos")?.body?.phase).toBe("pickup");
  expect(errors).toEqual([]);
});

test("an owner applies, then manages listings and paid requests", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const visitor = await site(page, { signedIn: true });
  await page.goto("/one-way-rentals/list-your-vehicle");
  await page.getByTestId("owr-application-company").fill("Wasatch Fleet");
  await page.getByTestId("owr-application-contact").fill("Sam Owner");
  await page.getByTestId("owr-application-phone").fill("801-555-0111");
  await page.getByTestId("owr-application-city").fill("Salt Lake City");
  await page.getByTestId("owr-application-submit").click();
  await expect.poll(() => sent(visitor.calls, "POST", "/owner-applications")?.body?.companyName).toBe("Wasatch Fleet");
  // Someone who is not an approved owner cannot open the dashboard.
  await page.goto("/one-way-rentals/supplier");
  await expect(page.getByTestId("owr-listings")).toHaveCount(0);

  await page.unrouteAll({ behavior: "ignoreErrors" });
  const owner = await site(page, { signedIn: true, owner: true });
  await page.goto("/one-way-rentals/supplier");
  await expect(page.getByTestId("owr-listing-1")).toContainText("A confirmed booking locks this trip");
  await expect(page.getByTestId("owr-listing-edit-1")).toBeDisabled();
  await page.getByTestId("owr-listing-edit-2").click();
  await expect(page.getByTestId("owr-trip-form")).toBeVisible();
  await page.getByTestId("owr-trip-save").click();
  await expect.poll(() => sent(owner.calls, "PUT", "/owner/trips/2")?.body?.make).toBe("Mercedes-Benz");
  await page.getByTestId("owr-request-approved-11").click();
  await expect.poll(() => sent(owner.calls, "POST", "/requests/11/status")?.body).toEqual({ status: "approved" });
  expect(owner.errors).toEqual([]);
});

const PORTAL = "/admin/operations?tab=one-way-rentals";

test("staff run the section from the portal: Operations > One-Way Rentals", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { calls, errors } = await site(page, { signedIn: true, admin: true, portal: true });
  await page.goto(PORTAL);
  const tab = page.locator("[data-one-way-rentals]");
  await expect(tab.locator("[data-owr-figures]")).toContainText("Open listings");
  // The side menu lists it under Operations, next to Direct Bookings.
  await expect(page.locator('a[href="/admin/operations?tab=one-way-rentals"]').first()).toContainText("One-Way Rentals");

  // Requests: a paid request waits for approval; the driver's details open underneath.
  await expect(tab.locator('[data-menu-count="requests"]')).toHaveText("1");
  const row = tab.locator('[data-owr-request="11"]');
  await expect(row).toContainText("Dana Driver");
  await row.locator('[data-owr-request-open="11"]').click();
  await expect(tab.locator('[data-owr-request-details="11"]')).toContainText("driver@example.com");
  await row.locator('[data-owr-request-action="approved-11"]').click();
  await expect.poll(() => sent(calls, "POST", "/requests/11/status")?.body).toEqual({ status: "approved" });

  // Listings: staff post and edit trips with the same form owners use; a confirmed booking locks a trip.
  await tab.locator('[data-owr-view-button="listings"]').click();
  await expect(page).toHaveURL(/tab=one-way-rentals&view=listings/);
  await expect(tab.locator('[data-owr-listing="1"]')).toContainText("A confirmed booking locks this listing");
  await expect(tab.locator('[data-owr-listing-edit="1"]')).toBeDisabled();
  await tab.locator('[data-owr-listing-edit="2"]').click();
  await page.getByTestId("owr-trip-save").click();
  await expect.poll(() => sent(calls, "PUT", "/owner/trips/2")?.body?.make).toBe("Mercedes-Benz");
  await tab.locator('[data-owr-listing-status="2"]').click();
  await expect.poll(() => sent(calls, "POST", "/admin/trips/2/status")?.body?.status).toBeTruthy();

  await tab.locator('[data-owr-view-button="suppliers"]').click();
  await tab.locator('[data-owr-supplier-action="approved-21"]').click();
  await expect.poll(() => sent(calls, "POST", "/admin/applications/21")?.body).toEqual({ status: "approved" });
  await tab.locator('[data-owr-view-button="drivers"]').click();
  await tab.locator('[data-owr-driver-action="approved-5"]').click();
  await expect.poll(() => sent(calls, "POST", "/admin/drivers/5")?.body).toEqual({ status: "approved" });
  await tab.locator('[data-owr-view-button="messages"]').click();
  await expect(tab.locator('[data-owr-inbox-row="31"]')).toContainText("Do you deliver to Boise?");
  await tab.locator('[data-owr-inbox-handle="31"]').click();
  await expect.poll(() => sent(calls, "POST", "/admin/inbox/messages/31")?.body).toEqual({ handled: true });
  await tab.locator('[data-owr-view-button="alerts"]').click();
  await expect(tab.locator('[data-owr-inbox-row="41"]')).toContainText("Las Vegas, NV");

  // Setup: what is still to do before the section can take payments.
  await tab.locator('[data-owr-view-button="setup"]').click();
  await expect(tab.locator("[data-owr-setup]")).toContainText("GHL_PRIVATE_INTEGRATION_TOKEN");
  await expect(tab.locator("[data-owr-webhook]")).toContainText("/api/one-way-rentals/ghl/workflow");
  expect(await page.locator("body").innerText()).not.toMatch(new RegExp(["imo", "ova"].join(""), "i"));
  expect(errors).toEqual([]);
});

for (const width of [390, 1280]) {
  test(`the portal tab fits at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 900 });
    const { errors } = await site(page, { signedIn: true, admin: true, portal: true });
    for (const view of ["requests", "listings", "drivers", "suppliers", "messages", "alerts", "setup"]) {
      await page.goto(`${PORTAL}&view=${view}`);
      await expect(page.locator(`[data-owr-view="${view}"]`)).toBeVisible();
      await expect(page.locator("[data-owr-figures]")).toBeVisible();
      if (view === "requests") await page.locator('[data-owr-request-open="11"]').click();
      if (view === "listings") { await page.locator("[data-owr-post-trip]").click(); await expect(page.getByTestId("owr-trip-form")).toBeVisible(); }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${view} scrolls sideways`).toBeLessThanOrEqual(1);
      if (process.env.OWR_SHOTS) await page.screenshot({ path: `${process.env.OWR_SHOTS}/portal-${view}-${width}.png`, fullPage: true });
    }
    expect(errors).toEqual([]);
  });
}

test("the old staff address on the public section leads to the portal", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await site(page, { signedIn: true, admin: true, portal: true });
  await page.goto("/one-way-rentals/admin");
  await expect(page).toHaveURL(/\/admin\/operations\?tab=one-way-rentals/);
  await expect(page.locator("[data-one-way-rentals]")).toBeVisible();
  // On the public pages an administrator gets one link across to the portal, and no staff screen.
  await page.goto("/one-way-rentals/my-trips");
  await expect(page.getByTestId("owr-section-links").getByRole("link", { name: "Staff portal" })).toHaveAttribute("href", PORTAL);
});

test("the section stays hidden until it is switched on", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await site(page, { isPublic: false });
  await page.goto("/salt-lake-city");
  await expect(page.locator('nav a[href="/salt-lake-city/fleet"]').first()).toBeVisible();
  await page.getByTestId("button-nav-pages").hover();
  await expect(page.getByTestId("link-nav-pages-ev-charging")).toBeVisible();
  await expect(page.locator('a[href="/one-way-rentals"]')).toHaveCount(0);
  await page.goto("/one-way-rentals");
  await expect(page.getByTestId("owr-hero")).toHaveCount(0);
  await expect(page.getByTestId("owr-search")).toHaveCount(0);
});

test("the menu lists One-Way Rentals under Pages, and the home page names it among what we do", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { errors } = await site(page);
  await page.goto("/salt-lake-city");
  // Not a top-level link of its own.
  await expect(page.getByTestId("link-nav-one-way-rentals")).toHaveCount(0);
  await page.getByTestId("button-nav-pages").hover();
  await expect(page.getByTestId("link-nav-pages-one-way-rentals")).toHaveAttribute("href", "/one-way-rentals");
  const split = page.locator("#business-split");
  await expect(split.locator("#business-split-title")).toContainText("Many ways to go further.");
  await expect(split).not.toContainText("Two ways");
  await expect(split.getByTestId("home-more-one-way-rentals")).toHaveAttribute("href", "/one-way-rentals");
  await expect(split.getByTestId("home-more-detail-shop")).toHaveAttribute("href", "/salt-lake-city/detail-shop");
  // Cybercab comes first, One-Way Rentals last, and EV Charging is no longer in this row (it is still under Pages).
  await expect(split.getByTestId("home-more-cybercab")).toHaveAttribute("href", "/salt-lake-city/cybercab");
  await expect(split.getByTestId("home-more-ev-charging")).toHaveCount(0);
  const order = await split.locator("[data-testid='home-more-services'] a").evaluateAll(links => links.map(link => link.getAttribute("data-testid")));
  expect([order[0], order.at(-1)]).toEqual(["home-more-cybercab", "home-more-one-way-rentals"]);
  if (process.env.OWR_SHOTS) { await split.scrollIntoViewIfNeeded(); await split.screenshot({ path: `${process.env.OWR_SHOTS}/home-split-1280.png` }); }
  // Inside the section, Pages stays lit.
  await page.getByTestId("link-nav-pages-one-way-rentals").click();
  await expect(page).toHaveURL(/\/one-way-rentals$/);
  await page.goto("/one-way-rentals/trips");
  await expect(page.getByTestId("button-nav-pages")).toHaveCSS("color", "rgb(196, 144, 0)");
  // A city that does not offer a service does not list it.
  await page.goto("/wilmington-nc");
  await expect(page.locator("#business-split").getByTestId("home-more-one-way-rentals")).toHaveAttribute("href", "/one-way-rentals");
  await expect(page.locator("#business-split").getByTestId("home-more-cybercab")).toHaveCount(0); // Cybercab is a Salt Lake City page
  await expect(page.locator("#business-split").getByTestId("home-more-detail-shop")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/salt-lake-city");
  await expect(page.locator("#business-split").getByTestId("home-more-one-way-rentals")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  if (process.env.OWR_SHOTS) { await page.getByTestId("home-more-services").scrollIntoViewIfNeeded(); await page.getByTestId("home-more-services").screenshot({ path: `${process.env.OWR_SHOTS}/home-more-390.png` }); }
  expect(errors).toEqual([]);
});
