import { expect, test, type Page } from "@playwright/test";

const PAGE = "/salt-lake-city/ev-charging";

async function site(page: Page) {
  const posts: any[] = [], errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route((url) => url.pathname.startsWith("/api/"), (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/contact") { posts.push(route.request().postDataJSON()); return route.fulfill({ status: 201, json: { success: true } }); }
    if (url.pathname === "/api/public-page-status") return route.fulfill({ json: { path: url.searchParams.get("path"), isPublic: true, canPreview: false } });
    if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: {} });
    return route.fulfill({ json: [] });
  });
  return { posts, errors };
}

test("listed under Pages in Salt Lake City and Wilmington", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await site(page);
  for (const city of ["/salt-lake-city", "/wilmington-nc"]) {
    await page.goto(city);
    await page.getByTestId("button-nav-pages").hover();
    await expect(page.getByTestId("link-nav-pages-ev-charging")).toHaveAttribute("href", `${city}/ev-charging`);
  }
  await page.getByTestId("link-nav-pages-ev-charging").click();
  await expect(page).toHaveURL(/\/wilmington-nc\/ev-charging$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("The future moves");
});

for (const width of [390, 1280]) test(`charging investment page: calculator and inquiry at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const state = await site(page);
  await page.goto(PAGE);
  await expect(page).toHaveTitle("EV Charging Stations | Golden Luxury Auto");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Own the infrastructure behind it.");

  const results = page.getByTestId("charging-returns");
  await expect(results.getByTestId("result-investment")).toHaveText("$110,000");
  await expect(results.getByTestId("result-profit-a-month")).toHaveText("$2,650");
  await expect(results.getByTestId("result-earned-back-in")).toHaveText("3.5 years");
  await page.getByRole("button", { name: "Busy site · 6 h/day" }).click();
  await expect(page.getByRole("button", { name: "Busy site · 6 h/day" })).toHaveAttribute("aria-pressed", "true");
  await expect(results.getByTestId("result-earned-back-in")).toHaveText("2.0 years");
  await page.getByTestId("input-hoursPerDay").fill("0.5");
  await expect(results.getByTestId("result-earned-back-in")).toHaveText("Not at these numbers");
  await page.getByRole("button", { name: "Reset to the example" }).click();
  await expect(results.getByTestId("result-earned-back-in")).toHaveText("3.5 years");

  const form = page.getByTestId("form-ev-charging");
  await form.getByLabel("Full name").fill("Test Investor");
  await form.getByLabel("Email").fill("investor@example.test");
  await form.getByLabel("Amount you're considering").selectOption("$50,000 – $150,000");
  await form.getByLabel("Questions or notes (optional)").fill("Interested in a site near St. George.");
  await page.getByTestId("button-ev-charging-submit").click();
  await expect(page.getByRole("status")).toContainText("Thank you, Test");
  expect(state.posts).toEqual([{
    name: "Test Investor", email: "investor@example.test", subject: "EV charging investment inquiry",
    message: "Interested in investing in EV charging stations.\nAmount considered: $50,000 – $150,000\n\nInterested in a site near St. George.",
  }]);
  // The station operator is not named or linked anywhere; questions come to GLA.
  await expect(page.locator("#invest").getByRole("link", { name: "1-800-346-1394" })).toHaveAttribute("href", "tel:+18003461394");
  const html = (await page.content()).toLowerCase();
  expect(html).not.toContain("emc");
  expect(html).not.toContain("435 229");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(state.errors).toEqual([]);
});
