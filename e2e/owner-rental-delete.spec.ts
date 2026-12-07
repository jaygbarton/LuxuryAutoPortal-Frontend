import { expect, test, type Page } from "@playwright/test";

/**
 * Deleting or changing an owner rental on the Car Block Off tab must show on the Day Schedule at once. The Day Schedule
 * stays loaded behind the other Operations tabs, so without a refresh it kept the deleted rental's pick-up, return and
 * cleaning tasks on screen until its next timed reload.
 */
const DATE = "2026-10-07";
const task = (type: string, category: string, time: string) => ({
  id: 12, bookingKey: "owner_rental:12", type, category, car_name: "Owner car", plate: "OWN123", guest_name: "Dana Owner", assigned_to: "Test Worker", assigned_to_id: 41,
  start_time: time, end_time: null, location: "GLA Garage", status: "new", notes: null, detail: "Personal Use", reservation_id: null, extras: null, trip_start: "09:00", trip_end: "17:00",
  trip_start_mt: null, trip_end_mt: null, pickup_location: "GLA Garage", dropoff_location: "GLA Garage", location_tag: "slc", photos: null, car_photo: null, duration_minutes: null, scheduled_day: DATE,
});
const rental = (status: string) => ({
  id: 12, car_id: 101, car_name: "Owner car", plate_number: "OWN123", owner_name: "Dana Owner", reason: "personal_use", reason_other: null, location_tag: "slc",
  pickup_date: `${DATE} 09:00:00`, block_off_end_date: `${DATE} 17:00:00`, pickup_location: "GLA Garage", pickup_submitted_at: `${DATE} 08:00:00`, dropoff_date: null, dropoff_location: "GLA Garage",
  dropoff_submitted_at: null, assigned_to: "Test Worker", assigned_to_id: 41, delivery_assigned_to: null, delivery_assigned_to_id: null, retrieval_assigned_to: null, retrieval_assigned_to_id: null,
  status, notes: null, created_at: `${DATE} 08:00:00`,
});

/** A stand-in server that, like the real one, builds the Day Schedule tasks from the approved rental. */
async function operations(page: Page) {
  const state = { status: "car_blocked_off" as string | null, scheduleReads: 0, writes: [] as string[] };
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const path = new URL(route.request().url()).pathname, method = route.request().method();
    let body: any = { success: true, data: [], total: 0, notifications: [], unreadCount: 0 };
    if (method !== "GET") {
      state.writes.push(`${method} ${path}`);
      if (method === "DELETE" && path === "/api/car-block-off/submissions/12") state.status = null;
      if (method === "PATCH" && path === "/api/car-block-off/submissions/12/status") state.status = route.request().postDataJSON().status;
    }
    else if (path === "/api/auth/me") body = { user: { id: 1, name: "Admin", isAdmin: true, isEmployee: false, isSuperAdmin: true, effectiveTimezone: "America/Denver", tourCompleted: true } };
    else if (path === "/api/me/contractor-policy") body = { data: { hasEmployee: true, agreed: true, mustSign: false, agreement: null, policy: { version: 1 } } };
    else if (path === "/api/operations/chart-management/access") body = { canManage: false };
    else if (path === "/api/me/employee") body = { success: true, data: { employee_aid: 41, employee_first_name: "Test", employee_last_name: "Worker", employee_is_active: 1 } };
    else if (path === "/api/operations/fleet-vehicles") body = { data: [{ carId: 101, carName: "Owner car", plateNumber: "OWN123", vinNumber: null, carStatus: "available" }] };
    else if (path === "/api/me/preferences/day-schedule") body = { myTasksFirst: false, employeeId: 41, defaultTaskCategories: ["Pick Up", "Drop Off", "Cleaning"] };
    else if (path === "/api/operations/day-schedule") {
      state.scheduleReads++;
      body = { date: DATE, work_shifts: [], events: state.status === "car_blocked_off"
        ? [task("owner_pickup", "Drop Off", "09:00"), task("owner_dropoff", "Pick Up", "17:00"), task("owner_cleaning", "Cleaning", "17:00")] : [] };
    }
    else if (path === "/api/car-block-off/submissions") body = { success: true, data: state.status ? [rental(state.status)] : [], total: state.status ? 1 : 0 };
    else if (path === "/api/employees/picker") body = { success: true, data: [{ employee_aid: 41, fullname: "Test Worker" }] };
    else if (path === "/api/employees") body = { success: true, data: [{ employee_aid: 41, employee_first_name: "Test", employee_last_name: "Worker", employee_is_active: 1 }] };
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });
  await page.goto(`/admin/operations?tab=day-schedule&date=${DATE}`);
  const cards = page.locator("[data-day-schedule-card]");
  await expect(cards.filter({ hasText: "Owner car" })).toHaveCount(3, { timeout: 15_000 });
  /** Move between Operations tabs the way the sidebar does: no page reload, so the Day Schedule stays loaded. */
  const open = (tab: string) => page.evaluate((to) => { history.pushState(null, "", to); }, `/admin/operations?tab=${tab}&date=${DATE}`);
  return { state, cards, open };
}

test.use({ viewport: { width: 1280, height: 1000 } });

test("deleting an owner rental removes its tasks from the Day Schedule without waiting for the next reload", async ({ page }) => {
  const { state, cards, open } = await operations(page);
  await open("car-block-off");
  const row = page.locator("tr", { hasText: "Dana Owner" });
  await expect(row).toBeVisible();
  const readsBefore = state.scheduleReads;

  await row.locator("button:has(svg.lucide-trash2), button:has(svg.lucide-trash-2)").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.locator("tr", { hasText: "Dana Owner" })).toHaveCount(0);
  expect(state.writes).toContain("DELETE /api/car-block-off/submissions/12");
  // The Day Schedule reloads itself every 30 seconds; this read comes within a few seconds of the delete.
  await expect.poll(() => state.scheduleReads, { timeout: 5_000 }).toBeGreaterThan(readsBefore);

  await open("day-schedule");
  await expect(page.getByRole("button", { name: "Timeline", exact: true })).toBeVisible();
  await expect(cards.filter({ hasText: "Owner car" })).toHaveCount(0);
});

test("sending an owner rental back for review takes its tasks off the Day Schedule the same way", async ({ page }) => {
  const { state, cards, open } = await operations(page);
  await open("car-block-off");
  const row = page.locator("tr", { hasText: "Dana Owner" });
  await expect(row).toBeVisible();
  const readsBefore = state.scheduleReads;

  await row.getByRole("combobox").filter({ hasText: "Car Blocked Off" }).click();
  await page.getByRole("option", { name: "Car Not Available", exact: true }).click();
  await expect.poll(() => state.writes).toContain("PATCH /api/car-block-off/submissions/12/status");
  await expect.poll(() => state.scheduleReads, { timeout: 5_000 }).toBeGreaterThan(readsBefore);

  await open("day-schedule");
  await expect(cards.filter({ hasText: "Owner car" })).toHaveCount(0);
});
