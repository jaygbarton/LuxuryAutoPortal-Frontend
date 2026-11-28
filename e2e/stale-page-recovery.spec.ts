import { expect, test, type Page } from "@playwright/test";

/** Records, from the first script on every load, whether the error screen was ever drawn. */
async function watchForErrorScreen(page: Page) {
  await page.addInitScript(() => {
    const note = () => {
      const text = document.body?.innerText || "";
      if (/Something went wrong|Failed to fetch dynamically imported module/i.test(text)) window.sessionStorage.setItem("test:error-screen-seen", "1");
    };
    new MutationObserver(note).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  });
}

async function publicApi(page: Page) {
  await page.route(url => url.pathname.startsWith("/api/"), route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/public-page-status") return route.fulfill({ json: { isPublic: true, canPreview: false } });
    if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: {} });
    return route.fulfill({ json: [] });
  });
}

test("a page file that is gone after a release reloads onto the new one without showing an error", async ({ page }) => {
  await publicApi(page);
  await watchForErrorScreen(page);
  // The page's file is "not found" until the page has been reloaded once, like a tab opened before a release.
  let pageFileRequests = 0;
  await page.route(/\/src\/pages\/cybercab\.tsx/, route => {
    pageFileRequests++;
    const reloaded = new URL(page.url()).searchParams.has("appRefresh") || page.url().includes("appRefresh");
    return pageFileRequests <= 2 && !reloaded ? route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" }) : route.continue();
  });
  await page.goto("/salt-lake-city/cybercab");
  await expect(page.getByTestId("cybercab-us-map")).toBeVisible({ timeout: 20000 });
  expect(pageFileRequests).toBeGreaterThanOrEqual(2);
  expect(await page.evaluate(() => window.sessionStorage.getItem("test:error-screen-seen"))).toBeNull();
  // The marker the reload used is tidied out of the address.
  await expect.poll(() => page.url()).not.toContain("appRefresh");
  expect(new URL(page.url()).pathname).toBe("/salt-lake-city/cybercab");
});

test("a page file that stays missing ends on the error screen instead of reloading forever", async ({ page }) => {
  await publicApi(page);
  let loads = 0;
  page.on("request", request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) loads++; });
  await page.route(/\/src\/pages\/cybercab\.tsx/, route => route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" }));
  await page.goto("/salt-lake-city/cybercab");
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("button", { name: "Reload Page" })).toBeVisible();
  // The first load plus two automatic reloads, then it stops.
  expect(loads).toBe(3);
  await page.waitForTimeout(1500);
  expect(loads).toBe(3);
});
