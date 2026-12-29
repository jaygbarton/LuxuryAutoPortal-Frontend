import { expect, test, type Page } from "@playwright/test";

function task(id: number, bookingKey: string, overrides: Record<string, unknown> = {}) {
  return { id, bookingKey, type: "cleaning", category: "Cleaning", car_name: `Vehicle task ${id}`, plate: "TEST123", guest_name: "Test Guest", assigned_to: "Test Worker", assigned_to_id: 41, start_time: "09:00", end_time: null, location: "Test airport", status: "new", notes: null, detail: null, reservation_id: "RES-208", extras: null, trip_start: "09:00", trip_end: "10:00", trip_start_mt: "2026-10-07 09:00", trip_end_mt: "2026-10-08 10:00", pickup_location: "Test airport", dropoff_location: "Test airport", location_tag: "slc", photos: null, car_photo: null, duration_minutes: 60, scheduled_day: "2026-10-07", ...overrides };
}

async function fixture(page: Page, overrides: { date?: string; rows?: ReturnType<typeof task>[]; user?: Record<string, unknown>; manager?: boolean; taskCategories?: string[]; missingEmployee?: boolean; pickerFailOnce?: boolean; fleet?: Array<Record<string,unknown>> } = {}) {
  const writes: any[] = [], errors: string[] = [];
  let pickerRequests = 0;
  page.on('pageerror', error => errors.push(error.message));
  const date = overrides.date || '2026-10-07';
  const rows = overrides.rows || [
    task(19, 'turo:208', { car_name: 'Kia Rio 2019', start_time: '10:30', type: 'pickup', category: 'Pick Up', airport_parking_required: true, extras: 'Child seat · Unlimited miles', car_photo: '/homepage-hero-escalade.jpg' }),
    task(12, 'owner_rental:12', { car_name: 'Owner car', start_time: '09:00', type: 'owner_pickup', category: 'Drop Off' }),
    task(12, 'owner_rental:12', { car_name: 'Owner car', start_time: '08:30', type: 'owner_cleaning', category: 'Cleaning', assigned_to: 'Second Worker', assigned_to_id: 42 }),
    task(12, 'owner_rental:12', { car_name: 'Owner car', start_time: '17:00', type: 'owner_dropoff', category: 'Pick Up' }),
    task(20, 'direct_booking:20', { car_name: 'Direct car', start_time: '12:00', type: 'trip_end', category: 'Trip End', assigned_to: null, assigned_to_id: null }),
  ];
  await page.route(url => url.pathname.startsWith('/api/'), async route => {
    const path = new URL(route.request().url()).pathname;
    let body: any = { success: true, data: [], total: 0, notifications: [], unreadCount: 0 };
    if (route.request().method() !== 'GET') {
      const input = route.request().postDataJSON(); writes.push({ path, body: input });
      if (path.endsWith('/task-note') || path.endsWith('/carryover-note')) {
        const row = rows.find(row => row.id === input.eventId && row.type === input.type);
        if (row) row.carryover_note = input.note || null;
        body = { success: true, note: input.note || null };
      }
      if (/\/tasks\/\d+\/status$/.test(path)) {
        const row = rows.find(row => row.id === Number(path.split('/').at(-2)));
        if (row) row.status = input.status;
      }
      if (path.endsWith('/day-schedule/driver')) {
        const row = rows.find(row => row.id === input.eventId);
        if (row) Object.assign(row, { driver_assignment_type: input.assignmentType, driver_assigned_to_id: input.employeeId, driver_assigned_to: input.fullname });
      }
    }
    else if (path === '/api/auth/me') body = { user: { id: 1, name: 'Admin', isAdmin: true, isEmployee: false, isSuperAdmin: true, effectiveTimezone: 'America/Denver', tourCompleted: true, ...overrides.user } };
    else if (path === '/api/me/contractor-policy') body = { data: { hasEmployee: true, agreed: true, mustSign: false, agreement: null, policy: { version: 1 } } };
    else if (path === '/api/operations/chart-management/access') body = { canManage: overrides.manager === true };
    else if (path === '/api/me/employee') {
      if (overrides.missingEmployee) return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'No employee record' }) });
      body = { success: true, data: { employee_aid: 41, employee_first_name: 'Test', employee_last_name: 'Worker', employee_is_active: 1 } };
    }
    else if (path === '/api/operations/fleet-vehicles') body = { data: overrides.fleet ?? [{ carId: 101, carName: 'Test vehicle', plateNumber: 'TEST123', vinNumber: null, carStatus: 'available' }, { carId: 102, carName: 'Retired vehicle', plateNumber: 'RETIRED', vinNumber: null, carStatus: 'off_fleet' }] };
    else if (path === '/api/me/preferences/day-schedule') body = { myTasksFirst: true, employeeId: 41, defaultTaskCategories: overrides.taskCategories };
    else if (path === '/api/operations/day-schedule') body = { date, events: rows, work_shifts: [] };
    else if (path === '/api/employees/picker') {
      if (overrides.pickerFailOnce && ++pickerRequests === 1) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Temporarily unavailable' }) });
      body = { success: true, data: [{ employee_aid: 43, fullname: 'Zoe Driver' }, { employee_aid: 41, fullname: 'Test Worker' }, { employee_aid: 42, fullname: 'Amy Driver' }] };
    }
    else if (path === '/api/employees' && overrides.user?.isAdmin === false) return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Admin access required' }) });
    else if (path === '/api/employees') body = { success: true, data: [{ employee_aid: 41, employee_first_name: 'Test', employee_last_name: 'Worker', employee_is_active: 1 }] };
    else if (path.includes('/airport-parking') || path.includes('/return-receipts/')) body = { carId: 101, carName: 'Kia Rio 2019', employeeId: 41, employeeName: 'Test Worker', reservationId: 'RES-208', submission: null };
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto(`/admin/operations?tab=day-schedule&date=${date}`);
  return { writes, errors };
}
for (const viewport of [{ width: 1280, height: 1000 }, { width: 390, height: 844 }]) test.describe(`${viewport.width}px schedule summaries`, () => {
  test.use({ viewport });
  test('timeline is chronological, has no inline controls or booking names, and opens all controls in a popup', async ({ page }) => {
    const state = await fixture(page);
    await expect(page.getByRole('button', { name: 'Timeline', exact: true })).toHaveAttribute('aria-pressed','true',{timeout:15000});
    const cards = page.locator('[data-day-schedule-card]');
    const filters=page.locator('[aria-label="Filter schedule by task type"]');
    await expect(filters.getByRole('button',{name:/^Pick Up/})).toHaveAttribute('aria-pressed','true');
    await expect(filters.getByRole('button',{name:/^Drop Off/})).toHaveAttribute('aria-pressed','true');
    await expect(filters.getByRole('button',{name:/^Cleaning/})).toHaveAttribute('aria-pressed','false');
    await expect(cards).toHaveCount(4);
    await filters.getByRole('button',{name:/^Cleaning/}).click();
    await expect(cards).toHaveCount(5);
    await filters.getByRole('button',{name:'Clear filter',exact:true}).click();
    await expect(cards).toHaveCount(5);
    await expect(cards.nth(0)).toContainText('8:30 AM');
    await expect(cards.nth(1)).toContainText('9:00 AM');
    await expect(cards.nth(2)).toContainText('10:30 AM');
    await expect(cards.nth(3)).toContainText('12:00 PM');
    await expect(cards.nth(4)).toContainText('5:00 PM');
    await expect(page.getByRole('region', { name: 'My tasks', exact: true })).toHaveCount(0);
    for (const card of await cards.all()) {
      await expect(card.locator('button, input, select, [role=combobox], a')).toHaveCount(0);
      await expect(card).not.toContainText('Test Guest');
      await expect(card).not.toContainText('RES-208');
      await expect(card).toContainText('TEST123');
      await expect(card.locator('[data-task-location]')).toHaveText('Test airport');
    }
    const turo = cards.filter({ hasText: 'Kia Rio 2019' });
    await expect(turo.locator('[data-booking-source="Turo"]')).toHaveClass(/bg-purple-600/);
    await expect(turo.locator('[data-trip-extras]')).toHaveCSS('animation-name', 'gla-trip-extras-flash');
    await expect(cards.filter({ hasText: 'Owner car' }).first().locator('[data-booking-source="Owner rental"]')).toHaveClass(/D3BC8D/);
    await expect(cards.filter({ hasText: 'Direct car' })).toContainText('Pick Up');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `/workspace/artifacts/day-schedule-timeline-${viewport.width}.png`, fullPage: true, animations: "disabled" });
    await turo.click();
    const controls = page.locator('[data-day-schedule-controls]');
    await expect(controls.getByLabel('Estimated duration in minutes')).toHaveCount(0);
    await expect(controls.getByRole('link',{name:'Car rental preview',exact:true})).toHaveCount(0);
    await expect(controls.locator('[aria-label="Trip receipt actions"]').getByRole('button',{name:'Refuel',exact:true})).toBeVisible();
    await expect(controls.locator('[aria-label="Trip receipt actions"]').getByRole('button',{name:'Airport parking receipt',exact:true})).toBeVisible();
    await expect(controls.getByRole('combobox', { name: 'Task status' })).toHaveCount(0);
    await expect(controls.getByRole('button', { name: 'Refuel', exact: true })).toBeVisible();
    await expect(controls.getByRole('button', { name: 'Airport parking receipt' })).toBeVisible();
    await expect(controls.getByRole('navigation', { name: 'Booking views' })).toBeVisible();
    await page.screenshot({ path: `/workspace/artifacts/day-schedule-controls-${viewport.width}.png`, fullPage: true, animations: "disabled" });
    // Receipt flow replaces the task dialog so there are no competing focus traps.
    await controls.getByRole('button', { name: 'Airport parking receipt' }).click();
    await expect(controls).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(1);
    expect(state.writes).toEqual([]);
    expect(state.errors).toEqual([]);
  });
});
test('employee view keeps employee grouping and unassigned assignment inside the task popup', async ({ page }) => {
  const state = await fixture(page);
  await page.getByRole('button',{name:/^(By Employee|Employees)$/}).click();
  const unassigned = page.getByRole('region', { name: 'Unassigned tasks' });
  await expect(unassigned.locator('[data-day-schedule-card]')).toHaveCount(1);
  const card = unassigned.locator('[data-day-schedule-card]');
  await expect(card.locator('[role=combobox]')).toHaveCount(0);
  await card.click();
  await expect(page.locator('[data-day-schedule-controls]').getByRole('combobox').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'My tasks' })).toContainText('Test Worker');
  await expect(page.getByRole('link',{name:'TV Timeline',exact:true})).toHaveCount(0);
  await page.goto('/admin/operations?tab=tv-timeline&date=2026-10-07&booking=turo:208');
  await expect(page).toHaveURL(/tab=day-schedule&date=2026-10-07&booking=turo%3A208/);
  await expect(page.getByRole('button',{name:'Timeline',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByLabel('Schedule date')).toHaveValue('2026-10-07');
  expect(state.errors).toEqual([]);
});

test('future schedule browsing uses verified carryovers without inventing overdue badges from dates', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-31T16:00:00Z'));
  const rows = [
    task(31, 'turo:31', { type: 'pickup', category: 'Pick Up', car_name: 'Due later today', scheduled_day: '2026-10-31', is_carryover: false }),
    task(32, 'turo:32', { type: 'pickup', category: 'Pick Up', car_name: 'Due tomorrow', scheduled_day: '2026-11-01', is_carryover: false }),
    task(33, 'turo:33', { type: 'pickup', category: 'Pick Up', car_name: 'Actually overdue', scheduled_day: '2026-10-30', is_carryover: true }),
    task(34, 'turo:34', { type: 'pickup', category: 'Pick Up', car_name: 'Already completed', scheduled_day: '2026-10-30', is_carryover: true, status: 'completed', completed_day: '2026-10-31' }),
    task(35, 'turo:35', { type: 'pickup', category: 'Pick Up', car_name: 'Not classified as carryover', scheduled_day: '2026-10-29' }),
  ];
  const state = await fixture(page, { date: '2026-11-03', rows });
  const cards = page.locator('[data-day-schedule-card]');
  await expect(cards).toHaveCount(5, { timeout: 15000 });
  await expect(page.locator('[data-task-carryover]')).toHaveCount(1);
  await expect(cards.filter({ hasText: 'Actually overdue' }).locator('[data-task-carryover]')).toBeVisible();
  await cards.filter({ hasText: 'Due tomorrow' }).click();
  await expect(page.locator('[data-day-schedule-controls]').getByLabel('Actual completion date')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await cards.filter({ hasText: 'Actually overdue' }).click();
  await expect(page.locator('[data-day-schedule-controls]').getByLabel('Actual completion date')).toBeVisible();
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

// The Turo Trips Overview tab and its per-trip cleaning buttons were removed from Operations
// (Day Schedule became the default page), so the task form is opened from No Car Issues > Add Task.
async function openTaskForm(page: Page) {
  await page.route(url => url.pathname === '/api/cars', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({
    data: [{ id: 101, makeModel: 'Test vehicle', year: 2024, licensePlate: 'TEST123', vin: 'VIN101', status: 'ACTIVE' }] }) }));
  await page.goto('/admin/operations?tab=completed');
  await page.getByRole('button', { name: 'Add Task', exact: true }).click();
  return page.getByRole('dialog', { name: 'Assign Task', exact: true });
}

 test('active fleet is selected by default and inactive vehicle records remain available explicitly', async ({ page }) => {
  const rows = [task(81, 'turo:81', { type: 'pickup', category: 'Pick Up', car_name: 'Active vehicle' }), task(82, 'turo:82', { type: 'pickup', category: 'Pick Up', car_name: 'Retired vehicle', plate: 'RETIRED', status: 'completed' })];
  // Open Turo work always shows (its car's fleet status can lag), so the retired car's record here is finished work.
  await fixture(page, { rows });
  // The fleet filter is the shared searchable menu, backed by a hidden native select that holds the value.
  const fleetMenu = page.getByRole('combobox', { name: 'Operations fleet' });
  const chooseFleet = async (name: string) => { await fleetMenu.click(); await page.getByRole('option', { name, exact: true }).click(); };
  await expect(page.locator('#operations-fleet-native')).toHaveValue('active');
  await expect(page.locator('[data-day-schedule-card]')).toHaveCount(1, { timeout: 15000 });
  await expect(page.locator('[data-day-schedule-card]')).toContainText('Active vehicle');
  await chooseFleet('All vehicles / records');
  await expect(page.locator('[data-day-schedule-card]')).toHaveCount(2);
  await chooseFleet('Inactive vehicles');
  await expect(page.locator('[data-day-schedule-card]')).toHaveCount(1);
  await expect(page.locator('[data-day-schedule-card]')).toContainText('Retired vehicle');
});

test('past deadlines tint cards grey while recorded new and completed statuses stay distinct', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-31T18:00:00Z'));
  const rows = [
    task(91, 'turo:91', { type: 'pickup', category: 'Pick Up', car_name: 'Past but new', status: 'new', due_at: '2026-10-31T17:00:00Z' }),
    task(92, 'turo:92', { type: 'pickup', category: 'Pick Up', car_name: 'Past and completed', status: 'completed', due_at: '2026-10-31T16:00:00Z' }),
    task(93, 'turo:93', { type: 'pickup', category: 'Pick Up', car_name: 'Upcoming', status: 'new', due_at: '2026-11-01T17:00:00Z' }),
  ];
  const state = await fixture(page, { date: '2026-11-03', rows });
  const cards = page.locator('[data-day-schedule-card]');
  await expect(cards).toHaveCount(3, { timeout: 15000 });
  await expect(cards.filter({ hasText: 'Past but new' })).toHaveAttribute('data-task-past', 'true');
  await expect(cards.filter({ hasText: 'Past but new' })).toHaveClass(/bg-slate-100/);
  await expect(cards.filter({ hasText: 'Past but new' }).locator('[data-task-status]')).toHaveText('new');
  await expect(cards.filter({ hasText: 'Past and completed' }).locator('[data-task-status]')).toHaveText('completed');
  await expect(cards.filter({ hasText: 'Upcoming' })).not.toHaveAttribute('data-task-past');
  expect(state.writes).toEqual([]);
});

for (const impersonated of [false, true]) test(`employee task form assigns self with effective employee identity (impersonated=${impersonated})`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await fixture(page, { user: { id: 7, isAdmin: impersonated, isSuperAdmin: impersonated, isEmployee: true,
    ...(impersonated ? { viewAsEmployee: { employeeId: 41 }, impersonatorIsAdmin: true } : {}) } });
  const modal = await openTaskForm(page);
  await modal.getByRole('combobox').filter({ hasText: /Select a car|Search cars|Select car/ }).first().click();
  await page.getByRole('option', { name: /Test vehicle 2024 - TEST123/ }).click();
  await expect(modal.getByRole('combobox').filter({ hasText: 'Select an employee...' })).toHaveCount(0);
  const self = modal.getByRole('button', { name: 'Assign to self', exact: true });
  await expect(self).toBeEnabled();
  await self.click();
  await expect(modal.getByText('Selected: Test Worker', { exact: true })).toBeVisible();
  await modal.getByRole('button', { name: 'Create Task', exact: true }).click();
  await expect.poll(() => state.writes.find(write => write.path === '/api/operations/tasks')?.body).toMatchObject({ assigned_to_id: 41, assigned_to: 'Test Worker' });
  expect(state.errors).toEqual([]);
});

test('manager retains the employee picker on task forms', async ({ page }) => {
  await fixture(page, { user: { id: 7, isAdmin: false, isSuperAdmin: false, isEmployee: true }, manager: true });
  const modal = await openTaskForm(page);
  await expect(modal.getByRole('combobox').filter({ hasText: 'Select an employee...' })).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Assign to self', exact: true })).toHaveCount(0);
});

test('missing employee profile never falls back to an account ID or roster dropdown', async ({ page }) => {
  const state = await fixture(page, { user: { id: 7, isAdmin: false, isSuperAdmin: false, isEmployee: true }, missingEmployee: true });
  const modal = await openTaskForm(page);
  await expect(modal.getByRole('button', { name: 'Assign to self', exact: true })).toBeDisabled();
  await expect(modal.getByRole('alert')).toContainText('employee profile could not be loaded');
  await expect(modal.getByRole('combobox').filter({ hasText: 'Select an employee...' })).toHaveCount(0);
  expect(state.writes).toEqual([]);
});

test('employee claims an unassigned Day Schedule task using the self button', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await fixture(page, {
    user: { id: 7, isAdmin: false, isSuperAdmin: false, isEmployee: true },
    rows: [task(19, 'turo:208', { type: 'pickup', category: 'Pick Up', assigned_to: null, assigned_to_id: null })],
  });
  await page.locator('[data-day-schedule-card]').click();
  const popup = page.locator('[data-day-schedule-controls]');
  await expect(popup.getByRole('combobox').filter({ hasText: 'Unassigned' })).toHaveCount(0);
  await popup.getByRole('button', { name: 'Assign to self', exact: true }).first().click();
  await expect.poll(() => state.writes.find(write => write.path === '/api/operations/day-schedule/assign')?.body).toMatchObject({
    type: 'pickup', eventId: 19, employeeId: 41, fullname: 'Test Worker',
  });
  expect(state.errors).toEqual([]);
});

for (const impersonated of [false, true]) test(`employees cannot use Complete Old (view as employee=${impersonated})`, async ({ page }) => {
  const state = await fixture(page, {
    user: { id: 7, isEmployee: true, isAdmin: impersonated, isSuperAdmin: impersonated,
      ...(impersonated ? { viewAsEmployee: { employeeId: 41 }, impersonatorIsAdmin: true } : {}) },
    rows: [task(200, 'turo:200', { type: 'pickup', category: 'Pick Up', location: 'Office', scheduled_day: '2026-10-06', is_carryover: true, assigned_to: null, assigned_to_id: null })],
  });
  await page.getByRole('button', { name: /^(By Employee|Employees)$/ }).click();
  await expect(page.getByRole('region', { name: 'Unassigned tasks' }).locator('[data-day-schedule-card]')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Unassigned task actions' })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Complete Old' })).toHaveCount(0);
  expect(state.writes).toEqual([]);
});

test('admin bulk action remains available only for eligible old normal tasks', async ({ page }) => {
  await fixture(page, { rows: [task(201, 'turo:201', { type: 'pickup', category: 'Pick Up', location: 'Office', scheduled_day: '2026-10-06', is_carryover: true, assigned_to: null, assigned_to_id: null })] });
  await page.getByRole('button', { name: /^(By Employee|Employees)$/ }).click();
  await page.getByRole('button', { name: 'Unassigned task actions' }).click();
  await expect(page.getByRole('menuitem', { name: /Complete Old/ })).toBeEnabled();
});

test('Day Schedule exposes only New and Completed and preserves owner booking availability', async ({ page }) => {
  const state = await fixture(page, { rows: [
    task(202, 'turo:202', { type: 'pickup', category: 'Pick Up', status: 'in_progress' }),
    task(203, 'turo:203', { type: 'pickup', category: 'Pick Up', status: 'delivered' }),
    task(204, 'owner_rental:204', { type: 'owner_dropoff', category: 'Pick Up', status: 'car_blocked_off' }),
  ] });
  const cards = page.locator('[data-day-schedule-card]');
  await expect(cards).toHaveCount(3, { timeout: 15000 });
  await expect(cards.filter({ hasText: 'Vehicle task 202' }).locator('[data-task-status]')).toHaveText('new');
  await expect(cards.filter({ hasText: 'Vehicle task 203' }).locator('[data-task-status]')).toHaveText('completed');
  await cards.filter({ hasText: 'Vehicle task 204' }).click();
  await page.locator('[data-day-schedule-controls]').getByRole('combobox', { name: 'Task status' }).click();
  // The shared menu lists options alphabetically.
  await expect(page.getByRole('option')).toHaveText(['Completed', 'New']);
  await page.getByRole('option', { name: 'Completed', exact: true }).click();
  await expect.poll(() => state.writes.find(w => w.path === '/api/operations/day-schedule/owner-task-status')?.body).toMatchObject({ type: 'owner_dropoff', eventId: 204, status: 'completed' });
  expect(state.writes.some(w => w.path.includes('/car-block-off'))).toBe(false);
  expect(state.errors).toEqual([]);
});

for (const width of [1280, 390]) test(`pending carryovers precede daily work in timeline, employee and unassigned lists at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  const pickup = (id: number, overrides: Record<string, unknown>) => task(id, `turo:${id}`, { type: 'pickup', category: 'Pick Up', ...overrides });
  const unassigned = { assigned_to: null, assigned_to_id: null };
  const state = await fixture(page, { rows: [
    pickup(301, { start_time: '07:00' }),
    pickup(302, { start_time: '20:00', scheduled_day: '2026-10-06', is_carryover: true }),
    pickup(303, { ...unassigned, start_time: '08:00' }),
    pickup(304, { ...unassigned, start_time: '21:00', scheduled_day: '2026-10-06', is_carryover: true }),
    pickup(305, { start_time: '07:30', scheduled_day: '2026-10-06', is_carryover: true, status: 'completed', completed_day: '2026-10-07', assigned_to_id: 42, assigned_to: 'Second Worker' }),
    pickup(306, { ...unassigned, start_time: '23:00', scheduled_day: '2026-10-05', is_carryover: true }),
    // An earlier date alone must not promote work that the server did not mark overdue.
    pickup(307, { start_time: '06:00', scheduled_day: '2026-10-06', is_carryover: false }),
  ] });
  await expect(page.locator('[data-day-schedule-card]')).toHaveText([306, 302, 304, 307, 301, 305, 303].map(id => new RegExp(`Vehicle task ${id}`)), { timeout: 15000 });
  await page.getByRole('button', { name: /^(By Employee|Employees)$/ }).click();
  await expect(page.getByRole('region', { name: 'My tasks', exact: true }).locator('[data-day-schedule-card]')).toHaveText([302, 307, 301].map(id => new RegExp(`Vehicle task ${id}`)));
  const unassignedRegion = page.getByRole('region', { name: 'Unassigned tasks', exact: true });
  await expect(unassignedRegion.locator('[data-day-schedule-card]')).toHaveText([306, 304, 303].map(id => new RegExp(`Vehicle task ${id}`)));
  await unassignedRegion.getByLabel('Search unassigned tasks').fill('Vehicle task 30');
  await expect(unassignedRegion.locator('[data-day-schedule-card]')).toHaveText([306, 304, 303].map(id => new RegExp(`Vehicle task ${id}`)));
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

for (const access of ['admin', 'manager', 'employee'] as const) test(`task notes remain visible after completion and editable only by admin or manager: ${access}`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await fixture(page, { manager: access === 'manager', user: { isAdmin: access === 'admin', isSuperAdmin: access === 'admin', isEmployee: access !== 'admin' }, rows: [
    task(401, 'turo:401', { type: 'pickup', category: 'Pick Up', location: '50 South Redwood Road', scheduled_day: '2026-10-06', is_carryover: true, carryover_note: 'Check the key envelope before pickup.' }),
  ] });
  const card = page.locator('[data-day-schedule-card]');
  await expect(card.locator('[data-carryover-note]')).toContainText('Check the key envelope before pickup.', { timeout: 15000 });
  await expect(card.locator('[data-carryover-note]')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await card.click();
  const popup = page.locator('[data-day-schedule-controls]');
  const editor = popup.getByRole('textbox', { name: 'Task note', exact: true });
  if (access === 'employee') {
    await expect(editor).toHaveCount(0);
    expect(state.writes).toEqual([]);
    return;
  }
  await editor.fill('Please take the spare key from the office.');
  await popup.getByRole('button', { name: 'Save task note', exact: true }).click();
  await expect.poll(() => state.writes.find(write => write.path.endsWith('/task-note'))?.body).toMatchObject({ eventId: 401, type: 'pickup', date: '2026-10-07', note: 'Please take the spare key from the office.' });
  await expect(editor).toHaveValue('Please take the spare key from the office.');
  await popup.getByRole('button', { name: 'Close task details', exact: true }).click();
  await expect(card.locator('[data-carryover-note]')).toContainText('Please take the spare key from the office.');
  await card.click();
  await expect(popup.getByRole('combobox', { name: 'Task driver' })).toHaveCount(0);
  await popup.getByRole('combobox', { name: 'Task status', exact: true }).click();
  await page.getByRole('option', { name: 'Completed', exact: true }).click();
  await expect(card.locator('[data-task-note]')).toContainText('Please take the spare key from the office.');
  await expect(editor).toBeVisible();
  await editor.fill('Completed — spare key returned.');
  await popup.getByRole('button', { name: 'Save task note', exact: true }).click();
  await expect(card.locator('[data-task-note]')).toContainText('Completed — spare key returned.');
  expect(state.errors).toEqual([]);
});

for (const type of ['custom', 'delivery']) test(`manual ${type} task completion shows a driver-required error and sends no status change until a driver is selected`, async ({ page }) => {
  const state = await fixture(page, { rows: [task(402, 'turo:402', { type, category: type === 'custom' ? 'Custom Entry' : 'Drop Off', location: 'Airport rental office' })] });
  await page.locator('[aria-label="Filter schedule by task type"]').getByRole('button', { name: 'Clear filter', exact: true }).click();
  await page.locator('[data-day-schedule-card]').click();
  const popup = page.locator('[data-day-schedule-controls]');
  await popup.getByRole('combobox', { name: 'Task status', exact: true }).click();
  await page.getByRole('option', { name: 'Completed', exact: true }).click();
  await expect(page.getByText('Select a driver before completing this task.', { exact: true })).toBeVisible();
  expect(state.writes.filter(write => write.path.endsWith('/status'))).toEqual([]);
  await popup.getByRole('combobox', { name: 'Task driver', exact: true }).click();await page.getByRole('option',{name:'Amy Driver',exact:true}).click();
  await expect.poll(() => state.writes.find(write => write.path.endsWith('/driver'))?.body).toMatchObject({ eventId: 402, employeeId: 42, assignmentType: 'employee', date: '2026-10-07' });
  await popup.getByRole('combobox', { name: 'Task status', exact: true }).click();
  await page.getByRole('option', { name: 'Completed', exact: true }).click();
  await expect.poll(() => state.writes.filter(write => write.path.endsWith('/status')).length).toBe(1);
  expect(state.errors).toEqual([]);
});

for (const choice of ['42', 'uber', 'na']) test(`employees load the staff driver picker and complete an airport drop-off with ${choice}`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const reads: string[] = [];
  page.on('request', request => { if (request.url().includes('/api/employees')) reads.push(new URL(request.url()).pathname); });
  const state = await fixture(page, { user: { id: 7, isAdmin: false, isEmployee: true, isSuperAdmin: false }, rows: [task(501, 'turo:501', { type: 'delivery', category: 'Drop Off', location: 'SLC Airport' })] });
  const card = page.locator('[data-day-schedule-card]');
  await expect(card.locator('span').filter({ hasText: /^Drop Off$/ })).toHaveClass(/bg-emerald-600/);
  await card.click();
  const popup = page.locator('[data-day-schedule-controls]');
  const driver = popup.getByRole('combobox', { name: 'Task driver', exact: true });
  await driver.click();
  await expect(page.getByRole('option',{name:'Test Worker',exact:true})).toHaveCount(0);
  for(const name of ['Amy Driver','Zoe Driver','Uber','N/A'])await expect(page.getByRole('option',{name,exact:true})).toBeEnabled();
  await page.getByRole('option',{name:choice==='42'?'Amy Driver':choice==='uber'?'Uber':'N/A',exact:true}).click();
  const mode = choice === '42' ? 'employee' : choice;
  await expect.poll(() => state.writes.find(write => write.path.endsWith('/driver'))?.body).toMatchObject({ assignmentType: mode, employeeId: choice === '42' ? 42 : null });
  await expect(driver).toContainText(choice==='42'?'Amy Driver':choice==='uber'?'Uber':'N/A');
  await popup.getByRole('combobox', { name: 'Task status', exact: true }).click();
  await page.getByRole('option', { name: 'Completed', exact: true }).click();
  await expect.poll(() => state.writes.filter(write => write.path.endsWith('/status')).length).toBe(1);
  expect(reads).toContain('/api/employees/picker');
  expect(reads).not.toContain('/api/employees');
  expect(state.errors).toEqual([]);
});

test('driver lookup failure keeps Uber and N/A selectable and supports retry without reopening', async ({ page }) => {
  await fixture(page, { pickerFailOnce: true, user: { id: 7, isAdmin: false, isEmployee: true, isSuperAdmin: false }, rows: [task(502, 'turo:502', { type: 'pickup', category: 'Pick Up', location: 'SLC Airport', airport_parking_required: true })] });
  const card = page.locator('[data-day-schedule-card]');
  await expect(card.locator('span').filter({ hasText: /^Pick Up$/ })).toHaveClass(/bg-rose-600/);
  await card.click();
  const popup = page.locator('[data-day-schedule-controls]');
  const driver = popup.getByRole('combobox', { name: 'Task driver', exact: true });
  await expect(popup.getByRole('alert')).toContainText('Employee drivers could not be loaded');
  await expect(driver).toBeEnabled();
  await driver.click();await page.getByRole('option',{name:'N/A',exact:true}).click();
  await expect(driver).toContainText('N/A');
  await popup.getByRole('button', { name: 'Retry drivers', exact: true }).click();
  await driver.click();await expect(page.getByRole('option',{name:'Amy Driver',exact:true})).toBeEnabled();await expect(page.getByRole('option',{name:'Test Worker',exact:true})).toHaveCount(0);await page.keyboard.press('Escape');
  await expect(popup.getByRole('button', { name: 'Retry drivers', exact: true })).toHaveCount(0);
});


for(const status of ['new','completed']) test(`task notes cover future owner and maintenance tasks without mixing matching IDs: ${status}`,async({page})=>{
 const state=await fixture(page,{date:'2099-01-07',manager:true,user:{isAdmin:false,isSuperAdmin:false,isEmployee:true},rows:[
  task(501,'owner_rental:501',{type:'owner_pickup',car_name:'Owner departure',status,is_carryover:false,scheduled_day:'2099-01-07'}),
  task(501,'owner_rental:501',{type:'owner_dropoff',car_name:'Owner return',status,is_carryover:false,scheduled_day:'2099-01-07',carryover_note:'Keep return separate.'}),
  task(501,'maintenance:501',{type:'maintenance',car_name:'Repair appointment',status,is_carryover:false,scheduled_day:'2099-01-07'}),
  task(501,'turo:501',{type:'task_driver',car_name:'Unrelated driver task',status,is_carryover:false,scheduled_day:'2099-01-07',carryover_note:'Existing driver note.'}),
 ]});
 await page.locator('[aria-label="Filter schedule by task type"]').getByRole('button',{name:'Clear filter',exact:true}).click();
 const cards=page.locator('[data-day-schedule-card]');await expect(cards).toHaveCount(4);
 for(const car of ['Owner departure','Repair appointment']){
  const card=cards.filter({hasText:car});await card.click();
  const popup=page.locator('[data-day-schedule-controls]');
  await popup.getByRole('textbox',{name:'Task note',exact:true}).fill(`Instructions for ${car}.`);
  await popup.getByRole('button',{name:'Save task note',exact:true}).click();
  await expect(card.locator('[data-task-note]')).toHaveText(`Note: Instructions for ${car}.`);
  await popup.getByRole('button',{name:'Close task details',exact:true}).click();
 }
 await expect(cards.filter({hasText:'Owner return'}).locator('[data-task-note]')).toContainText('Keep return separate.');
 await expect(cards.filter({hasText:'Unrelated driver task'}).locator('[data-task-note]')).toContainText('Existing driver note.');
 await page.reload();
 await page.locator('[aria-label="Filter schedule by task type"]').getByRole('button',{name:'Clear filter',exact:true}).click();
 await expect(cards.filter({hasText:'Repair appointment'}).locator('[data-task-note]')).toContainText('Instructions for Repair appointment.');
 await cards.filter({hasText:'Repair appointment'}).click();
 const popup=page.locator('[data-day-schedule-controls]');
 await popup.getByRole('textbox',{name:'Task note',exact:true}).fill('');
 await popup.getByRole('button',{name:'Save task note',exact:true}).click();
 await expect(cards.filter({hasText:'Repair appointment'}).locator('[data-task-note]')).toHaveCount(0);
 expect(state.writes.filter(w=>w.path.endsWith('/task-note')).map(w=>w.body.expectedNote)).toEqual([null,null,'Instructions for Repair appointment.']);
 expect(state.errors).toEqual([]);
});

test('task note save failure preserves the draft and original card note',async({page})=>{
 const state=await fixture(page,{rows:[task(502,'turo:502',{type:'pickup',category:'Pick Up',carryover_note:'Original note.',is_carryover:false})]});
 await page.route('**/api/operations/day-schedule/task-note',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'The task note could not be saved. Please retry.'})}));
 const card=page.locator('[data-day-schedule-card]');await card.click();
 const popup=page.locator('[data-day-schedule-controls]');const editor=popup.getByRole('textbox',{name:'Task note',exact:true});
 await editor.fill('Unsaved instructions.');await popup.getByRole('button',{name:'Save task note',exact:true}).click();
 await expect(popup.getByRole('alert')).toContainText('could not be saved');await expect(editor).toHaveValue('Unsaved instructions.');
 await expect(card.locator('[data-task-note]')).toContainText('Original note.');expect(state.errors).toEqual([]);
});

for (const width of [390,1280]) test(`Force update waits for sync, reports failures and removes stale tasks at ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:844});
  const rows=[task(91,'turo:91',{car_name:'GMC Acadia',type:'pickup',category:'Pick Up'})];
  await fixture(page,{date:'2026-11-07',rows});
  const card=page.locator('[data-day-schedule-card]').filter({hasText:'GMC Acadia'});
  await expect(card).toBeVisible();
  const requests:any[]=[];
  let release!:()=>void;
  let fail=true;
  await page.route('**/api/operations/day-schedule/force-update',async route=>{
    requests.push({method:route.request().method(),body:route.request().postDataJSON()});
    if(fail){await new Promise<void>(resolve=>{release=resolve;});return route.fulfill({status:502,json:{error:'Turo sync could not be confirmed. Please retry.'}});}
    return route.fulfill({json:{success:true,schedule:{date:'2026-11-07',events:[],work_shifts:[]}}});
  });
  await page.getByRole('button',{name:'Force update',exact:true}).click();
  await expect(page.getByRole('button',{name:'Updating…',exact:true})).toBeDisabled();
  await expect.poll(()=>requests.length).toBe(1);release();
  await expect(page.getByRole('alert').filter({hasText:'Turo sync could not be confirmed'})).toBeVisible();
  await expect(card).toBeVisible();
  fail=false;
  await page.getByRole('button',{name:'Force update',exact:true}).click();
  await expect(card).toHaveCount(0);
  expect(requests).toEqual([{method:'POST',body:{date:'2026-11-07'}},{method:'POST',body:{date:'2026-11-07'}}]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
for (const width of [390,1280]) test(`Force update rebuilds the schedule and says which emails could not be read at ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:844});
  const rows=[task(92,'turo:92',{car_name:'GMC Acadia',type:'pickup',category:'Pick Up'})];
  const state=await fixture(page,{date:'2026-11-07',rows});
  const card=page.locator('[data-day-schedule-card]').filter({hasText:'GMC Acadia'});
  await expect(card).toBeVisible();
  // One unreadable email no longer blocks the update: the cancelled trip's task goes, and the admin is told what was missed.
  await page.route('**/api/operations/day-schedule/force-update',route=>route.fulfill({json:{success:true,schedule:{date:'2026-11-07',events:[],work_shifts:[]},
    warnings:['1 Turo email could not be read and will be tried again: "Guest has changed their trip (70000001)". Every other email was imported.']}}));
  await page.getByRole('button',{name:'Force update',exact:true}).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByText('Schedule updated, with a warning',{exact:true})).toBeVisible();
  await expect(page.getByRole('region',{name:/Notifications/}).getByText(/1 Turo email could not be read and will be tried again: "Guest has changed their trip \(70000001\)"/)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(state.errors).toEqual([]);
});
test('Refresh trip from emails reports a trip Turo cancelled and takes it off the schedule',async({page})=>{
  const rows=[task(21,'turo:209',{type:'delivery',category:'Drop Off',car_name:'Subaru Outback 2024',plate:'TEST456',start_time:'15:00',scheduled_day:'2026-11-08'})];
  const state=await fixture(page,{date:'2026-11-08',rows});
  // A declined vehicle swap: no dates or vehicle to report, only the cancellation.
  await page.route('**/api/turo-trips/209/reparse',route=>{rows.splice(0);return route.fulfill({json:{success:true,data:{updated:true,cancelled:true,emailsScanned:3,parsed:{tripStart:null,tripEnd:null}}}});});
  const card=page.locator('[data-day-schedule-card][data-booking-key="turo:209"]');
  await card.click();const dialog=page.locator('[data-day-schedule-controls]');
  await dialog.getByRole('button',{name:'Refresh trip from emails',exact:true}).click();
  await expect(dialog).toHaveCount(0);await expect(card).toHaveCount(0);
  await expect(page.getByText('Trip cancelled',{exact:true})).toBeVisible();
  expect(state.errors).toEqual([]);
});
for(const user of [{isAdmin:true,isCoHost:true},{isAdmin:false,isEmployee:true},{isAdmin:true,viewAsEmployee:{employeeId:41}},{isAdmin:true,viewAsClient:{clientId:4}},{isAdmin:true,viewAsCoHost:{coHostId:4}}])test(`Force update is hidden for nonacting administrators ${JSON.stringify(user)}`,async({page})=>{
  await fixture(page,{user:{...user,isSuperAdmin:false}});
  await expect(page.getByLabel('Schedule date',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Force update',exact:true})).toHaveCount(0);
});

for (const width of [390,1280]) test(`refresh a Turo task from source emails without confusing task and trip IDs at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:1000});
  let attempts=0;
  const rows=[task(19,'turo:208',{type:'delivery',category:'Drop Off',car_name:'White Chevrolet Suburban 2026',plate:'TEST123',start_time:'15:00',scheduled_day:'2026-11-08'})];
  const state=await fixture(page,{date:'2026-11-08',rows});
  await page.route('**/api/turo-trips/208/reparse',async route=>{
    expect(route.request().method()).toBe('POST');attempts++;
    if(attempts===1)return route.fulfill({status:502,json:{success:false,message:'Source email service unavailable'}});
    if(attempts===2)return route.fulfill({json:{success:true,data:{emailsScanned:0,parsed:{tripStart:null,tripEnd:null}}}});
    rows.splice(0);
    return route.fulfill({json:{success:true,data:{updated:true,emailsScanned:2,parsed:{tripStart:'2026-08-11T21:00:00Z',tripEnd:'2026-08-14T18:00:00Z'}}}});
  });
  const card=page.locator('[data-day-schedule-card][data-booking-key="turo:208"]');
  await expect(card).toContainText('3:00 PM');await expect(card.locator('[data-booking-source]')).toHaveText('Turo');
  await card.click();const dialog=page.locator('[data-day-schedule-controls]');const refresh=dialog.getByRole('button',{name:'Refresh trip from emails',exact:true});
  await refresh.click();await expect(dialog.getByRole('alert')).toContainText('Source email service unavailable');await expect(card).toBeVisible();
  await refresh.click();await expect(dialog.getByRole('alert')).toContainText('No confirmed booking or trip-change email');await expect(card).toBeVisible();
  await refresh.click();await expect(dialog).toHaveCount(0);await expect(card).toHaveCount(0);
  expect(attempts).toBe(3);expect(state.errors).toEqual([]);
});

test('an accepted trip edit appears on the next automatic schedule refresh',async({page})=>{
 await page.clock.install({time:new Date('2026-10-07T16:00:00Z')});
 const rows=[task(19,'turo:208',{type:'pickup',category:'Pick Up',start_time:'10:30',extras:null})];
 const state=await fixture(page,{rows});const card=page.locator('[data-day-schedule-card][data-booking-key="turo:208"]');await expect(card).toContainText('10:30 AM');
 Object.assign(rows[0],{start_time:'13:30',location:'Changed return lot',extras:'Child seat'});
 await page.clock.fastForward(31_000);
 await expect(card).toContainText('1:30 PM');await expect(card).toContainText('Changed return lot');await expect(card).toContainText('Child seat');expect(state.errors).toEqual([]);
});

for(const width of [390,1280]) test(`a confirmed swap updates the vehicle, plate and flashing extras at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:1000});
 await page.clock.install({time:new Date('2026-11-08T16:00:00Z')});
 const rows=[task(19,'turo:208',{type:'pickup',category:'Pick Up',car_name:'Chevrolet Suburban 2026',plate:'OLD123',vehicle_swap_pending:true,extras:null,start_time:'12:00',scheduled_day:'2026-11-08'})];
 const state=await fixture(page,{date:'2026-11-08',rows,fleet:[{carId:101,carName:'Chevrolet Suburban 2026',plateNumber:'OLD123',vinNumber:null,carStatus:'available'},{carId:102,carName:'Chevrolet Tahoe 2025',plateNumber:'NEW123',vinNumber:null,carStatus:'available'}]});
 const card=page.locator('[data-day-schedule-card][data-booking-key="turo:208"]');
 await expect(card.locator('[data-vehicle-swap-pending]')).toContainText('replacement needs verification');
 Object.assign(rows[0],{car_name:'Chevrolet Tahoe 2025',plate:'NEW123',vehicle_swap_pending:false,extras:'Child safety seat',car_photo:'/homepage-hero-escalade.jpg'});
 await page.clock.fastForward(31_000);
 await expect(card).toContainText('Chevrolet Tahoe 2025');await expect(card).not.toContainText('Suburban');
 await expect(card.locator('[data-task-plate]')).toHaveText('NEW123');
 await expect(card.locator('[data-vehicle-swap-pending]')).toHaveCount(0);
 await expect(card.locator('[data-trip-extras]')).toContainText('Child safety seat');await expect(card.locator('[data-trip-extras]')).toHaveClass(/gla-trip-extras/);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(state.errors).toEqual([]);
});

test('refreshing an accepted swap without replacement details shows verification instead of a date-parsing error',async({page})=>{
 const rows=[task(19,'turo:208',{type:'pickup',category:'Pick Up'})];
 await fixture(page,{rows});
 await page.route('**/api/turo-trips/208/reparse',async route=>{
  Object.assign(rows[0],{vehicle_swap_pending:true});
  await route.fulfill({json:{success:true,data:{vehicleUpdated:true,updated:true,parsed:{tripStart:null,tripEnd:null}}}});
 });
 const card=page.locator('[data-day-schedule-card][data-booking-key="turo:208"]');await card.click();
 await page.locator('[data-day-schedule-controls]').getByRole('button',{name:'Refresh trip from emails',exact:true}).click();
 await expect(page.locator('[data-day-schedule-controls]')).toHaveCount(0);
 await expect(card.locator('[data-vehicle-swap-pending]')).toContainText('replacement needs verification');
});

for(const width of [390,1280])test(`employees choose a confirmed replacement and see swapped and modified details at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:1000});
 const rows=[task(19,'turo:208',{type:'pickup',category:'Pick Up',car_name:'Chevrolet Suburban 2026',plate:'OLD123',vehicle_swap:true,vehicle_swap_pending:true,vehicle_revision:null,extras:'Child seat',trip_changes:[{field:'trip_end',label:'Trip end',previous:'2026-11-06 21:00',current:'2026-11-08 12:00'}]})];
 const state=await fixture(page,{rows,user:{isAdmin:false,isEmployee:true,isSuperAdmin:false},fleet:[{carId:101,carName:'Chevrolet Suburban 2026',plateNumber:'OLD123',vinNumber:'OLDVIN',carStatus:'available'},{carId:102,carName:'Chevrolet Tahoe 2025',plateNumber:'NEW123',vinNumber:'NEWVIN',carStatus:'available'}]});
 const card=page.locator('[data-day-schedule-card]');await expect(card.locator('[data-swapped-badge]')).toHaveText('Swapped');await expect(card.locator('del')).toContainText('9:00 PM');
 await card.click();let attempts=0;
 await page.route('**/api/operations/day-schedule/trips/208/swap-vehicle',async route=>{
  expect(route.request().postDataJSON()).toEqual({carId:102,expectedRevision:null});attempts++;
  if(attempts===1)return route.fulfill({status:409,json:{error:'The reservation changed. Refresh it before choosing the replacement.'}});
  Object.assign(rows[0],{car_name:'Chevrolet Tahoe 2025',plate:'NEW123',vehicle_swap_pending:false,vehicle_revision:'2026-11-09T01:00:00Z'});
  return route.fulfill({json:{success:true}});
 });
 const picker=page.locator('[data-swap-vehicle-picker]');await picker.getByRole('combobox',{name:'Replacement vehicle'}).click();await page.getByRole('option',{name:'Chevrolet Tahoe 2025 · NEW123',exact:true}).click();
 await picker.getByRole('button',{name:'Confirm replacement vehicle'}).click();await expect(picker.getByRole('alert')).toContainText('reservation changed');await expect(card).toContainText('Suburban');
 await picker.getByRole('button',{name:'Confirm replacement vehicle'}).click();await expect(card).toContainText('Tahoe');await expect(card.locator('[data-task-plate]')).toHaveText('NEW123');await expect(card.locator('[data-swapped-badge]')).toHaveText('Swapped');await expect(card.locator('[data-trip-extras]')).toContainText('Child seat');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(state.errors).toEqual([]);
});

test('restores a missing pickup only after source verification, on its actual return day',async({page})=>{
 const rows:ReturnType<typeof task>[]=[];const state=await fixture(page,{rows});
 await page.route('**/api/operations/day-schedule/reservations/77770001',route=>route.fulfill({json:{success:true,tripId:208,reservationId:'77770001'}}));
 let verified=false;
 await page.route('**/api/turo-trips/208/reparse',route=>{verified=true;return route.fulfill({json:{success:true,data:{parsed:{tripEnd:'2026-11-08T19:00:00Z'}}}});});
 await page.route('**/api/operations/day-schedule?*',route=>route.fulfill({json:{date:'2026-11-08',events:rows,work_shifts:[]}}));
 await page.route('**/api/operations/day-schedule/reservations/77770001/restore',route=>{
  expect(verified).toBe(true);rows.push(task(19,'turo:208',{type:'pickup',category:'Pick Up',car_name:'Subaru Outback 2022',reservation_id:'77770001',start_time:'12:00',scheduled_day:'2026-11-08'}));
  return route.fulfill({json:{success:true,tripId:208,taskId:19,date:'2026-11-08',schedule:{date:'2026-11-08',events:rows,work_shifts:[]}}});
 });
 await page.getByRole('button',{name:'Restore reservation pickup',exact:true}).click();await page.getByLabel('Reservation number',{exact:true}).fill('77770001');await page.getByRole('button',{name:'Verify emails & restore pickup',exact:true}).click();
 await expect(page.getByLabel('Schedule date',{exact:true})).toHaveValue('2026-11-08');await expect(page.locator('[data-day-schedule-card]')).toContainText('Subaru Outback');await expect(page.locator('[data-day-schedule-card]')).toContainText('12:00 PM');expect(state.errors).toEqual([]);
});

test('driver picker excludes the signed-in employee while keeping other drivers, Uber and N/A available',async({page})=>{
 await fixture(page,{user:{isAdmin:false,isEmployee:true,isSuperAdmin:false},rows:[task(19,'turo:208',{type:'pickup',category:'Pick Up',location:'SLC Airport'})]});
 await page.locator('[data-day-schedule-card]').click();const picker=page.getByRole('combobox',{name:'Task driver',exact:true});
 await picker.click();await expect(page.getByRole('option',{name:'Amy Driver',exact:true})).toBeEnabled();await expect(page.getByRole('option',{name:'Test Worker',exact:true})).toHaveCount(0);await expect(page.getByRole('option',{name:'Uber',exact:true})).toBeEnabled();await expect(page.getByRole('option',{name:'N/A',exact:true})).toBeEnabled();
});

for(const width of [390,1280])test(`a successful restore reveals the verified pickup through existing filters at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:1000});
 const initial=[task(30,'turo:30',{type:'cleaning',category:'Cleaning'})];
 const state=await fixture(page,{date:'2026-11-07',rows:initial});
 const filters=page.locator('[aria-label="Filter schedule by task type"]');
 await filters.getByRole('button',{name:'Clear filter',exact:true}).click();
 await filters.getByRole('button',{name:/^Cleaning/}).click();
 await page.getByRole('combobox',{name:'Operations location',exact:true}).click();await page.getByRole('option',{name:'Wilmington',exact:true}).click();
 await page.getByRole('button',{name:/^(By Employee|Employees)$/}).click();
 let restored=false;
 const row=task(19,'turo:208',{type:'pickup',category:'Pick Up',car_name:'Subaru Outback 2022',plate:'UNMATCHED',reservation_id:'77770001',start_time:'12:00',scheduled_day:'2026-11-08',location:'50 South Redwood Road, Salt Lake City, UT',location_tag:'slc'});
 const schedule={date:'2026-11-08',events:[row],work_shifts:[]};
 await page.route('**/api/operations/day-schedule/reservations/77770001',route=>route.fulfill({json:{success:true,tripId:208,reservationId:'77770001'}}));
 await page.route('**/api/turo-trips/208/reparse',route=>route.fulfill({json:{success:true,data:{parsed:{tripEnd:'2026-11-08T19:00:00Z'}}}}));
 await page.route('**/api/operations/day-schedule?*',route=>route.fulfill({json:restored?schedule:{date:'2026-11-07',events:initial,work_shifts:[]}}));
 await page.route('**/api/operations/day-schedule/reservations/77770001/restore',route=>{restored=true;return route.fulfill({json:{success:true,tripId:208,taskId:19,date:'2026-11-08',schedule}});});
 await page.getByRole('button',{name:'Restore reservation pickup',exact:true}).click();await page.getByLabel('Reservation number',{exact:true}).fill('77770001');await page.getByRole('button',{name:'Verify emails & restore pickup',exact:true}).click();
 const card=page.locator('[data-day-schedule-card][data-booking-key="turo:208"][data-task-type="pickup"]');
 await expect(card).toBeVisible();await expect(card).toContainText('12:00 PM');
 await expect(page.getByRole('button',{name:'Timeline',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('combobox',{name:'Operations fleet'})).toContainText('All vehicles / records');
 await expect(page.getByRole('combobox',{name:'Operations location'})).toContainText('All locations');
 await expect(page).toHaveURL(/date=2026-11-08/);
 await expect(card).toBeFocused();await expect(page.locator('[data-restored-pickup-confirmation]')).toContainText('2026-11-08 · 12:00 PM');expect(state.errors).toEqual([]);
});

test('an active Subaru pickup keeps its fleet match from the saved VIN when its plate differs',async({page})=>{
 await fixture(page,{date:'2026-11-08',fleet:[{carId:101,carName:'Subaru Outback 2022',plateNumber:'CURRENT123',vinNumber:'VERIFIED-VIN-1',carStatus:'available'}],rows:[task(19,'turo:208',{type:'pickup',category:'Pick Up',car_name:'Subaru Outback 2022',plate:'OLDER123',vin_number:'VERIFIED-VIN-1',start_time:'12:00',scheduled_day:'2026-11-08'})]});
 const card=page.locator('[data-day-schedule-card][data-booking-key="turo:208"]');
 await expect(page.getByRole('combobox',{name:'Operations fleet'})).toContainText('Active vehicles');
 await expect(card).toBeVisible();await expect(card).toContainText('12:00 PM');
 await page.reload();await expect(card).toBeVisible();
});

for (const width of [390, 1280]) test(`cleaner-only employees default to Cleaning and can change their filters at ${width}px`, async ({page}) => {
  await page.setViewportSize({width, height:1000});
  const state = await fixture(page, {user:{isAdmin:false,isEmployee:true,isSuperAdmin:false}, taskCategories:['Cleaning']});
  const filters = page.locator('[aria-label="Filter schedule by task type"]');
  await expect(filters.getByRole('button',{name:/^Cleaning/})).toHaveAttribute('aria-pressed','true');
  await expect(filters.getByRole('button',{name:/^Pick Up/})).toHaveAttribute('aria-pressed','false');
  await expect(filters.getByRole('button',{name:/^Drop Off/})).toHaveAttribute('aria-pressed','false');
  await expect(page.locator('[data-day-schedule-card]')).toHaveCount(1);
  await expect(page.locator('[data-day-schedule-card]')).toContainText('Cleaning');
  await filters.getByRole('button',{name:/^Pick Up/}).click();
  await expect(page.locator('[data-day-schedule-card]')).toHaveCount(4);
  // Background role/preferences refresh must not overwrite a deliberate choice.
  await page.evaluate(() => { window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus')); });
  await expect(filters.getByRole('button',{name:/^Pick Up/})).toHaveAttribute('aria-pressed','true');
  await filters.getByRole('button',{name:'Clear filter',exact:true}).click();
  await expect(page.locator('[data-day-schedule-card]')).toHaveCount(5);
  await page.reload();
  await expect(filters.getByRole('button',{name:/^Cleaning/})).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('[data-day-schedule-card]')).toHaveCount(1);
  expect(state.errors).toEqual([]);
});

test('a filter choice made before employee defaults load is preserved', async ({page}) => {
  await fixture(page, {user:{isAdmin:false,isEmployee:true,isSuperAdmin:false}});
  let release!:()=>void;
  const waitForPreference = new Promise<void>(resolve => {release=resolve;});
  let preferenceRequested=false;
  await page.route('**/api/me/preferences/day-schedule', async route => {
    preferenceRequested=true; await waitForPreference;
    return route.fulfill({json:{myTasksFirst:true,employeeId:41,defaultTaskCategories:['Cleaning']}});
  });
  await page.reload();
  await expect.poll(()=>preferenceRequested).toBe(true);
  const filters = page.locator('[aria-label="Filter schedule by task type"]');
  await filters.getByRole('button',{name:'Clear filter',exact:true}).click();
  release();
  // The checkbox becomes enabled only after preferences arrive.
  await expect(page.getByRole('checkbox',{name:'My tasks first'})).toBeEnabled();
  await expect(page.locator('[data-day-schedule-card]')).toHaveCount(5);
  await expect(filters.getByRole('button',{name:/^Cleaning/})).toHaveAttribute('aria-pressed','false');
});

test('employees with driver and cleaner roles retain handoffs as the default', async ({page}) => {
  await fixture(page, {user:{isAdmin:false,isEmployee:true,isSuperAdmin:false}, taskCategories:['Pick Up','Drop Off']});
  const filters = page.locator('[aria-label="Filter schedule by task type"]');
  await expect(page.getByRole('checkbox',{name:'My tasks first'})).toBeEnabled();
  await expect(filters.getByRole('button',{name:/^Cleaning/})).toHaveAttribute('aria-pressed','false');
  await expect(filters.getByRole('button',{name:/^Pick Up/})).toHaveAttribute('aria-pressed','true');
  await expect(filters.getByRole('button',{name:/^Drop Off/})).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('[data-day-schedule-card]')).toHaveCount(4);
});

test('Day Schedule pauses polling in hidden tabs and refreshes when staff return',async({page})=>{
 await page.clock.install({time:new Date('2026-11-09T16:00:00Z')});
 await fixture(page,{date:'2026-11-09'});await expect(page.locator('[data-day-schedule-card]').first()).toBeVisible();
 let reads=0;
 await page.route('**/api/operations/day-schedule?*',route=>{reads++;return route.fulfill({json:{date:'2026-11-09',events:[],work_shifts:[]}});});
 await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange',{bubbles:true}));});
 await page.clock.fastForward(5*60*1000);expect(reads).toBe(0);
 await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});document.dispatchEvent(new Event('visibilitychange',{bubbles:true}));});
 await expect.poll(()=>reads).toBe(1);
 // The next check is scheduled once the first answer has been taken in, which can be a moment
 // after the request itself; move the clock on again until that minute has counted.
 await expect.poll(async()=>{if(reads<2)await page.clock.fastForward(60*1000);return reads;}).toBe(2);
});

test('super admins can assign themselves as the employee task driver',async({page})=>{
 const state=await fixture(page,{rows:[task(19,'turo:208',{type:'pickup',category:'Pick Up',location:'SLC Airport'})]});
 await page.locator('[data-day-schedule-card]').click();
 await page.getByRole('combobox',{name:'Task driver',exact:true}).click();
 await page.getByRole('option',{name:'Test Worker',exact:true}).click();
 await expect.poll(()=>state.writes.find(w=>w.path.endsWith('/driver'))?.body).toMatchObject({employeeId:41,assignmentType:'employee'});
});

for (const width of [1280, 390]) test(`a rental booked on our website carries the Direct rental badge on its hand-over and its return at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
  const direct = { car_name: '2023 GMC Yukon XL', guest_name: 'Kelsey Reid', reservation_id: null, detail: 'Direct rental GLA-AB12CD · Confirmed', assigned_to: null, assigned_to_id: null, extras: 'Ski Racks' };
  const state = await fixture(page, { rows: [
    task(2000000004, 'direct_booking:4', { ...direct, type: 'trip_start', category: 'Drop Off', start_time: '10:00' }),
    task(2000000004, 'direct_booking:4', { ...direct, type: 'trip_end', category: 'Pick Up', start_time: '16:30' }),
    task(19, 'turo:208', { type: 'pickup', category: 'Pick Up', start_time: '12:00' }),
  ] });
  const cards = page.locator('[data-day-schedule-card]:visible');
  await expect(cards.filter({ hasText: 'GMC Yukon XL' }).first()).toBeVisible({ timeout: 15000 });
  await expect(cards.filter({ hasText: 'GMC Yukon XL' }).locator('[data-booking-source="Direct rental"]:visible')).toHaveCount(2);
  await expect(cards.filter({ hasText: 'Vehicle task 19' }).locator('[data-booking-source="Turo"]:visible')).toHaveCount(1);
  await expect(page.locator('[data-booking-source="Direct booking"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  expect(state.errors).toEqual([]);
});

for (const width of [1280, 390]) test(`a last-minute Turo cancellation stays on its day as a big CANCELLED card with no work controls at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
  const state = await fixture(page, { rows: [
    task(22970, 'turo:22970', { type: 'trip_start', category: 'Drop Off', car_name: 'Chevrolet Tahoe 2020', plate: 'T739CK', start_time: '20:00', status: 'cancelled', trip_cancelled: true,
      cancellation_reason: 'Turo needed to cancel this trip because your vehicle is no longer available.', assigned_to: null, assigned_to_id: null, extras: null, reservation_id: '63470001' }),
    task(22965, 'turo:22965', { type: 'delivery', category: 'Drop Off', car_name: 'Chevrolet Suburban 2020', plate: 'G283ZZ', start_time: '21:00', assigned_to: null, assigned_to_id: null }),
  ], fleet: [
    { carId: 867, carName: 'Chevrolet Tahoe 2020', plateNumber: 'T739CK', vinNumber: null, carStatus: 'available' },
    { carId: 864, carName: 'Chevrolet Suburban 2020', plateNumber: 'G283ZZ', vinNumber: null, carStatus: 'available' },
  ] });
  const cancelled = page.locator('[data-day-schedule-card][data-trip-cancelled]:visible');
  await expect(cancelled).toHaveCount(1, { timeout: 15000 });
  await expect(cancelled.locator('[data-cancelled-banner]')).toHaveText(/cancelled/i);
  await expect(cancelled.locator('[data-task-status]')).toHaveText('Trip cancelled');
  await expect(cancelled.locator('[data-cancellation-reason]')).toContainText('no longer available');
  await expect(cancelled.locator('[data-booking-source="Turo"]')).toBeVisible();
  // The live booking next to it is unchanged.
  await expect(page.locator('[data-day-schedule-card]:visible', { hasText: 'G283ZZ' }).locator('[data-task-status]')).toHaveText('new');
  await cancelled.click();
  const popup = page.locator('[data-day-schedule-controls]');
  await expect(popup.locator('[data-cancelled-notice]')).toContainText('Nothing needs to be done');
  await expect(popup.getByRole('combobox', { name: 'Task status' })).toHaveCount(0);
  await expect(popup.getByRole('button', { name: 'Refuel' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `/tmp/claude-0/-home-user/c0da536b-8793-5de9-92b4-1770b7b2f8d5/scratchpad/cancelled-${width}.png` });
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('a cancelled trip with no reason from Turo says "No reason provided"', async ({ page }) => {
  await fixture(page, { rows: [
    task(22970, 'turo:22970', { type: 'trip_start', category: 'Drop Off', car_name: 'Chevrolet Tahoe 2020', plate: 'T739CK', start_time: '20:00', status: 'cancelled', trip_cancelled: true,
      cancellation_reason: null, assigned_to: null, assigned_to_id: null, extras: null, reservation_id: '63363113' }),
  ], fleet: [{ carId: 867, carName: 'Chevrolet Tahoe 2020', plateNumber: 'T739CK', vinNumber: null, carStatus: 'available' }] });
  const card = page.locator('[data-day-schedule-card][data-trip-cancelled]:visible');
  await expect(card.locator('[data-cancellation-reason]')).toHaveText('No reason provided', { timeout: 15000 });
  await card.click();
  await expect(page.locator('[data-cancelled-notice]')).toContainText('Reason: No reason provided.');
});
