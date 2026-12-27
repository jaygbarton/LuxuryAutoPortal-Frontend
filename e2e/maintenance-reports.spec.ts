import { expect, test } from '@playwright/test';
for (const width of [390,1280]) test(`one reservation card preserves all nine reports and their individual controls at ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:900});
  const base = {id:1,car_id:7,car_name:'Toyota Sienna',car_make:'Toyota',car_model:'Sienna',car_year:2020,car_plate:'ABC123',trip_reservation_id:'53923977',reservation_id:'53923977',trip_id:null,inspection_id:123,status:'new',assigned_to:'Andy Zhang',assigned_to_id:41,photos:[],notes:null,service_type:'other',task_description:'Car issue: Battery',created_at:'2026-10-20T12:00:00Z',reported_at:'2026-10-20T12:00:00Z'};
  const reports = Array.from({length:9},(_,i)=>({...base,id:i+1,task_description:`Reported issue ${i+1}`,notes:`Original note ${i+1}`,photos:[`https://storage.googleapis.com/luxury-auto-portal-files/task-photos/report-${i+1}.jpg`]}));
  const writes:{path:string;body:any}[]=[];
  const errors:string[]=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.route(url=>url.pathname.startsWith('/api/'), async route=>{
    const path=new URL(route.request().url()).pathname;
    if(route.request().method()==='PUT') writes.push({path,body:route.request().postDataJSON()});
    let result:any={success:true,data:[],total:0,notifications:[],unreadCount:0,appointments:[]};
    // Operations lists show "Active vehicles" by default, so the fixture's car is in the active fleet.
    if(path==='/api/operations/fleet-vehicles') result={success:true,data:[{carId:7,carName:'Toyota Sienna',plateNumber:'ABC123',vinNumber:null,carStatus:'active'}]};
    if(path==='/api/auth/me') result={user:{id:41,fullname:'Andy Zhang',name:'Andy Zhang',email:'admin@example.test',roleName:'Admin',isAdmin:true,isEmployee:false,isClient:false,isSuperAdmin:true,tourCompleted:true,effectiveTimezone:'America/Denver'}};
    if(path==='/api/operations/maintenance') result={success:true,total:1,data:[{...base,report_count:9,report_trip_count:1,reported_issues:reports.map(r=>r.task_description),report_ids:reports.map(r=>r.id),reported_reservations:['53923977']}]};
    if(path==='/api/service-workspace/maintenance/1/reports') result={reports,tripCount:1};
    if(path==='/api/cars/7') result={success:true,data:{id:7,makeModel:'Toyota Sienna',year:2020,plateNumber:'ABC123'}};
    if(path==='/api/cars') result={success:true,data:[{id:7,makeModel:'Toyota Sienna',year:2020,plateNumber:'ABC123'}]};
    await route.fulfill({json:result});
  });
  await page.goto('/admin/operations?tab=maintenance');
  const card=page.getByRole('article',{name:/Maintenance for/});
  await expect(card).toHaveCount(1,{timeout:20000});
  await expect(card).toContainText('9 reports · 1 trips');
  await expect(card).toContainText('Reservation # 53923977');
  await card.getByRole('button',{name:'View details',exact:true}).click();
  await card.getByRole('button',{name:/Reported issues and trips/}).click();
  const region=page.getByRole('region',{name:'Reports of this maintenance issue'});
  await expect(region.locator('article')).toHaveCount(9);
  for(let i=1;i<=9;i++) {
    await expect(region.getByText(`Original note ${i}`,{exact:true})).toBeVisible();
    await expect(region.getByRole('button',{name:`Edit report #${i}`,exact:true})).toBeVisible();
  }
  await expect(region.getByRole('link',{name:'Report file 1'})).toHaveCount(9);
  await region.getByRole('button',{name:'Edit report #9',exact:true}).click();
  await expect(page.getByRole('dialog').getByPlaceholder('What maintenance is needed...')).toHaveValue('Reported issue 9');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth+1)).toBe(true);
  await page.getByRole('dialog').getByRole('button',{name:'Update',exact:true}).click();
  await expect.poll(()=>writes).toContainEqual({path:'/api/operations/maintenance/9',body:expect.objectContaining({car_id:7,task_description:'Reported issue 9'})});
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('/admin/cars/7/maintenance');
  await expect(page.getByRole('heading',{name:'Car Maintenance',exact:true})).toBeVisible();
  await expect(page.getByText('Total: 1',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:/Reported issues and trips/}).click();
  await expect(page.getByRole('region',{name:'Reports of this maintenance issue'}).locator('article')).toHaveCount(9);
  expect(errors).toEqual([]);
});

for (const width of [390,1280]) test(`moving a report opens its older reservation card with the new trip visible at ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:900});
  let moved=false;
  const base={id:1,car_id:7,car_name:'Toyota Sienna',car_make:'Toyota',car_model:'Sienna',car_year:2020,car_plate:'ABC123',inspection_id:10,status:'new',photos:[],service_type:'other',task_description:'Car issue: Battery',trip_reservation_id:'older-trip'};
  const original={...base,id:99,inspection_id:20,reservation_id:'62113257',task_description:'Car issue: Battery',notes:'New report from the returning trip',trip_id:30};
  const card={...base,report_count:2,report_ids:[1,99],report_inspection_ids:[10,20],report_trip_count:2,reported_issues:['Car issue: Battery'],reported_reservations:['older-trip','62113257'],report_statuses:['new']};
  const requests:string[]=[];
  await page.route(url=>url.pathname.startsWith('/api/'),async route=>{
    const url=new URL(route.request().url()), path=url.pathname;requests.push(path+url.search);
    let json:any={success:true,data:[],total:0,appointments:[],notifications:[],unreadCount:0};
    if(path==='/api/operations/fleet-vehicles')json={success:true,data:[{carId:7,carName:'Toyota Sienna',plateNumber:'ABC123',vinNumber:null,carStatus:'active'}]};
    if(path==='/api/auth/me')json={user:{id:41,fullname:'Andy Zhang',roleName:'Admin',isAdmin:true,isSuperAdmin:true,tourCompleted:true,effectiveTimezone:'America/Denver'}};
    if(path==='/api/operations/inspections')json={success:true,total:moved?0:1,data:moved?[]:[{id:20,turo_trip_id:30,car_name:'Toyota Sienna',reservation_id:'62113257',status:'new',source:'manual',car_issue_types:['Battery'],photos:[]}]};
    if(path.endsWith('/move-to-maintenance')){moved=true;json={success:true,data:[original]};}
    if(path==='/api/operations/maintenance')json={success:true,total:1,data:[moved?card:base]};
    if(path==='/api/service-workspace/maintenance/1/reports')json={reports:[base,original],tripCount:2};
    if(path==='/api/cars')json={success:true,data:[{id:7,makeModel:'Toyota Sienna',year:2020,plateNumber:'ABC123'}]};
    await route.fulfill({json});
  });
  await page.goto('/admin/operations?tab=inspections');
  await page.getByTitle('Move to Maintenance',{exact:true}).click();
  const link=page.getByRole('link',{name:'View in Maintenance',exact:true});
  await expect(link).toHaveAttribute('href','/admin/operations?tab=maintenance&report=99');
  await link.click();
  const article=page.getByRole('article',{name:/Maintenance for/});
  await expect(article).toHaveCount(1);
  await expect(article).toContainText('62113257');
  await expect(page.getByRole('region',{name:'Reports of this maintenance issue'})).toContainText('New report from the returning trip');
  expect(requests.some(url=>url.includes('/api/operations/maintenance?reportId=99'))).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.reload();
  await expect(page.getByRole('region',{name:'Reports of this maintenance issue'})).toContainText('New report from the returning trip');
});

// Reservation 63387350 (Dec 2026): a card held four reports. "Completed" on the card closed only the top report,
// the next open one took its place, and the card still said New. Each report now says which issue a status is for.
for (const width of [390,1280]) test(`each report on a combined card has its own, named status at ${width}px`, async ({page}) => {
  await page.setViewportSize({width,height:900});
  const base={car_id:895,car_name:'Chevrolet Tahoe 2026',car_make:'Chevrolet',car_model:'Tahoe',car_year:2026,car_plate:'A931HA',trip_reservation_id:'63387350',reservation_id:'63387350',inspection_id:18019,photos:[],service_type:'other',assigned_to:null,notes:null};
  const reports=[
    {...base,id:503,task_description:'Car issue: LOW OIL',car_issue_type:'LOW OIL',status:'new'},
    {...base,id:500,task_description:'Car issue: Oil Change',car_issue_type:'Oil Change',status:'new'},
    {...base,id:501,task_description:'Car issue: NO PHOTO GAS LEVEL',car_issue_type:'NO PHOTO GAS LEVEL',status:'completed'},
  ];
  const writes:{path:string;body:any}[]=[];const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route(url=>url.pathname.startsWith('/api/'),async route=>{
    const path=new URL(route.request().url()).pathname;
    if(route.request().method()==='PUT'){writes.push({path,body:route.request().postDataJSON()});return route.fulfill({json:{success:true,data:{}}});}
    let json:any={success:true,data:[],total:0,appointments:[],notifications:[],unreadCount:0};
    if(path==='/api/operations/fleet-vehicles')json={success:true,data:[{carId:895,carName:'Chevrolet Tahoe 2026',plateNumber:'A931HA',vinNumber:null,carStatus:'active'}]};
    if(path==='/api/auth/me')json={user:{id:41,fullname:'Cathy M',roleName:'Admin',isAdmin:true,isSuperAdmin:true,tourCompleted:true,effectiveTimezone:'America/Denver'}};
    if(path==='/api/operations/maintenance')json={success:true,total:1,data:[{...reports[0],report_count:3,report_ids:[503,500,501],report_trip_count:1,reported_issues:reports.map(r=>r.task_description),reported_reservations:['63387350'],report_statuses:['new','completed']}]};
    if(path==='/api/service-workspace/maintenance/503/reports')json={reports,tripCount:1};
    if(path==='/api/cars')json={success:true,data:[{id:895,makeModel:'Chevrolet Tahoe',year:2026,plateNumber:'A931HA'}]};
    await route.fulfill({json});
  });
  await page.goto('/admin/operations?tab=maintenance');
  const card=page.getByRole('article',{name:/Maintenance for/});
  await expect(card).toHaveCount(1,{timeout:20000});
  // The card's own status says which report it is for.
  await expect(card.getByTestId('status-for-503').first()).toHaveText('Status of LOW OIL');
  await expect(card.getByRole('combobox',{name:/Change status of LOW OIL \(report #503\)/}).first()).toBeVisible();
  await card.getByRole('button',{name:'View details',exact:true}).click();
  await card.getByRole('button',{name:/Reported issues and trips/}).click();
  const region=page.getByRole('region',{name:'Reports of this maintenance issue'});
  await expect(region.locator('article')).toHaveCount(3);
  // Complete the oil change itself, from its own report.
  await region.getByRole('combobox',{name:'Change status of Oil Change (report #500)'}).click();
  await page.getByRole('option',{name:'Completed',exact:true}).click();
  await expect.poll(()=>writes).toContainEqual({path:'/api/operations/maintenance/500',body:{status:'completed'}});
  expect(writes.some(w=>w.path==='/api/operations/maintenance/503')).toBe(false);
  await expect(page.getByText('Oil Change (report #500) is now Completed. The card\'s other reports keep their own status.').first()).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});

// Administrators can clear out open reports that have sat for more than a week. They see the list first, and only
// the reports on the list are deleted.
for (const width of [390, 1280]) test(`an admin lists old open reports, then deletes exactly those, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.clock.setFixedTime(new Date('2026-12-27T19:00:00Z'));
  const old = [
    { id: 11, carId: 7, car: 'Toyota Sienna', plate: 'ABC123', status: 'damage_reported', issue: 'Front left tire worn', reservation: '53923977', assignedTo: 'Sam Driver', createdAt: '2026-11-27T19:00:00.000Z', hasAppointment: true },
    { id: 12, carId: 7, car: 'Toyota Sienna', plate: 'ABC123', status: 'in_progress', issue: 'Brakes squeal', reservation: null, assignedTo: null, createdAt: '2026-12-18 19:00:00', hasAppointment: false },
    { id: 13, carId: null, car: 'Vehicle not set', plate: null, status: 'new', issue: 'Windshield chip', reservation: null, assignedTo: null, createdAt: '2026-12-10T19:00:00.000Z', hasAppointment: false },
  ];
  const state = { reports: old, admin: true, deletes: [] as any[], lists: 0 };
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.route(url => url.pathname.startsWith('/api/'), async route => {
    const path = new URL(route.request().url()).pathname;
    let json: any = { success: true, data: [], total: 0, notifications: [], unreadCount: 0, appointments: [] };
    if (path === '/api/operations/fleet-vehicles') json = { success: true, data: [{ carId: 7, carName: 'Toyota Sienna', plateNumber: 'ABC123', vinNumber: null, carStatus: 'active' }] };
    if (path === '/api/auth/me') json = { user: { id: 41, fullname: 'Andy Zhang', name: 'Andy Zhang', email: 'admin@example.test', roleName: state.admin ? 'Admin' : 'Employee', isAdmin: state.admin, isEmployee: !state.admin, isClient: false, tourCompleted: true, effectiveTimezone: 'America/Denver' } };
    if (path === '/api/operations/maintenance/old-open') { state.lists++; json = { success: true, days: 7, batch: 500, count: state.reports.length, reports: state.reports }; }
    if (path === '/api/operations/maintenance/old-open/delete') {
      const body = route.request().postDataJSON(); state.deletes.push(body);
      state.reports = state.reports.filter(report => !body.ids.includes(report.id));
      json = { success: true, deleted: body.ids.length - 1, skipped: 1, failed: 0 }; // one was completed by someone else meanwhile
    }
    await route.fulfill({ json });
  });
  await page.goto('/admin/operations?tab=maintenance');
  await page.getByRole('button', { name: 'More maintenance actions' }).click({ timeout: 25_000 });
  await page.getByRole('menuitem', { name: 'Delete old open reports' }).click();

  const dialog = page.locator('[data-old-open-reports]');
  await expect(dialog.getByRole('heading', { name: 'Delete old open reports' })).toBeVisible();
  await expect(dialog).toContainText('Reports that are New, Maintenance Reported or In Progress and were reported more than 7 days ago. In Review, In Repair and completed reports are not touched.');
  await expect(dialog.locator('[data-old-open-count]')).toHaveText('3 reports found.');
  const first = dialog.locator('[data-old-open-report="11"]');
  await expect(first).toContainText('Toyota Sienna · ABC123');
  await expect(first).toContainText('Maintenance Reported · #11');
  await expect(first).toContainText('Front left tire worn');
  await expect(first).toContainText('Reported Nov 27, 2026 (30 days ago) · Reservation 53923977 · Sam Driver · Has a confirmed appointment');
  await expect(dialog.locator('[data-old-open-report="12"]')).toContainText('In Progress · #12');
  await expect(dialog.locator('[data-old-open-report="12"]')).toContainText('Reported Dec 18, 2026 (9 days ago)');
  await expect(dialog.locator('[data-old-open-report="13"]')).toContainText('Vehicle not set');
  await expect(dialog.locator('[data-old-open-report="13"]')).toContainText('New · #13');
  await expect(dialog).toContainText('Deleting cannot be undone. Each report is removed from its car\'s history, and the 1 confirmed appointment above is cancelled.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  if (process.env.MAINTENANCE_SCREENSHOT_DIR) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.MAINTENANCE_SCREENSHOT_DIR}/old-open-reports-${width}.png` }); }

  // Nothing is deleted by looking, and the button stays off until the box is ticked.
  const remove = dialog.getByRole('button', { name: 'Delete 3 reports' });
  await expect(remove).toBeDisabled();
  await dialog.getByRole('button', { name: 'Keep them' }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.deletes).toEqual([]);

  // Opened again the box starts unticked. Ticked and pressed, exactly the three listed ids are sent.
  await page.getByRole('button', { name: 'More maintenance actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete old open reports' }).click();
  await expect(remove).toBeDisabled();
  await dialog.getByLabel('I looked at the list and want these 3 reports deleted for good.').check();
  await remove.click();
  await expect(dialog).toHaveCount(0);
  expect(state.deletes).toEqual([{ ids: [11, 12, 13] }]);
  await expect(page.getByText('2 reports deleted', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('1 report had changed since the list was made and was left alone.', { exact: true }).first()).toBeVisible();

  // With nothing left the dialog says so and offers no delete.
  await page.getByRole('button', { name: 'More maintenance actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete old open reports' }).click();
  await expect(dialog.getByRole('status')).toHaveText('There are no open reports older than 7 days. Nothing to delete.');
  await expect(dialog.getByRole('button', { name: /^Delete/ })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Close' }).click();

  // An employee is not offered it.
  state.admin = false;
  await page.reload();
  await page.getByRole('button', { name: 'More maintenance actions' }).click({ timeout: 25_000 });
  await expect(page.getByRole('menuitem', { name: 'Add Task' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Delete old open reports' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
