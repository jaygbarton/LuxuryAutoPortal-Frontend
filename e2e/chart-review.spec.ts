import{test,expect,type Page}from'@playwright/test';
import { PDFDocument } from 'pdf-lib';
async function fixture(page:Page,options:{manager?:boolean;home?:'slc'|'wilmington';cohost?:boolean;reviewRequests?:boolean}={}){
 const writes:any[]=[],reads:string[]=[],errors:string[]=[];
 const entry:any={key:'receipt:1',sourceId:1,adjustmentId:null,version:0,kind:'parking',date:'2026-10-01',employeeId:41,carId:101,amount:50,sourceAmount:50,name:'Own Driver',sourceEmployeeName:'Own Driver',carName:'Own vehicle',returnReference:'turo:9',decision:'auto',reason:'',exclusion:'$40+ ticket awaiting manager review',anomaly:true,reservation:'RES-9'};
 Object.assign(entry,{reviewed:false,reviewVersion:0,reviewRequested:false,reviewRequestReason:null});
 const entries=options.reviewRequests?[entry,{...entry,key:'receipt:2',sourceId:2,date:'2026-10-02',reviewRequested:true,reviewRequestReason:'Guest returned late; parking charge needs manager review'},{...entry,key:'receipt:3',sourceId:3,date:'2026-10-03',kind:'gas',amount:25,sourceAmount:25,anomaly:false,reviewed:true,reviewVersion:1,exclusion:null}]:[entry];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route(url=>url.pathname.startsWith('/api/'),async route=>{
  const req=route.request(),url=new URL(req.url()),path=decodeURIComponent(url.pathname);let body:any={success:true,data:[],total:0,events:[],notifications:[],unreadCount:0};
  if(req.method()==='GET')reads.push(path+url.search);else writes.push({path,body:req.headers()['content-type']?.includes('application/json')?req.postDataJSON():null});
  if(path==='/api/auth/me')body={user:{id:7,name:'Own Employee',roleName:'Admin',isAdmin:true,isEmployee:false,isSuperAdmin:true,isClient:false,tourCompleted:true,effectiveTimezone:'America/Denver'}};
  else if(path==='/api/me/workspace-context')body={homeLocation:options.home??'slc',allowedLocations:options.cohost?['wilmington']:['slc','wilmington'],coHostScoped:!!options.cohost,impersonating:false};
  else if(path==='/api/operations/chart-management/access')body={canManage:!!options.manager};
  else if(path==='/api/operations/chart-management'&&req.method()==='GET')body={entries,drivers:[{employeeId:41,name:'Own Driver'},{employeeId:42,name:'Second Driver'}],cars:[{carId:101,name:'Own vehicle'}]};
  else if(path.startsWith('/api/operations/chart-management/')&&req.method()==='PUT'){const target=entries.find(e=>path.endsWith('/'+e.key))!;Object.assign(target,req.postDataJSON());target.name=target.employeeId===42?'Second Driver':target.employeeId?'Own Driver':'No one';target.exclusion=target.decision==='exclude'?'Excluded by manager':null;target.version++;target.reviewed=true;target.reviewVersion++;body={key:target.key,version:target.version};}
  else if(path.endsWith('/review')&&req.method()==='PATCH'){const target=entries.find(e=>path.endsWith('/'+e.key+'/review'))!;target.reviewed=req.postDataJSON().reviewed;target.reviewVersion++;body={reviewed:target.reviewed,reviewVersion:target.reviewVersion};}
  else if(path==='/api/operations/chart-management'&&req.method()==='POST')body={key:'manual:2',version:1};
  else if(path==='/api/operations/chart-management/receipt:1/receipts')body={files:[{name:'Receipt 1',url:'/api/operations/chart-management/receipt%3A1/receipts/0/file'}]};
  else if(path==='/api/operations/chart-management/receipt:1/receipts/0/file'){await route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jE1sAAAAASUVORK5CYII=','base64')});return;}
  else if(path.endsWith('/history'))body={history:[{version:1,actor_id:7,created_at:'2026-10-30',after_json:{decision:'exclude',reason:'Special case'}}]};
  else if(path==='/api/me/preferences/day-schedule')body={myTasksFirst:true,employeeId:41};
  else if(path==='/api/operations/day-schedule')body={date:url.searchParams.get('date'),events:[],work_shifts:[]};
  else if(path==='/api/operations/day-schedule/driver-rankings')body={parking:[{employeeId:41,name:'Own Driver',total:12,trips:2,receipts:2,average:6,pending:0}],gas:[{employeeId:41,name:'Own Driver',total:125,receipts:3,pending:0}]};
  else if(path==='/api/developer/direct-booking-preview/vehicles')body={vehicles:[{carId:101,name:'Utah preview vehicle',city:'Salt Lake City',state:'UT',photo:null,baseDailyRate:100,isListed:true},{carId:202,name:'Wilmington preview vehicle',city:'Wilmington',state:'NC',photo:null,baseDailyRate:100,isListed:true}]};
  else if(path==='/api/developer/direct-booking-preview/drafts')body={drafts:[]};
  else if(path==='/api/cars')body={success:true,data:[],pagination:{total:0,page:1,limit:10,totalPages:0}};
  else if(path==='/api/internal-calendar/events')body={role:'admin',timezone:'America/Denver',from:'2026-10-01',to:'2026-10-31',complete:true,availabilityComplete:true,warnings:[],cars:[{carId:101,carName:'Utah vehicle',carStatus:'active',plate:'UT1',locationTag:'slc'},{carId:202,carName:'Wilmington vehicle',carStatus:'active',plate:'NC1',locationTag:'wilmington'}],events:[]};
  await route.fulfill({contentType:'application/json',body:JSON.stringify(body)});
 });return{writes,reads,errors};
}
for(const width of[390,1440])test.describe(`${width}px manager review`,()=>{
 test.use({viewport:{width,height:1000}});
 test('manager sees red anomalies, can exclude with no employee, and saves a chart-only review',async({page})=>{
  const state=await fixture(page,{manager:true});await page.goto('/admin/operations?tab=chart-management');
  const row=page.getByRole('article',{name:'Chart entry receipt:1'});await expect(row).toContainText('$40+ parking anomaly');await expect(row).toHaveClass(/border-red-400/);
  await page.screenshot({path:`/workspace/artifacts/chart-management-${width}.png`,fullPage:true,animations:'disabled'});
  await row.getByRole('button',{name:'Edit',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Edit chart entry'});
  await dialog.locator('select[aria-label="Chart employee"]').selectOption('');
  // Airport parking also credits the task's driver, which can be excluded separately.
  await expect(dialog.locator('select[aria-label="Chart driver"]')).toHaveValue('auto');
  await dialog.locator('select[aria-label="Chart driver"]').selectOption('none');
  await dialog.locator('select[aria-label="Chart inclusion"]').selectOption('exclude');
  await dialog.getByLabel('Reason for chart change').fill('Special-case ticket, do not count');await dialog.getByRole('button',{name:'Save chart entry'}).click();
  await expect(dialog).toHaveCount(0);expect(state.writes).toHaveLength(1);expect(state.writes[0]).toMatchObject({path:'/api/operations/chart-management/receipt:1',body:{employeeId:null,decision:'exclude',version:0,amount:50,driverMode:'none',driverEmployeeId:null}});
  await expect(row).toContainText('No one');await row.getByRole('button',{name:'History'}).click();await expect(page.getByRole('dialog',{name:'Chart edit history'})).toContainText('Special case');
  expect(state.writes.some(w=>w.path.includes('expense-form'))).toBe(false);expect(state.errors).toEqual([]);
 });
});
test('an admin without Manager cannot see the tab or load review data through a direct URL',async({page})=>{
 const state=await fixture(page);await page.goto('/admin/operations?tab=chart-management');
 await expect(page.getByRole('alert').filter({hasText:'Manager role required'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Chart Management',exact:true})).toHaveCount(0);
 expect(state.reads.some(url=>url.startsWith('/api/operations/chart-management?'))).toBe(false);expect(state.writes).toEqual([]);
});
test('manual chart entries have a request ID and require an explicit employee and review reason',async({page})=>{
 const state=await fixture(page,{manager:true});await page.goto('/admin/operations?tab=chart-management');await page.getByRole('button',{name:'Add chart entry'}).click();
 const dialog=page.getByRole('dialog',{name:'Add chart entry'});await dialog.locator('select[aria-label="Chart"]').selectOption('gas');await dialog.locator('select[aria-label="Chart employee"]').selectOption('42');await dialog.getByLabel('Chart amount').fill('55');await dialog.locator('select[aria-label="Chart inclusion"]').selectOption('include');await dialog.getByLabel('Reason for chart change').fill('Manual gas reimbursement chart correction');await dialog.getByRole('button',{name:'Save chart entry'}).click();
 await expect(dialog).toHaveCount(0);expect(state.writes[0]).toMatchObject({path:'/api/operations/chart-management',body:{kind:'gas',employeeId:42,amount:55,decision:'include',version:0}});expect(state.writes[0].body.requestId).toMatch(/^[0-9a-f-]{36}$/);expect(state.errors).toEqual([]);
});
test('Wilmington co-host workspace starts at Wilmington and does not offer another city',async({page})=>{
 const state=await fixture(page,{home:'wilmington',cohost:true});await page.goto('/admin/operations?tab=day-schedule');
 await expect(page.getByRole('combobox',{name:'Operations location'})).toHaveText('Wilmington');await page.getByRole('combobox',{name:'Operations location'}).click();await expect(page.getByRole('option',{name:'SLC',exact:true})).toHaveCount(0);await expect(page.getByRole('option',{name:'All locations',exact:true})).toHaveCount(0);expect(state.errors).toEqual([]);
});
test('Utah home defaults cars to UT and the calendar to Utah, while allowing an explicit location change',async({page})=>{
 const state=await fixture(page,{home:'slc'});await page.goto('/cars');await expect.poll(()=>state.reads.some(url=>url.startsWith('/api/cars?')&&url.includes('state=UT'))).toBe(true);
 await page.goto('/admin/trip-calendar?from=2026-10-01&to=2026-10-31');await expect(page.locator('select[aria-label="Workspace location"]')).toHaveValue('slc');await expect(page.getByText('Utah vehicle',{exact:true}).first()).toBeVisible();await expect(page.getByText('Wilmington vehicle',{exact:true})).not.toBeVisible();await page.locator('select[aria-label="Workspace location"]').selectOption('wilmington');await expect(page.getByText('Wilmington vehicle',{exact:true}).first()).toBeVisible();expect(state.errors).toEqual([]);
});

test('direct-booking preview uses the saved home city without changing its isolated preview behavior',async({page})=>{
 const state=await fixture(page,{home:'wilmington'});await page.goto('/admin/developer/direct-bookings');
 await expect(page.locator('#preview-city-native')).toHaveValue('Wilmington, NC');
 await expect(page.getByText('Wilmington preview vehicle',{exact:true})).toBeVisible();await expect(page.getByText('Utah preview vehicle',{exact:true})).toHaveCount(0);
 await page.locator('#preview-city-native').selectOption('');await expect(page.getByText('Utah preview vehicle',{exact:true})).toBeVisible();expect(state.writes).toEqual([]);expect(state.errors).toEqual([]);
});

for(const width of[390,1440])test(`force inclusion reassigns only the chart and preserves form attribution at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:844});
 const state=await fixture(page,{manager:true});await page.goto('/admin/operations?tab=chart-management');
 const row=page.getByRole('article',{name:'Chart entry receipt:1'});await row.getByRole('button',{name:'Edit',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Edit chart entry'});
 await dialog.locator('select[aria-label="Chart employee"]').selectOption('42');
 await dialog.getByLabel('Airport-return trip reference').fill('');
 await dialog.locator('select[aria-label="Chart inclusion"]').selectOption('force');
 await expect(dialog).toContainText('Form filler (charts only)');
 await expect(dialog).toContainText('An unverified parking entry counts once as a trip');
 await dialog.getByLabel('Reason for chart change').fill('Reviewed receipt: Second Driver completed airport pickup');
 await dialog.getByRole('button',{name:'Save chart entry'}).click();await expect(dialog).toHaveCount(0);
 expect(state.writes).toHaveLength(1);expect(state.writes[0]).toMatchObject({path:'/api/operations/chart-management/receipt:1',body:{employeeId:42,decision:'force',returnReference:'',amount:50}});
 await expect(row).toContainText('Form filler: Second Driver');await expect(row).toContainText('Form employee: Own Driver');await expect(row).toContainText('Force included by manager');
 await page.screenshot({path:`/workspace/artifacts/chart-force-${width}.png`,fullPage:true,animations:'disabled'});
 expect(state.errors).toEqual([]);
});

test('receipt review loads the original file in the app from both the entry and its edit dialog',async({page})=>{
 await page.addInitScript(()=>{
  const original=window.fetch.bind(window);(window as any).chartReceiptFetches=[];
  window.fetch=(input,init)=>{if(String(input).includes('/receipts/0/file'))(window as any).chartReceiptFetches.push({credentials:init?.credentials});return original(input,init);};
 });
 const state=await fixture(page,{manager:true});await page.goto('/admin/operations?tab=chart-management');
 const row=page.getByRole('article',{name:'Chart entry receipt:1'});await row.getByRole('button',{name:'View receipts'}).click();
 const viewer=page.getByRole('dialog',{name:'Entry receipts'});await expect(viewer.getByRole('img',{name:'Receipt 1'})).toBeVisible();
 await expect.poll(()=>viewer.getByRole('img',{name:'Receipt 1'}).evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBe(1);
 expect(state.reads.some(url=>url.includes('/receipts/0/file'))).toBe(true);
 expect(await page.evaluate(()=>(window as any).chartReceiptFetches)).toEqual([{credentials:'include'}]);
 await viewer.getByRole('button',{name:'Close receipts'}).click();await row.getByRole('button',{name:'Edit',exact:true}).click();
 const edit=page.getByRole('dialog',{name:'Edit chart entry'});await edit.getByRole('button',{name:'View receipts'}).click();
 await expect(viewer.getByRole('img',{name:'Receipt 1'})).toBeVisible();await viewer.getByRole('button',{name:'Close receipts'}).click();await expect(edit).toBeVisible();
 expect(state.writes).toEqual([]);expect(state.errors).toEqual([]);
});

test('receipt review supports original PDF attachments on a short mobile screen',async({page})=>{
 await page.setViewportSize({width:390,height:667});const state=await fixture(page,{manager:true});
 const pdf=await PDFDocument.create();pdf.addPage().drawText('Airport parking receipt - $50.00');const bytes=Buffer.from(await pdf.save());
 await page.route(url=>decodeURIComponent(url.pathname).endsWith('/chart-management/receipt:1/receipts/0/file'),route=>route.fulfill({contentType:'application/pdf',body:bytes}));
 await page.goto('/admin/operations?tab=chart-management');await page.getByRole('button',{name:'View receipts',exact:true}).click();
 const viewer=page.getByRole('dialog',{name:'Entry receipts'});await expect(viewer.locator('iframe[title="Receipt 1"]')).toBeVisible();await expect(viewer).not.toContainText('Couldn’t load receipt');
 const panel=await viewer.boundingBox();expect(panel!.width).toBeLessThanOrEqual(390);expect(panel!.height).toBeLessThanOrEqual(667*.91);
 await viewer.getByRole('button',{name:'Close receipts'}).click();expect(state.writes).toEqual([]);expect(state.errors).toEqual([]);
});

test('receipt review displays missing-file errors without opening raw storage links',async({page})=>{
 const state=await fixture(page,{manager:true});
 await page.route(url=>decodeURIComponent(url.pathname).endsWith('/chart-management/receipt:1/receipts/0/file'),route=>route.fulfill({status:404,contentType:'application/json',body:JSON.stringify({error:'Original receipt file could not be found.'})}));
 await page.goto('/admin/operations?tab=chart-management');await page.getByRole('button',{name:'View receipts',exact:true}).click();
 const viewer=page.getByRole('dialog',{name:'Entry receipts'});await expect(viewer).toContainText('Original receipt file could not be found.');
 await expect(viewer.locator('a[href*="storage.googleapis.com"]')).toHaveCount(0);expect(state.writes).toEqual([]);expect(state.errors).toEqual([]);
});

for(const width of[390,1440])test(`review filters, yellow employee requests and the actual monthly charts work at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:844});const state=await fixture(page,{manager:true,reviewRequests:true});await page.goto('/admin/operations?tab=chart-management');
 const charts=page.getByRole('complementary',{name:'Driver receipt charts'});await expect(charts.getByRole('region',{name:'Airport parking average'})).toBeVisible();await expect(charts).toContainText('$12.00 ÷ 2 Airport runs');await expect(charts).toContainText('$125.00');
 const rows=page.getByRole('article');await expect(rows).toHaveCount(3);await expect(rows.first()).toHaveAttribute('aria-label','Chart entry receipt:2');
 const requested=page.getByRole('article',{name:'Chart entry receipt:2'});await expect(requested).toHaveClass(/bg-amber-50/);await expect(requested).toContainText('Guest returned late');
 await requested.screenshot({path:`/workspace/artifacts/chart-review-request-card-${width}.png`,animations:'disabled'});
 await page.getByRole('button',{name:'Reviewed (1)',exact:true}).click();await expect(rows).toHaveCount(1);await expect(rows.first()).toHaveAttribute('aria-label','Chart entry receipt:3');await expect(charts).toContainText('$12.00 ÷ 2 Airport runs');
 await page.getByRole('button',{name:'Unreviewed (2)',exact:true}).click();await expect(rows).toHaveCount(2);
 await requested.getByRole('button',{name:'Mark reviewed',exact:true}).click();await expect(rows).toHaveCount(1);await expect(page.getByRole('button',{name:'Reviewed (2)',exact:true})).toBeVisible();
 expect(state.writes[0]).toMatchObject({path:'/api/operations/chart-management/receipt:2/review',body:{reviewed:true,version:0}});
 await page.getByRole('button',{name:'Reviewed (2)',exact:true}).click();await expect(requested).toBeVisible();await expect(requested).not.toHaveClass(/bg-amber-50/);await expect(requested).toContainText('Excluded: $40+');
 await requested.getByRole('button',{name:'Mark unreviewed',exact:true}).click();await page.getByRole('button',{name:'All entries (3)',exact:true}).click();await expect(requested).toHaveClass(/bg-amber-50/);
 await page.locator('select[aria-label="Sort chart entries"]').selectOption('newest');await expect(rows.first()).toHaveAttribute('aria-label','Chart entry receipt:3');await page.locator('select[aria-label="Sort chart entries"]').selectOption('oldest');await expect(rows.first()).toHaveAttribute('aria-label','Chart entry receipt:1');
 await page.locator('select[aria-label="Sort chart entries"]').selectOption('priority');await page.screenshot({path:`/workspace/artifacts/chart-review-requests-${width}.png`,fullPage:true,animations:'disabled'});
 expect(state.writes.some(w=>w.path.includes('expense-form'))).toBe(false);expect(state.errors).toEqual([]);
});

test('marking entries reviewed shows at once, does not block the next entry, and a failed save is put back',async({page})=>{
 await page.setViewportSize({width:1440,height:900});const state=await fixture(page,{manager:true,reviewRequests:true});
 // Saves take 1.5 s, like the live server on a slow day; the save for receipt:1 is refused.
 await page.route(url=>url.pathname.endsWith('/review'),async route=>{
  if(route.request().method()!=='PATCH')return route.fallback();
  await new Promise(resolve=>setTimeout(resolve,1500));
  if(route.request().url().includes('receipt%3A1')||route.request().url().includes('receipt:1'))return route.fulfill({status:409,json:{error:'Another manager changed the review status. Reload before saving.'}});
  return route.fallback();
 });
 await page.goto('/admin/operations?tab=chart-management');
 const second=page.getByRole('article',{name:'Chart entry receipt:2'}),first=page.getByRole('article',{name:'Chart entry receipt:1'});
 await expect(second.getByRole('button',{name:'Mark reviewed',exact:true})).toBeVisible();
 await second.getByRole('button',{name:'Mark reviewed',exact:true}).click();
 // Shown before the save has answered, and only this entry's button waits.
 await expect(second.getByText('Reviewed',{exact:true})).toBeVisible({timeout:500});
 await expect(second.getByRole('button',{name:'Mark unreviewed',exact:true})).toBeDisabled();
 await expect(first.getByRole('button',{name:'Mark reviewed',exact:true})).toBeEnabled();
 await first.getByRole('button',{name:'Mark reviewed',exact:true}).click();
 await expect(first.getByText('Reviewed',{exact:true})).toBeVisible({timeout:500});
 // The accepted save stays; the refused one goes back and says why.
 await expect(second.getByRole('button',{name:'Mark unreviewed',exact:true})).toBeEnabled({timeout:5000});
 await expect(first.getByText('Unreviewed',{exact:true})).toBeVisible({timeout:5000});
 await expect(page.getByText('Review status was not saved',{exact:true})).toBeVisible();
 await expect(page.getByRole('region',{name:'Driver chart management'}).getByRole('alert').filter({hasText:'Another manager changed the review status. Reload before saving.'})).toBeVisible();
 expect(state.writes.filter((w:any)=>String(w.path).endsWith('/review')).map((w:any)=>w.path)).toEqual(['/api/operations/chart-management/receipt:2/review']);
 // The saved entry can be reopened with the version the save returned.
 await second.getByRole('button',{name:'Mark unreviewed',exact:true}).click();
 await expect(second.getByText('Unreviewed',{exact:true})).toBeVisible({timeout:500});
 await expect.poll(()=>state.writes.filter((w:any)=>String(w.path).endsWith('/review')).length).toBe(2);
 expect(state.writes.filter((w:any)=>String(w.path).endsWith('/review'))[1]).toMatchObject({body:{reviewed:false,version:1}});
});
