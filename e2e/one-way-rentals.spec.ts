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
  drivers: [driver], trips: TRIPS,
  requests: [request({ paymentStatus: "paid", paidAt: "2030-05-21T12:00:00.000Z", driver })],
  messages: [{ id: 31, name: "Pat Asker", email: "pat@example.com", message: "Do you deliver to Boise?", handledAt: null, createdAt: "2030-05-03T12:00:00.000Z" }],
  alerts: [{ id: 41, email: "alert@example.com", fromCity: "Salt Lake City, UT", toCity: "Las Vegas, NV", handledAt: null, createdAt: "2030-05-04T12:00:00.000Z" }],
  setup: { sectionPublic: true, paymentsConnected: false, paymentCheckReady: false },
};

type Options = { signedIn?: boolean; admin?: boolean; owner?: boolean; isPublic?: boolean; canPreview?: boolean; paymentsConnected?: boolean; requests?: any[] };

async function site(page: Page, options: Options = {}) {
  const calls: { method: string; path: string; body: any }[] = [], errors: string[] = [];
  const state = { requests: options.requests ?? [request()] };
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route((url) => url.pathname.startsWith("/api/"), (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    const ok = (json: Record<string, unknown> = {}) => route.fulfill({ json: { success: true, ...json } });
    if (url.pathname === "/api/public-page-status")
      return route.fulfill({ json: { path: url.searchParams.get("path"), isPublic: options.isPublic !== false, canPreview: !!options.canPreview } });
    if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: {} });
    if (!url.pathname.startsWith(API)) return route.fulfill({ json: [] });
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
  expect(await page.locator("body").innerText()).not.toMatch(/imoova/i);
  expect(errors).toEqual([]);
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
const SIGNED_IN_PAGES = ["/one-way-rentals/book/1", "/one-way-rentals/my-trips", "/one-way-rentals/account", "/one-way-rentals/notifications", "/one-way-rentals/supplier", "/one-way-rentals/admin"];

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
