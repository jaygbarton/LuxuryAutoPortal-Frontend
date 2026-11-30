import { expect, test, type Page } from "@playwright/test";

// HR → Commissions with fixture data only: the page is personal and reads two endpoints.
const thisMonth = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
const shift = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number); const i = y * 12 + m - 1 + by;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
};
const trend = (month: string, amounts: number[]) => amounts.map((amount, i) => ({ month: shift(month, i - 5), amount }));

function summary(month: string, linked = true) {
  return {
    employee: linked ? { id: 41, name: "Driver One" } : null,
    month, monthLabel: month, inProgress: month === thisMonth(), throughDay: month === thisMonth() ? 20 : null,
    comparisonLabel: "October 1–20",
    totals: { amount: 80.5, entries: 3, paid: 25, unpaid: 55.5, pendingAmount: 15, pendingForms: 1, previous: 70, average: 70, trend: trend(month, [40, 50, 90, 70, 60, 80.5]) },
    types: linked ? [
      { type: "Parking Airport", amount: 40.5, entries: 2, paid: 25, unpaid: 15.5, pendingAmount: 0, pendingForms: 0, previous: 20, average: 30, trend: trend(month, [20, 30, 40, 30, 20, 40.5]),
        records: [{ id: 1, date: `${month}-03`, amount: 25, isPaid: true, remarks: "" }, { id: 2, date: `${month}-12`, amount: 15.5, isPaid: false, remarks: "SLC airport run for the Yukon" }], forms: [] },
      { type: "Ski Rack's", amount: 40, entries: 1, paid: 0, unpaid: 40, pendingAmount: 15, pendingForms: 1, previous: 40, average: null, trend: trend(month, [0, 0, 0, 0, 40, 40]),
        records: [{ id: 3, date: `${month}-04`, amount: 40, isPaid: false, remarks: "" }],
        forms: [{ id: 9, date: `${month}-15`, amount: 15, status: "pending", car: "2023 GMC Yukon - U31NYB", declineReason: null },
          { id: 10, date: `${month}-16`, amount: 22.4, status: "declined", car: "2021 Tesla Model Y", declineReason: "No receipt attached" }] },
      { type: "Relist Car", amount: 0, entries: 0, paid: 0, unpaid: 0, pendingAmount: 0, pendingForms: 0, previous: 0, average: 10, trend: trend(month, [30, 0, 0, 0, 0, 0]), records: [], forms: [] },
    ] : [],
  };
}

async function fixture(page: Page, options: { linked?: boolean; failFirst?: boolean } = {}) {
  const reads: string[] = [], errors: string[] = [];
  let failures = options.failFirst ? 1 : 0;
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const url = new URL(route.request().url()), path = url.pathname;
    reads.push(path + url.search);
    let status = 200, body: any = { success: true, data: [], notifications: [], unreadCount: 0 };
    if (path === "/api/auth/me") body = { user: { id: 7, firstName: "Driver", lastName: "One", isAdmin: false, isEmployee: true, isClient: false, effectiveTimezone: "America/Denver", tourCompleted: true } };
    else if (path === "/api/me/commissions/month") {
      if (failures-- > 0) { status = 503; body = { success: false, error: "Your commissions could not be loaded. Please retry." }; }
      else body = { success: true, data: summary(url.searchParams.get("month") || thisMonth(), options.linked !== false) };
    } else if (path === "/api/me/commissions/driving") body = { success: true, data: {
      location: "slc",
      parking: { trips: 4, total: 40, average: 10, pending: 1, rank: 2, drivers: 5 },
      gas: { receipts: 3, total: 120, pending: 0, rank: 1, drivers: 4 },
    } };
    await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  });
  return { reads, errors };
}

for (const width of [390, 1280]) test.describe(`HR → Commissions at ${width}px`, () => {
  test.use({ viewport: { width, height: 900 } });

  test("shows every commission that applies, how the month compares, and the entries behind it", async ({ page }) => {
    const state = await fixture(page);
    await page.goto("/admin/hr/commissions");
    await expect(page.getByRole("heading", { name: "Commissions", level: 1 })).toBeVisible();
    await expect(page.getByText("Driver One: every commission that applies to you")).toBeVisible();
    const list = page.getByRole("list", { name: "Your commissions" });
    await expect(list.getByRole("heading", { level: 3 })).toHaveText(["Parking Airport", "Ski Rack's", "Relist Car"]);
    await expect(page.getByText("$80.50", { exact: true })).toBeVisible();
    await expect(page.getByText("+$10.50 vs October 1–20")).toBeVisible(); // all commissions: 80.50 vs 70.00
    await expect(list.getByText("+$20.50 vs October 1–20")).toBeVisible(); // Parking Airport: 40.50 vs 20.00
    await expect(list.getByText("Same as October 1–20")).toBeVisible();
    await expect(list.getByText("Usual month: not enough history")).toBeVisible();
    await expect(list.getByText("$15.00 waiting for approval")).toBeVisible();

    // The six-month bars name each month and amount for anyone who cannot see them.
    await expect(list.getByRole("listitem", { name: /: \$40\.50$/ })).toHaveCount(1);

    await list.getByRole("button", { name: /Show this month's entries/ }).nth(1).click();
    await expect(list.getByText("Form waiting for approval")).toBeVisible();
    await expect(list.getByText("Form declined")).toBeVisible();
    await expect(list.getByText(/Reason: No receipt attached/)).toBeVisible();

    const driving = page.getByText("Airport parking average").locator("..");
    await expect(driving).toContainText("4 airport runs · $10.00 parking per run");
    await expect(driving).toContainText("#2 of 5 drivers (lowest parking per run ranks first)");
    await expect(driving).toContainText("1 receipt still waiting for approval");
    await expect(page.getByText("Gas – Charged to Guest").locator("..")).toContainText("#1 of 4 drivers");

    await expect(page.getByRole("link", { name: "Send a commission form" })).toHaveAttribute("href", "/staff/forms?tab=commission");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/my-commissions-${width}.png`, fullPage: true, animations: "disabled" });
    expect(state.errors).toEqual([]);
  });

  test("moves between months but not past this one", async ({ page }) => {
    const state = await fixture(page);
    await page.goto("/admin/hr/commissions");
    await expect(page.getByRole("button", { name: "Next month" })).toBeDisabled();
    await page.getByRole("button", { name: "Previous month" }).click();
    const previous = shift(thisMonth(), -1);
    await expect.poll(() => state.reads.some((read) => read === `/api/me/commissions/month?month=${previous}`)).toBe(true);
    await expect.poll(() => state.reads.some((read) => read === `/api/me/commissions/driving?month=${previous}`)).toBe(true);
    await expect(page).toHaveURL(new RegExp(`/admin/hr/commissions\\?month=${previous}$`));
    await expect(page.getByText(/Compared with October 1–20\./)).toBeVisible();
    await page.getByRole("button", { name: "This month" }).click();
    await expect(page).toHaveURL(/\/admin\/hr\/commissions$/);
    await page.goto(`/admin/hr/commissions?month=${shift(thisMonth(), 2)}`);
    await expect(page.getByRole("button", { name: "Next month" })).toBeDisabled();
    expect(state.errors).toEqual([]);
  });
});

test("an account with no employee record is told why nothing is shown", async ({ page }) => {
  await fixture(page, { linked: false });
  await page.goto("/admin/hr/commissions");
  await expect(page.getByText("Your account is not linked to an employee record")).toBeVisible();
});

test("a failed read says so and can be retried, instead of showing no commissions", async ({ page }) => {
  await fixture(page, { failFirst: true });
  await page.goto("/admin/hr/commissions");
  await expect(page.getByText("Your commissions could not be loaded.")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("list", { name: "Your commissions" })).toBeVisible();
});

test("employees find the page in their menu", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await fixture(page);
  await page.goto("/admin/hr/commissions");
  await expect(page.getByRole("link", { name: "Commissions", exact: true })).toHaveAttribute("aria-current", "page");
});
