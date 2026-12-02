import { expect, test, type Page } from "@playwright/test";

// Package prices set by the owner on December 2, 2026. The phone and text agents quote the same prices.
const PRICES = {
  "Basic Detail": "Small $195 · Medium $215 · Large $235",
  "Executive Detail": "Small $305 · Medium $325 · Large $340",
  "Presidential Detail": "Small $450 · Medium $475 · Large $500",
};
const OLD_PRICES = ["$145", "$165", "$185", "$205", "$225", "$240", "$350", "$375"];

async function site(page: Page) {
  await page.route((url) => url.hostname.endsWith("leadconnectorhq.com"), (route) => route.fulfill({ contentType: "text/html", body: "<p>calendar</p>" }));
  await page.route((url) => url.pathname.startsWith("/api/"), (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/public-page-status") return route.fulfill({ json: { path: url.searchParams.get("path"), isPublic: true, canPreview: false } });
    if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: {} });
    return route.fulfill({ json: [] });
  });
}

for (const path of ["/salt-lake-city/detail-shop", "/detail-shop"]) test(`${path} shows the current package prices, cheapest first`, async ({ page }) => {
  await site(page);
  await page.goto(path);
  const packages = page.locator("#packages");
  await expect(packages.getByRole("heading", { level: 3 })).toHaveText(Object.keys(PRICES));
  for (const [name, price] of Object.entries(PRICES)) {
    await expect(packages.locator("div.shadow-sm", { has: page.getByRole("heading", { name }) }).getByText(price, { exact: true })).toBeVisible();
  }
  const text = await page.locator("main").innerText();
  for (const old of OLD_PRICES) expect(text, `old price ${old} is still on the page`).not.toContain(old);
  // Add-on services are unchanged.
  await expect(page.getByText("Odor Removal")).toBeVisible();
  await expect(page.locator("main")).toContainText("$60");
  await expect(page.locator("main")).toContainText("$220");
});

for (const path of ["/salt-lake-city/detail-shop/book", "/detail-shop/book"]) test(`${path} shows the same package prices as the Detail Shop page`, async ({ page }) => {
  await site(page);
  await page.goto(path);
  const list = page.getByTestId("detail-booking-packages");
  for (const [name, price] of Object.entries(PRICES)) await expect(list.locator("div", { hasText: name }).getByText(price, { exact: true })).toBeVisible();
  const text = await page.locator("main").innerText();
  for (const old of OLD_PRICES) expect(text, `old price ${old} is still on the page`).not.toContain(old);
});
