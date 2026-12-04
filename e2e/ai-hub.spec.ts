import { expect, test } from "@playwright/test";
const car = {
  id: 7,
  name: "Toyota Sienna 2020",
  plate: "ABC123",
  vin: "5TDDZ3DCXLS239196",
  photo: null,
};
const m = {
  scope: "Current open reports; history within the selected period.",
  openIssueGroups: 1,
  originalOpenReports: 9,
  repeatedIssueGroups: 1,
  scheduledReports: 0,
  overdueServices: 1,
  dueSoonServices: 0,
  historyRecordsInPeriod: 1,
  undatedHistoryRecords: 1,
  historyWithFiles: 1,
  lastServiced: "2025-10-01",
  mileage: {
    miles: null,
    state: "unavailable",
    warning: "Current mileage is unknown.",
  },
  attention: [
    {
      id: "oil",
      label: "Oil change",
      status: "overdue",
      dueDate: "2025-10-01",
      milesRemaining: null,
    },
  ],
  repeatedReports: [{ id: 9, issues: ["Battery"], reports: 9, trips: 3 }],
  limits: { attentionOmitted: 0, repeatedGroupsOmitted: 0 },
  source: "/admin/operations?tab=service-due&car=7",
  notes: ["Do not add repeated history amounts."],
};
const f = {
  recordedIncome: 1000,
  recordedExpenses: 200,
  recordedCarProfit: 800,
  managementSplit: 300,
  ownerSplit: 500,
  missingIncomeMonths: [2],
  formula: "Income less recorded expenses.",
  notes: ["Income coverage is incomplete."],
  source:
    "/admin/cars/7/totals?filter=Month&from=2025&to=2025&fromMonth=1&toMonth=2",
};
for (const width of [390, 1280])
  test(`AI Hub reports and receipts at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const requests: URL[] = [];
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(
      (url) => url.pathname.startsWith("/api/"),
      async (route) => {
        const url = new URL(route.request().url());
        requests.push(url);
        let data: any = {
          success: true,
          data: [],
          notifications: [],
          unreadCount: 0,
        };
        if (url.pathname === "/api/auth/me")
          data = {
            user: {
              id: 41,
              name: "Andy",
              fullname: "Andy",
              isAdmin: true,
              isEmployee: false,
              roleName: "Admin",
              tourCompleted: true,
              effectiveTimezone: "America/Denver",
            },
          };
        if (url.pathname === "/api/ai-hub/cars")
          data = { cars: [car], nextOffset: null, canReadFinancials: true };
        if (url.pathname === "/api/ai-hub/cars/7/report")
          data = {
            schemaVersion: 1,
            generatedAt: "2026-10-21T18:00:00Z",
            aiCreditsUsed: 0,
            status: "partial",
            vehicle: car,
            period: {
              from: "2025-01-01",
              to: "2025-02-28",
              timezone: "America/Denver",
            },
            sections: {
              ...(url.searchParams.get("topic") !== "profitability"
                ? {
                    maintenance: { status: "ready", data: m },
                    lateReturns: {
                      status: "unavailable",
                      error: "Alert data could not be verified.",
                    },
                  }
                : {}),
              ...(url.searchParams.get("topic") !== "maintenance"
                ? { profitability: { status: "ready", data: f } }
                : {}),
            },
          };
        if (url.pathname === "/api/ai-hub/cars/7/history")
          data = {
            total: 1,
            nextOffset: null,
            records: [
              {
                id: "receipt:1",
                label: "Oil change",
                date: url.searchParams.get("undated") ? "" : "2025-01-01",
                dateBasis: "receipt_submission_date",
                status: "approved",
                amount: 90,
                notes: "Original service record.",
                files: [
                  "/api/service-workspace/cars/7/receipts/receipt%3A1/hash",
                ],
                filesOmitted: 0,
                reportCount: 1,
              },
            ],
          };
        await route.fulfill({ json: data });
      },
    );
    await page.goto("/admin/ai-hub");
    await expect(
      page.getByRole("heading", { name: "AI Hub", exact: true }),
    ).toBeVisible();
    await page.locator(`select[aria-label="Year"]`).selectOption("2025");
    await page.locator(`select[aria-label="To month"]`).selectOption("2");
    await page.locator(`select[aria-label="Vehicle"]`).selectOption("7");
    await expect(
      page.getByRole("region", { name: "Maintenance", exact: true }),
    ).toContainText("9 reports across 3 linked trips");
    await expect(
      page.getByRole("region", { name: "Recorded financial results" }),
    ).toContainText("$800.00");
    await expect(page.getByRole("alert")).toContainText(
      "Alert data could not be verified",
    );
    await page
      .getByRole("button", { name: "Show service history and receipts" })
      .click();
    await expect(page.getByText("Original service record.")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Receipt / file 1" }),
    ).toHaveAttribute("href", /service-workspace.*receipts/);
    await page.getByLabel("Show undated records instead").check();
    await expect
      .poll(() =>
        requests.some(
          (u) =>
            u.pathname.endsWith("/history") &&
            u.searchParams.get("undated") === "1",
        ),
      )
      .toBe(true);
    await page.getByRole("button", { name: "Refresh report" }).click();
    await expect
      .poll(() => requests.some((u) => u.searchParams.get("refresh") === "1"))
      .toBe(true);
    const downloadPromise = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Download report", exact: true })
      .click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^GLA-7-.*\.json$/);
    await page
      .getByRole("button", { name: "Profitability", exact: true })
      .click();
    await expect(
      page.getByRole("region", { name: "Maintenance", exact: true }),
    ).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/ai-hub-${width}.png`,
      fullPage: true,
    });
    await page.getByRole("link", { name: "Open source Totals" }).click();
    await expect
      .poll(() =>
        requests.some(
          (u) =>
            u.pathname === "/api/cars/7/totals" &&
            u.searchParams.get("from") === "2025" &&
            u.searchParams.get("toMonth") === "2" &&
            u.searchParams.get("filter") === "Month",
        ),
      )
      .toBe(true);
    expect(errors).toEqual([]);
  });
test("employee hub omits profitability and shows retry on request failure", async ({
  page,
}) => {
  let fail = true;
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const path = new URL(route.request().url()).pathname;
      let data: any = { success: true, data: [] };
      if (path === "/api/auth/me")
        data = {
          user: {
            id: 20,
            name: "Employee",
            isEmployee: true,
            isAdmin: false,
            roleName: "Employee",
            tourCompleted: true,
          },
        };
      if (path === "/api/ai-hub/cars")
        data = { cars: [car], canReadFinancials: false, nextOffset: null };
      if (path === "/api/ai-hub/cars/7/report") {
        if (fail)
          return route.fulfill({
            status: 503,
            json: { error: "AI Hub data could not be loaded. Please retry." },
          });
        data = {
          generatedAt: "2026-10-21T18:00:00Z",
          status: "ready",
          vehicle: car,
          period: {
            from: "2025-01-01",
            to: "2025-02-28",
            timezone: "America/Denver",
          },
          sections: { maintenance: { status: "ready", data: m } },
        };
      }
      await route.fulfill({ json: data });
    },
  );
  await page.goto("/admin/ai-hub?car=7");
  await expect(
    page.getByRole("button", { name: "Profitability", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("could not be loaded");
  fail = false;
  await page.getByRole("button", { name: "Retry report" }).click();
  await expect(
    page.getByRole("region", { name: "Maintenance", exact: true }),
  ).toBeVisible();
});

test("assistant access lists what a bot can read and survives an older backend", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  let index: any = { success: true, data: [] }; // what a backend without the index returns
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    async (route) => {
      const path = new URL(route.request().url()).pathname;
      let data: any = { success: true, data: [] };
      if (path === "/api/auth/me")
        data = { user: { id: 41, name: "Andy", isAdmin: true, isEmployee: false, roleName: "Admin", tourCompleted: true } };
      if (path === "/api/ai-hub/cars") data = { cars: [car], canReadFinancials: true, nextOffset: null };
      if (path === "/api/ai-hub") data = index;
      await route.fulfill({ json: data });
    },
  );
  await page.goto("/admin/ai-hub");
  const panel = page.locator("[data-assistant-access]");
  await panel.locator("summary").click();
  await expect(panel.getByRole("alert")).toContainText("not available from the server yet");
  await expect(page.getByRole("heading", { name: "AI Hub", exact: true })).toBeVisible();

  index = {
    schemaVersion: 2,
    caller: { type: "staff", name: "admin", scopes: ["operations", "financials"] },
    assistantAccess: { keysConfigured: 0 },
    rules: ["Never invent mileage, dates, amounts, availability or service history."],
    startHere: ["Call fleet-attention or operations-day for questions about the whole business."],
    endpoints: [
      { id: "fleet", path: "/api/ai-hub/fleet", scope: "operations", summary: "Every active vehicle.", available: true },
      { id: "vehicle-schedule", path: "/api/ai-hub/cars/{carId}/schedule", scope: "operations", summary: "When one vehicle is committed.", available: true,
        params: [{ name: "carId", in: "path", required: true, description: "Vehicle id." }, { name: "from", in: "query", description: "Start day." }] },
    ],
  };
  await page.reload();
  await page.locator("[data-assistant-access] summary").click();
  await expect(panel.getByText("No assistant key set up")).toBeVisible();
  await expect(panel.getByText("GET /api/ai-hub/cars/{carId}/schedule")).toBeVisible();
  await expect(panel.getByText("carId (required) · from")).toBeVisible();
  await panel.getByRole("button", { name: "Copy instructions for an assistant" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("/api/ai-hub");
  expect(copied).toContain("Never invent mileage");
  expect(copied).not.toContain("glahub_");
});

test("an admin chooses what an assistant key may read and who it acts as", async ({ page }) => {
  const saves: any[] = [];
  const key = { name: "aries-2-0", scopes: ["operations"], adminRead: true, actionsEnabled: true, actsAs: null as any };
  const staff = [{ userId: 41, employeeId: 9, name: "Cathy Ops", email: "cathy@example.com" }, { userId: 52, employeeId: 12, name: "Sam Driver", email: "sam@example.com" }];
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const request = route.request(), path = new URL(request.url()).pathname;
    let data: any = { success: true, data: [] };
    if (path === "/api/auth/me") data = { user: { id: 7, name: "Andy", isAdmin: true, isEmployee: false, roleName: "Admin", tourCompleted: true } };
    if (path === "/api/ai-hub/cars") data = { cars: [car], canReadFinancials: true, nextOffset: null };
    if (path === "/api/ai-hub") data = { schemaVersion: 2, caller: { type: "staff", name: "admin", scopes: ["operations", "financials"] }, assistantAccess: { keysConfigured: 1 }, rules: [], startHere: [], endpoints: [] };
    if (path === "/api/ai-hub/keys") data = { keys: [key], staff, limits: { requestsPerMinute: 120, actionsPerMinute: 30 } };
    if (path === "/api/ai-hub/actions") data = { actions: [{ id: 3, key: "aries-2-0", actedAs: "Cathy Ops", method: "PATCH", path: "/api/operations/tasks/5/status", status: 200, durationMs: 240, at: "2026-11-28T19:00:00Z" },
      { id: 2, key: "aries-2-0", actedAs: "Cathy Ops", method: "DELETE", path: "/api/operations/tasks/5/airport-parking-receipt", status: 403, durationMs: 90, at: "2026-11-28T18:59:00Z" }] };
    if (path === "/api/ai-hub/keys/aries-2-0" && request.method() === "PUT") {
      const change = request.postDataJSON(); saves.push(change);
      if (change.actsAsUserId === 52) return route.fulfill({ status: 400, json: { error: "Choose an active staff member who has a sign-in and an employee record." } });
      if ("actsAsUserId" in change) key.actsAs = staff.find((member) => member.userId === change.actsAsUserId) ?? null;
      if ("adminRead" in change) key.adminRead = change.adminRead;
      if ("actionsEnabled" in change) key.actionsEnabled = change.actionsEnabled;
      data = key;
    }
    await route.fulfill({ json: data });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/ai-hub");
  await page.locator("[data-assistant-access] summary").first().click();
  const card = page.locator('[data-key="aries-2-0"]');
  await expect(card.locator("[data-key-summary]")).toHaveText("Reads everything an admin can see. Cannot change anything until you choose who it acts as.");
  await card.getByLabel("Acts as").selectOption("41");
  await expect(card.locator("[data-key-summary]")).toHaveText("Reads everything an admin can see. Acts as Cathy Ops, with an employee's permissions.");
  await expect.poll(() => saves).toEqual([{ actsAsUserId: 41 }]);
  // A refused choice is put back and explained.
  await card.getByLabel("Acts as").selectOption("52");
  await expect(page.getByText("The key was not changed", { exact: true })).toBeVisible();
  await expect(card.getByLabel("Acts as")).toHaveValue("41");
  await card.getByLabel("Read everything an admin can see").click();
  await expect(card.getByLabel("Read everything an admin can see")).not.toBeChecked();
  await expect(card.locator("[data-key-summary]")).toContainText("Reads the AI Hub summaries only.");
  await card.getByLabel("Take actions (complete tasks, submit forms, add notes)").click();
  await expect(card.locator("[data-key-summary]")).toHaveText("Reads the AI Hub summaries only. Cannot change anything.");
  await expect(card.getByLabel("Acts as")).toBeDisabled();
  expect(saves.slice(2)).toEqual([{ adminRead: false }, { actionsEnabled: false }]);
  await page.getByText("Recent actions by assistants").click();
  const log = page.locator("[data-assistant-keys]");
  await expect(log).toContainText("PATCH /api/operations/tasks/5/status");
  await expect(log).toContainText("refused (403)");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("an admin creates a key, sees it once, makes a key full admin, and deletes one", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const posts: any[] = [], saves: any[] = [], deleted: string[] = [];
  const staff = [{ userId: 41, employeeId: 9, name: "Cathy Ops", email: "cathy@example.com" }];
  let keys: any[] = [{ name: "aries-2-0", scopes: ["operations"], adminRead: true, actionsEnabled: true, adminActions: false, createdHere: false, actsAs: staff[0] }];
  const SECRET = "glahub_Zm9yLXRoaXMtdGVzdC1vbmx5LW5vdC1hLXJlYWwta2V5";
  page.on("dialog", (dialog) => void dialog.accept());
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const request = route.request(), path = new URL(request.url()).pathname, method = request.method();
    let data: any = { success: true, data: [] };
    if (path === "/api/auth/me") data = { user: { id: 7, name: "Andy", isAdmin: true, isEmployee: false, roleName: "Admin", tourCompleted: true } };
    if (path === "/api/ai-hub/cars") data = { cars: [car], canReadFinancials: true, nextOffset: null };
    if (path === "/api/ai-hub") data = { schemaVersion: 2, caller: { type: "staff", name: "admin", scopes: ["operations", "financials"] }, assistantAccess: { keysConfigured: keys.length }, rules: [], startHere: [], endpoints: [] };
    if (path === "/api/ai-hub/actions") data = { actions: [] };
    if (path === "/api/ai-hub/keys" && method === "GET") data = { canCreate: true, keys, staff, limits: { requestsPerMinute: 120, actionsPerMinute: 30 } };
    if (path === "/api/ai-hub/keys" && method === "POST") {
      const body = request.postDataJSON(); posts.push(body);
      keys = [...keys, { name: body.name, scopes: ["operations"], adminRead: true, actionsEnabled: true, adminActions: body.admin, createdHere: true, actsAs: staff.find((member) => member.userId === body.actsAsUserId) ?? null }];
      return route.fulfill({ status: 201, json: { name: body.name, key: SECRET } });
    }
    const named = /^\/api\/ai-hub\/keys\/([^/]+)$/.exec(path)?.[1];
    if (named && method === "PUT") { const change = request.postDataJSON(); saves.push([named, change]); keys = keys.map((key) => key.name === named ? { ...key, ...change } : key); data = {}; }
    if (named && method === "DELETE") {
      if (!keys.find((key) => key.name === named)?.createdHere) return route.fulfill({ status: 400, json: { error: "This key was set up on the server." } });
      deleted.push(named); keys = keys.filter((key) => key.name !== named); data = { deleted: named };
    }
    await route.fulfill({ json: data });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/ai-hub");
  await page.locator("[data-assistant-access] summary").first().click();
  const form = page.locator("[data-create-key]"), create = form.getByRole("button", { name: "Create key" });
  await expect(create).toBeDisabled();
  await form.getByLabel("Name for this key").fill("aries-2-0");
  await expect(form.getByText("A key with that name already exists.")).toBeVisible();
  await expect(create).toBeDisabled();
  await form.getByLabel("Name for this key").fill("Office Turo computer");
  await expect(form.getByText("office-turo-computer")).toBeVisible();
  await expect(form.getByRole("radio", { name: /Standard/ })).toBeChecked();
  await form.getByLabel("Acts as").selectOption("41");
  await create.click();

  // The key is shown once, with a way to copy it, and is gone from the page afterwards.
  const shown = page.locator("[data-new-key]");
  await expect(shown.getByText("Copy the key for office-turo-computer now")).toBeVisible();
  await expect(shown.getByTestId("new-key-value")).toHaveValue(SECRET);
  await shown.getByRole("button", { name: "Copy key" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(SECRET);
  expect(posts).toEqual([{ name: "office-turo-computer", admin: false, actsAsUserId: 41 }]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await shown.getByRole("button", { name: "I've saved it" }).click();
  await expect(page.locator("[data-new-key]")).toHaveCount(0);
  expect(await page.content()).not.toContain(SECRET);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))).not.toContain("glahub_");

  const made = page.locator('[data-key="office-turo-computer"]');
  await expect(made.locator("[data-key-summary]")).toHaveText("Reads everything an admin can see. Acts as Cathy Ops, with an employee's permissions.");
  // The second kind of key: does what an admin can do.
  await made.getByLabel("Kind of key").selectOption("admin");
  await expect(made.locator("[data-key-summary]")).toHaveText("Reads everything an admin can see. Acts as Cathy Ops, with an admin's permissions.");
  await expect(made.getByText("Full admin", { exact: true })).toBeVisible();
  await expect.poll(() => saves).toEqual([["office-turo-computer", { adminActions: true }]]);

  // A full admin key can be created directly too.
  await page.locator("[data-create-key]").getByLabel("Name for this key").fill("admin assistant");
  await page.locator("[data-create-key]").getByRole("radio", { name: /Full admin/ }).check();
  await page.locator("[data-create-key]").getByRole("button", { name: "Create key" }).click();
  await expect(page.locator("[data-new-key]")).toBeVisible();
  expect(posts[1]).toEqual({ name: "admin-assistant", admin: true, actsAsUserId: null });
  await page.locator("[data-new-key]").getByRole("button", { name: "I've saved it" }).click();
  await expect(page.locator('[data-key="admin-assistant"] [data-key-summary]')).toHaveText("Reads everything an admin can see. Cannot change anything until you choose who it acts as.");

  // Only keys made here can be deleted here.
  await expect(page.locator('[data-key="aries-2-0"]').getByRole("button", { name: "Delete key" })).toHaveCount(0);
  await made.getByRole("button", { name: "Delete key" }).click();
  await expect(made).toHaveCount(0);
  expect(deleted).toEqual(["office-turo-computer"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("with no key yet, an admin is offered the form instead of a developer's instructions", async ({ page }) => {
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: any = { success: true, data: [] };
    if (path === "/api/auth/me") data = { user: { id: 7, name: "Andy", isAdmin: true, isEmployee: false, roleName: "Admin", tourCompleted: true } };
    if (path === "/api/ai-hub/cars") data = { cars: [car], canReadFinancials: true, nextOffset: null };
    if (path === "/api/ai-hub") data = { schemaVersion: 2, caller: { type: "staff", name: "admin", scopes: ["operations", "financials"] }, assistantAccess: { keysConfigured: 0 }, rules: [], startHere: [], endpoints: [] };
    if (path === "/api/ai-hub/keys") data = { canCreate: true, keys: [], staff: [], limits: { requestsPerMinute: 120, actionsPerMinute: 30 } };
    await route.fulfill({ json: data });
  });
  await page.goto("/admin/ai-hub");
  await page.locator("[data-assistant-access] summary").first().click();
  const panel = page.locator("[data-assistant-access]");
  await expect(panel.getByText('An admin creates a key below, under "Create a key".')).toBeVisible();
  await expect(panel.locator("[data-create-key]").getByRole("button", { name: "Create key" })).toBeVisible();
  await expect(panel.getByText("npm run ai-hub:key")).toHaveCount(0);
});
