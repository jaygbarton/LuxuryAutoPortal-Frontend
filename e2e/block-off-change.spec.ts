import { expect, test, type Page } from "@playwright/test";

/**
 * Block Off Change: an owner changes a block-off they already submitted, approved or not. The change is saved but
 * waits for the GLA team, who approve it or decline it (which puts the block-off back as it was).
 *
 * The server here is a stand-in that answers like the real one: an owner's change turns the block-off to
 * "Update Requested" and lists what changed; a decline restores the earlier details and status.
 */
const rental = (over: Record<string, unknown> = {}) => ({
  id: 12, car_id: 101, car_name: "Tesla Model Y (2023)", plate_number: "OWN123", owner_name: "Dana Owner", owner_user_id: 7,
  reason: "personal_use", reason_other: null, pickup_date: "2031-07-01 10:00:00", block_off_end_date: "2031-07-05 10:00:00",
  pickup_location: "GLA Garage", pickup_submitted_at: "2031-06-20 08:00:00", dropoff_date: null, dropoff_location: "GLA Garage",
  dropoff_submitted_at: null, assigned_to: null, status: "car_blocked_off", notes: null, created_at: "2031-06-20 08:00:00",
  requested_changes: [], change_requested_at: null, change_requested_by: null, change_previous_status: null, ...over,
});
const pending = () => rental({
  status: "update_requested", pickup_location: "Owner's home, Sandy", change_requested_at: "2031-06-21 09:00:00",
  change_requested_by: "Dana Owner", change_previous_status: "car_blocked_off",
  requested_changes: [{ field: "pickup_location", label: "Pick Up Location", from: "GLA Garage", to: "Owner's home, Sandy", date: false }],
});

async function portal(page: Page, role: "client" | "admin", first: Record<string, unknown>) {
  const state = { record: first, writes: [] as Array<{ call: string; body: any }> };
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const path = new URL(route.request().url()).pathname, method = route.request().method();
    let body: any = { success: true, data: [], total: 0, notifications: [], unreadCount: 0 };
    if (method !== "GET") {
      const sent = route.request().postDataJSON();
      state.writes.push({ call: `${method} ${path}`, body: sent });
      if (method === "PATCH" && path === "/api/car-block-off/submissions/12/details") {
        state.record = { ...pending(), pickup_location: sent.pickupLocation };
      }
      if (method === "PATCH" && path === "/api/car-block-off/submissions/12/status") {
        state.record = { ...state.record, status: sent.status, requested_changes: [], change_previous_status: null };
      }
      if (method === "POST" && path === "/api/car-block-off/submissions/12/decline-change") state.record = rental();
      body = { success: true, data: state.record };
    }
    else if (path === "/api/auth/me") {
      body = { user: role === "admin"
        ? { id: 1, firstName: "Jay", lastName: "Admin", isAdmin: true, isEmployee: false, isSuperAdmin: true, effectiveTimezone: "America/Denver", tourCompleted: true }
        : { id: 7, firstName: "Dana", lastName: "Owner", isAdmin: false, isClient: true, isEmployee: false, effectiveTimezone: "America/Denver", tourCompleted: true } };
    }
    else if (path === "/api/car-block-off/submissions") body = { success: true, data: [state.record], total: 1 };
    else if (path === "/api/car-block-off/my-cars") body = { success: true, data: [
      { id: 101, makeModel: "Tesla Model Y", year: 2023, licensePlate: "OWN123", vin: "5YJ00000000000101", ownerFirstName: "Dana", ownerLastName: "Owner" },
      { id: 202, makeModel: "Rivian R1S", year: 2024, licensePlate: "NEW999", vin: "7PD00000000000202", ownerFirstName: "Dana", ownerLastName: "Owner" },
    ] };
    else if (path === "/api/car-block-off/availability") body = { success: true, data: { turoTrips: [], blockOffs: [{ id: 12, start: "2031-07-01 10:00", end: "2031-07-05 10:00" }] } };
    else if (path === "/api/operations/fleet-vehicles") body = { data: [] };
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  return state;
}

const shot = async (page: Page, name: string) => {
  if (!process.env.BLOCK_OFF_CHANGE_SCREENSHOT_DIR) return;
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.BLOCK_OFF_CHANGE_SCREENSHOT_DIR}/${name}.png` });
};

for (const width of [1280, 390]) test(`an owner changes an approved block-off and it waits for approval, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const state = await portal(page, "client", rental());
  await page.goto("/admin/car-block-off");

  // The pencil on the owner's row opens the Block Off Change form with that block-off filled in.
  const row = page.locator("tr", { hasText: "Dana Owner" });
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.getByRole("button", { name: "Change this block-off" }).click();
  await expect(page).toHaveURL(/tab=block-off-change/);
  const form = page.getByTestId("block-off-change-form");
  await expect(form.getByRole("combobox", { name: "Block-off to change" })).toContainText("Tesla Model Y (2023)");
  await expect(form.getByLabel("Car Owner Name")).toHaveValue("Dana Owner");
  await expect(form.getByLabel("Plate #")).toHaveValue("OWN123");
  await expect(form.getByLabel("Pick Up Location")).toHaveValue("GLA Garage");
  await expect(form.getByLabel("Pick up time")).toHaveValue("10:00");
  await expect(form.getByRole("button", { name: "Personal Use" })).toHaveAttribute("aria-pressed", "true");
  await expect(form).toContainText("Every change needs approval from the GLA team");

  // Nothing is sent until something is different.
  const submit = form.getByRole("button", { name: "Submit Change for Approval" });
  await expect(submit).toBeDisabled();
  await form.getByLabel("Pick Up Location").fill("Owner's home, Sandy");
  await form.getByRole("button", { name: "Maintenance" }).click();
  await expect(form.getByRole("button", { name: "Maintenance" })).toHaveAttribute("aria-pressed", "true");
  await expect(form.getByTestId("block-off-change-list")).toContainText("Pick Up Location: GLA Garage");
  await expect(form.getByTestId("block-off-change-list")).toContainText("Owner's home, Sandy");
  await expect(form.getByTestId("block-off-change-list")).toContainText("Reason: Personal Use");
  await shot(page, `owner-change-form-${width}`);
  await submit.click();

  // Every field of the block-off form goes to the server, not only the changed ones.
  await expect.poll(() => state.writes.map((w) => w.call)).toEqual(["PATCH /api/car-block-off/submissions/12/details"]);
  expect(state.writes[0].body).toEqual({
    carId: 101, carName: "Tesla Model Y (2023)", plateNumber: "OWN123", ownerName: "Dana Owner", reason: "maintenance",
    reasonOther: null, pickupDate: "2031-07-01T10:00", blockOffEndDate: "2031-07-05T10:00",
    pickupLocation: "Owner's home, Sandy", dropoffLocation: "GLA Garage",
  });

  // The row now waits for the team, and the owner sees what they asked for but cannot answer it.
  await expect(row).toContainText("Update Requested");
  const review = row.getByTestId("block-off-change-review");
  await expect(review).toContainText("Change waiting for approval");
  await expect(review).toContainText("Pick Up Location: GLA Garage");
  await expect(review).toContainText("If it is declined, your block-off goes back to what it was (Car Blocked Off)");
  await expect(review.getByRole("button")).toHaveCount(0);
  await review.scrollIntoViewIfNeeded();
  await shot(page, `owner-change-waiting-${width}`);
  if (width < 600) expect(await form.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

test("the team sees what the owner changed and can decline it, which puts the block-off back", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  const state = await portal(page, "admin", pending());
  await page.goto("/admin/car-block-off");
  const row = page.locator("tr", { hasText: "Dana Owner" });
  const review = row.getByTestId("block-off-change-review");
  await expect(review).toContainText("Pick Up Location: GLA Garage", { timeout: 15_000 });
  await expect(review).toContainText("Owner's home, Sandy");
  await review.scrollIntoViewIfNeeded();
  await shot(page, "team-change-review");

  await review.getByRole("button", { name: "Decline change" }).click();
  await expect.poll(() => state.writes.map((w) => w.call)).toEqual(["POST /api/car-block-off/submissions/12/decline-change"]);
  await expect(row.getByTestId("block-off-change-review")).toHaveCount(0);
  await expect(row).toContainText("GLA Garage");
  await expect(row.getByRole("combobox")).toContainText("Car Blocked Off");
});

test("the team approves an owner's change by one click", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  const state = await portal(page, "admin", pending());
  await page.goto("/admin/car-block-off");
  const row = page.locator("tr", { hasText: "Dana Owner" });
  await row.getByTestId("block-off-change-review").getByRole("button", { name: "Approve change" }).click({ timeout: 15_000 });
  await expect.poll(() => state.writes).toEqual([{ call: "PATCH /api/car-block-off/submissions/12/status", body: { status: "car_blocked_off" } }]);
  await expect(row.getByTestId("block-off-change-review")).toHaveCount(0);
  await expect(row).toContainText("Owner's home, Sandy");
});
