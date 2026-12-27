import { SearchableNativeSelect } from '@/components/ui/searchable-native-select';
import { useState } from 'react';
import { useMutation,useQuery,useQueryClient } from '@tanstack/react-query';
import { buildApiUrl } from '@/lib/queryClient';
import { useChartManagementAccess } from '@/hooks/use-chart-management-access';
import { useTimezone } from '@/hooks/use-timezone';
import { mtTodayKey } from '@/lib/mt-datetime';
import { useOperationLocationFilter } from './OperationLocationFilter';
import { Button } from '@/components/ui/button';
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogClose } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { ChartEntryReceipts } from './ChartEntryReceipts';
import { DayScheduleDriverRankings } from './DayScheduleDriverRankings';
import { FriendFamilyRides,type FriendFamilyData } from './FriendFamilyRides';
type Decision='auto'|'include'|'force'|'exclude';
type Entry={key:string;sourceId:number|null;adjustmentId:number|null;version:number;kind:'parking'|'gas';date:string;employeeId:number|null;carId:number;amount:number|string;sourceAmount:number|string;name:string;sourceEmployeeName:string;carName:string;returnReference:string;decision:Decision;reason:string;exclusion:string|null;anomaly:boolean;reservation:string|null;tripKey?:string|null;linkNote?:string;reviewed:boolean;reviewVersion:number;reviewRequested:boolean;reviewRequestReason:string|null;driverMode?:DriverMode;driverOverrideEmployeeId?:number|null;autoDriverEmployeeId?:number|null;driverName?:string|null;autoDriverName?:string|null};
type DriverMode='auto'|'none'|'employee';
type Form={key?:string;kind:'parking'|'gas';date:string;employeeId:number|null;carId:number;amount:string;returnReference:string;decision:Decision;reason:string;version:number;requestId?:string;driverMode:DriverMode;driverEmployeeId:number|null};
type Data={entries:Entry[];drivers:{employeeId:number;name:string}[];employees?:{employeeId:number;name:string}[];cars:{carId:number;name:string}[];friendFamily?:FriendFamilyData};
const dollars=(v:unknown)=>Number(v).toLocaleString('en-US',{style:'currency',currency:'USD'});
export function DriverChartManagementTab(){
  const access=useChartManagementAccess();
  if(access.isPending)return <p role="status">Checking manager access…</p>;
  if(!access.data?.canManage)return <p role="alert">Manager role required to view chart management.</p>;
  return <Management />;
}
function Management(){
  const tz=useTimezone(),location=useOperationLocationFilter(),qc=useQueryClient(),{toast}=useToast();
  const [month,setMonth]=useState(mtTodayKey(tz).slice(0,7)),[form,setForm]=useState<Form|null>(null),[history,setHistory]=useState<string|null>(null),[error,setError]=useState('');
  const [receiptKey,setReceiptKey]=useState<string|null>(null);
  /** Entries whose review status is being saved; only their own button waits. */
  const [reviewing,setReviewing]=useState<Set<string>>(new Set());
  const setEntry=(key:unknown[],entryKey:string,patch:Partial<Entry>)=>qc.setQueryData<Data>(key,data=>data&&{...data,entries:data.entries.map(e=>e.key===entryKey?{...e,...patch}:e)});
  const [reviewFilter,setReviewFilter]=useState<'all'|'reviewed'|'unreviewed'>('all');
  const [sort,setSort]=useState<'priority'|'newest'|'oldest'|'amount'>('priority');
  const [year,m]=month.split('-').map(Number),from=`${month}-01`,to=new Date(Date.UTC(year,m,0)).toISOString().slice(0,10);
  const query=useQuery<Data>({queryKey:['/api/operations/chart-management',month,location],retry:false,refetchInterval:60000,queryFn:async()=>{const r=await fetch(buildApiUrl(`/api/operations/chart-management?${new URLSearchParams({from,to,location})}`),{credentials:'include'});const body=await r.json();if(!r.ok||!Array.isArray(body.entries))throw new Error(body.error||'Review data could not be loaded.');return body;}});
  const historyQuery=useQuery<{history:any[];reviews?:{version:number;reviewed:boolean|number;actor_id:number;created_at:string;reason:string}[]}>({queryKey:['/api/operations/chart-management/history',history],enabled:!!history,retry:false,queryFn:async()=>{const r=await fetch(buildApiUrl(`/api/operations/chart-management/${encodeURIComponent(history!)}/history`),{credentials:'include'});if(!r.ok)throw new Error('History could not be loaded.');return r.json();}});
  const review=useMutation({mutationFn:async(entry:Entry)=>{
    const response=await fetch(buildApiUrl(`/api/operations/chart-management/${encodeURIComponent(entry.key)}/review`),{method:'PATCH',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({reviewed:!entry.reviewed,version:entry.reviewVersion??0})});
    const body=await response.json();if(!response.ok)throw new Error(body.error||'Review status could not be saved.');return body;
  },
  // The status shows the moment the button is pressed and is saved behind it: nothing else on the screen
  // depends on it, so there is no reason to reload the month (seconds) before showing the change or
  // before the next entry can be reviewed. A save that fails puts the entry back and says so.
  onMutate:async(entry:Entry)=>{
    const key=['/api/operations/chart-management',month,location];
    setReviewing(keys=>new Set(keys).add(entry.key));
    await qc.cancelQueries({queryKey:key});
    setEntry(key,entry.key,{reviewed:!entry.reviewed});
    return {key};
  },
  onSuccess:(body:{reviewed?:boolean;reviewVersion?:number},entry,context)=>{
    setEntry(context.key,entry.key,{reviewed:body.reviewed??!entry.reviewed,reviewVersion:body.reviewVersion??(entry.reviewVersion??0)+1});
    void qc.invalidateQueries({queryKey:['/api/operations/chart-management/history']});
  },
  onError:(error:Error,entry,context)=>{
    if(context)setEntry(context.key,entry.key,{reviewed:entry.reviewed,reviewVersion:entry.reviewVersion});
    toast({title:'Review status was not saved',description:error.message,variant:'destructive'});
    void qc.invalidateQueries({queryKey:['/api/operations/chart-management']});
  },
  onSettled:(_body,_error,entry)=>setReviewing(keys=>{const next=new Set(keys);next.delete(entry.key);return next;})});
  const save=useMutation({mutationFn:async()=>{
    if(!form)throw new Error('Choose an entry.');
    if(!form.amount.trim())throw new Error('Enter an amount.');
    const {key,amount,...fields}=form;
    if(fields.kind!=='parking'){fields.driverMode='auto';fields.driverEmployeeId=null;}
    const r=await fetch(buildApiUrl(`/api/operations/chart-management${key?`/${encodeURIComponent(key)}`:''}`),{method:key?'PUT':'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({...fields,amount:Number(amount)})});
    const body=await r.json();if(!r.ok)throw new Error(body.error||'Could not save chart entry.');return body;
  },onSuccess:async()=>{setForm(null);setError('');await qc.invalidateQueries({queryKey:['/api/operations/chart-management']});await qc.invalidateQueries({queryKey:['/api/operations/day-schedule/driver-rankings']});toast({title:'Chart entry saved'});},onError:(e:Error)=>setError(e.message)});
  const edit=(entry:Entry)=>{setError('');setForm({key:entry.key,kind:entry.kind,date:entry.date,employeeId:entry.employeeId,carId:entry.carId,amount:String(entry.amount),returnReference:entry.returnReference,decision:entry.decision,reason:entry.reason,version:entry.version,driverMode:entry.driverMode??'auto',driverEmployeeId:entry.driverOverrideEmployeeId??null});};
  const allEntries=query.data?.entries??[];
  const reviewedCount=allEntries.filter(entry=>entry.reviewed).length;
  const shownEntries=allEntries.filter(entry=>reviewFilter==='all'||(reviewFilter==='reviewed'?entry.reviewed:!entry.reviewed)).sort((a,b)=>{
    if(sort==='amount')return Number(b.amount)-Number(a.amount)||b.date.localeCompare(a.date);
    if(sort==='oldest')return a.date.localeCompare(b.date)||a.key.localeCompare(b.key);
    if(sort==='newest')return b.date.localeCompare(a.date)||a.key.localeCompare(b.key);
    return Number(b.reviewRequested&&!b.reviewed)-Number(a.reviewRequested&&!a.reviewed)||Number(a.reviewed)-Number(b.reviewed)||Number(b.anomaly)-Number(a.anomaly)||b.date.localeCompare(a.date)||a.key.localeCompare(b.key);
  });
  // Include needs someone to credit: the form filler or, for parking, a driver.
  const creditsSomeone=(f:Form)=>!!f.employeeId||f.kind==='parking'&&(f.driverMode==='employee'||f.driverMode==='auto'&&!!query.data?.entries.find(e=>e.key===f.key)?.autoDriverEmployeeId);
  const control='h-11 w-full min-w-0 rounded-md border bg-background px-3 text-base sm:text-sm';
  return <section className="space-y-4" aria-label="Driver chart management">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Driver chart management</h2><p className="text-sm text-muted-foreground">Chart adjustments only. Original receipts, expenses and accounting stay unchanged.</p></div>
      <Button className="h-11" disabled={!query.data} onClick={()=>{setError('');setForm({kind:'parking',date:from,employeeId:null,carId:Number(query.data?.cars[0]?.carId)||0,amount:'',returnReference:'',decision:'exclude',reason:'',version:0,requestId:crypto.randomUUID(),driverMode:'auto',driverEmployeeId:null});}}>Add chart entry</Button></header>
    <label className="block max-w-xs text-sm">Receipt month<input type="month" value={month} onChange={e=>{if(/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value))setMonth(e.target.value);}} className={control}/></label>
    <DayScheduleDriverRankings selectedMonth={month} wide/>
    <FriendFamilyRides data={query.data?.friendFamily} monthLabel={new Date(Date.UTC(year,m-1,15)).toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'})}/>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <nav aria-label="Entry review filters" className="flex flex-wrap gap-2">{([['all','All entries',allEntries.length],['reviewed','Reviewed',reviewedCount],['unreviewed','Unreviewed',allEntries.length-reviewedCount]] as const).map(([value,label,count])=><Button key={value} type="button" className="h-11" variant={reviewFilter===value?'default':'outline'} aria-pressed={reviewFilter===value} onClick={()=>setReviewFilter(value)}>{label} ({count})</Button>)}</nav>
      <label className="text-sm">Sort entries<SearchableNativeSelect aria-label="Sort chart entries" className={control} value={sort} onChange={e=>setSort(e.target.value as typeof sort)}><option value="priority">Review requests first</option><option value="newest">Newest receipt first</option><option value="oldest">Oldest receipt first</option><option value="amount">Highest amount first</option></SearchableNativeSelect></label>
    </div>
    <p className="text-xs text-muted-foreground">Charts always show the full selected month. Entry filters only change the review list. Marking reviewed does not change chart inclusion or approve reimbursement.</p>
    {review.isError&&<p role="alert" className="text-sm text-red-700">{review.error.message}</p>}
    <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-950">Parking tickets of $40 or more are excluded automatically from both cost and trip count. Normal inclusion requires a verified airport-return trip. Force include lets a manager override the trip-link and price checks after review, with a reason.</p>
    {query.isPending?<p role="status">Loading chart entries…</p>:query.isError?<div role="alert">{query.error.message} <Button variant="outline" onClick={()=>query.refetch()}>Retry chart entries</Button></div>:<div className="space-y-3">{shownEntries.length===0?<p className="text-sm text-muted-foreground">{allEntries.length?'No entries match this review filter.':'No chart receipts or adjustments in this month.'}</p>:shownEntries.map(entry=><article key={entry.key} aria-label={`Chart entry ${entry.key}`} className={`rounded-xl border p-4 ${entry.reviewRequested&&!entry.reviewed?'border-amber-400 bg-amber-50':entry.anomaly?'border-red-400 bg-red-50':'bg-card'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="font-semibold">{entry.kind==='parking'?'Airport parking':'Gas – Charged to Guest'} · {dollars(entry.amount)}</p><p className="break-words text-sm">{entry.date} · {entry.carName}</p><p className="text-sm">Form filler: {entry.name}{entry.reservation?` · Reservation ${entry.reservation}`:''}</p>{entry.kind==='parking'&&<p className="text-sm" data-chart-driver>Driver: {entry.driverMode==='none'?'Excluded by manager':entry.driverName||'No driver on the task'}{entry.driverMode==='employee'?` (changed from ${entry.autoDriverName||'no driver'})`:''}</p>}</div><div className="flex flex-wrap gap-2"><Button variant="outline" className="h-11" onClick={()=>edit(entry)}>Edit</Button><Button variant="outline" className="h-11" onClick={()=>setReceiptKey(entry.key)}>View receipts</Button><Button variant="ghost" className="h-11" onClick={()=>setHistory(entry.key)}>History</Button></div></div>
      {entry.anomaly&&<p className="mt-2 font-semibold text-red-700">$40+ parking anomaly · original ticket {dollars(entry.sourceAmount)}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2"><span className={`rounded-full px-2 py-1 text-xs font-medium ${entry.reviewed?'bg-green-100 text-green-900':'bg-muted text-muted-foreground'}`}>{entry.reviewed?'Reviewed':'Unreviewed'}</span><Button type="button" variant="outline" className="h-11" disabled={reviewing.has(entry.key)} onClick={()=>review.mutate(entry)}>{entry.reviewed?'Mark unreviewed':'Mark reviewed'}</Button></div>
      {entry.reviewRequested&&<div className={`mt-2 rounded-lg border p-3 text-sm ${entry.reviewed?'border-border':'border-amber-300 text-amber-950'}`}><p className="font-semibold">{entry.reviewed?'Manager review request · reviewed':'Manager review requested'}</p><p className="whitespace-pre-wrap break-words">{entry.reviewRequestReason}</p></div>}
      <p className={`mt-1 text-sm ${entry.exclusion?'text-red-800':'text-green-800'}`}>{entry.exclusion?`Excluded: ${entry.exclusion}`:entry.decision==='force'?'Force included by manager':'Included in chart'}</p>
      {entry.decision==='force'&&entry.kind==='parking'&&!entry.tripKey&&<p className="text-sm text-amber-800">Airport-return link is unverified. This forced entry counts as one trip for the selected chart employee.</p>}
      {entry.kind==='parking'&&entry.linkNote&&<p className="mt-1 text-xs text-muted-foreground">{entry.linkNote}</p>}
      <p className="text-xs text-muted-foreground">{entry.sourceId?`Form employee: ${entry.sourceEmployeeName||'No employee'} · Original amount: ${dollars(entry.sourceAmount)} · Receipt form #${entry.sourceId}`:'Manual chart entry'}{entry.reason?` · ${entry.reason}`:''}</p>
    </article>)}</div>}
    <Dialog open={!!form} onOpenChange={open=>{if(!open&&!save.isPending)setForm(null);}}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>{form?.key?'Edit chart entry':'Add chart entry'}</DialogTitle><DialogDescription>Choose who this receipt credits: the form filler and, for airport parking, the driver. Exclude removes it from the charts entirely. Changes affect these charts only.</DialogDescription></DialogHeader>
      {form&&<form className="grid min-w-0 gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();save.mutate();}}>
        <label className="text-sm">Chart<SearchableNativeSelect aria-label="Chart" value={form.kind} disabled={!!form.key?.startsWith('receipt:')} onChange={e=>setForm({...form,kind:e.target.value as Form['kind']})} className={control}><option value="parking">Airport parking</option><option value="gas">Gas – Charged to Guest</option></SearchableNativeSelect></label>
        <label className="text-sm">Receipt date<input type="date" aria-label="Chart receipt date" value={form.date} required onChange={e=>setForm({...form,date:e.target.value})} className={control}/></label>
        <label className="text-sm">Form filler (charts only)<SearchableNativeSelect aria-label="Chart employee" value={form.employeeId??''} onChange={e=>setForm({...form,employeeId:e.target.value?Number(e.target.value):null})} className={control}><option value="">No one — not credited</option>{query.data?.drivers.map(d=><option key={d.employeeId} value={d.employeeId}>{d.name}</option>)}{form.employeeId&&!query.data?.drivers.some(d=>d.employeeId===form.employeeId)&&<option value={form.employeeId}>Current employee — not an active Car Driver</option>}</SearchableNativeSelect></label>
        <label className="text-sm">Vehicle<SearchableNativeSelect aria-label="Chart vehicle" required value={form.carId||''} onChange={e=>setForm({...form,carId:Number(e.target.value)})} className={control}><option value="">Choose a vehicle</option>{query.data?.cars.map(c=><option key={c.carId} value={c.carId}>{c.name}</option>)}</SearchableNativeSelect></label>{form.kind==='parking'&&<label className="text-sm">Driver (charts only)<SearchableNativeSelect aria-label="Chart driver" value={form.driverMode==='employee'?String(form.driverEmployeeId??''):form.driverMode} onChange={e=>{const v=e.target.value;setForm({...form,driverMode:v==='auto'||v==='none'?v:'employee',driverEmployeeId:v==='auto'||v==='none'?null:Number(v)});}} className={control}><option value="auto">Task driver{form.key?`: ${query.data?.entries.find(e=>e.key===form.key)?.autoDriverName||'none on the task'}`:' (automatic)'}</option><option value="none">No driver — excluded</option>{(query.data?.employees??query.data?.drivers)?.map(d=><option key={d.employeeId} value={d.employeeId}>{d.name}</option>)}</SearchableNativeSelect><span className="text-xs text-muted-foreground">Airport parking also credits the driver of the airport task. The task itself is not changed.</span></label>}
        <label className="text-sm">Amount ($)<input type="number" aria-label="Chart amount" required min="0" max="1000000" step="0.01" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} className={control}/></label>
        <label className="text-sm">Chart inclusion<SearchableNativeSelect aria-label="Chart inclusion" value={form.decision} onChange={e=>setForm({...form,decision:e.target.value as Form['decision']})} className={control}><option value="auto">Automatic rules</option><option value="include" disabled={!creditsSomeone(form)}>Include after review</option><option value="force" disabled={!creditsSomeone(form)}>Force include</option><option value="exclude">Exclude</option></SearchableNativeSelect></label>
        {form.decision==='force'&&<p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 sm:col-span-2">Force include assigns this entry to the selected employee's charts only and bypasses the $40 and airport-trip-link checks. An unverified parking entry counts once as a trip. Enter why you are overriding it. The original form and its employee remain unchanged.</p>}
        {form.kind==='parking'&&<label className="text-sm sm:col-span-2">Airport-return trip reference<input aria-label="Airport-return trip reference" value={form.returnReference} onChange={e=>setForm({...form,returnReference:e.target.value})} placeholder="Turo reservation #, turo:ID or owner_rental:ID" className={control}/><span className="text-xs text-muted-foreground">Not verified means the software could not confirm the receipt's airport-return trip link. Force include overrides that check after manager review.</span></label>}
        {form.key&&<div className="sm:col-span-2"><p className="text-sm">{form.key.startsWith('receipt:')?`Original form filled by: ${query.data?.entries.find(e=>e.key===form.key)?.sourceEmployeeName||'No employee'} (unchanged)`:'Manual chart entry — no original expense form.'}</p><Button type="button" variant="outline" className="mt-2 h-11" onClick={()=>setReceiptKey(form.key!)}>View receipts</Button></div>}
        <label className="text-sm sm:col-span-2">Reason for change<textarea aria-label="Reason for chart change" required maxLength={1000} value={form.reason} onChange={e=>setForm({...form,reason:e.target.value})} className="min-h-20 w-full rounded-md border bg-background p-3 text-base sm:text-sm"/></label>
        {error&&<p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
        <div className="flex gap-2 sm:col-span-2"><Button type="submit" className="h-11" disabled={save.isPending}>{save.isPending?'Saving…':'Save chart entry'}</Button><Button type="button" variant="outline" className="h-11" disabled={save.isPending} onClick={()=>setForm(null)}>Cancel</Button></div>
      </form>}
    </DialogContent></Dialog>
    <Dialog open={!!history} onOpenChange={open=>{if(!open)setHistory(null);}}><DialogContent><DialogHeader><DialogTitle>Chart edit history</DialogTitle><DialogDescription>Saved chart revisions and who made them.</DialogDescription></DialogHeader>
      {historyQuery.isPending?<p>Loading history…</p>:historyQuery.isError?<p role="alert">History could not be loaded.</p>:<>{historyQuery.data?.history.length?<ol className="space-y-3">{historyQuery.data.history.map(row=><li key={row.version} className="rounded border p-3 text-xs"><p>Version {row.version} · User #{row.actor_id} · {String(row.created_at)}</p><pre className="mt-1 whitespace-pre-wrap break-words">{typeof row.after_json==='string'?row.after_json:JSON.stringify(row.after_json,null,2)}</pre></li>)}</ol>:<p>No chart edits yet.</p>}{!!historyQuery.data?.reviews?.length&&<section className="space-y-2"><h3 className="font-semibold">Review status history</h3>{historyQuery.data.reviews.map(row=><p key={row.version} className="rounded border p-3 text-xs">{row.reviewed?'Reviewed':'Reopened'} · User #{row.actor_id} · {String(row.created_at)} · {row.reason}</p>)}</section>}</>}
      <DialogClose asChild><Button variant="outline">Close history</Button></DialogClose>
    </DialogContent></Dialog>
    {receiptKey&&<ChartEntryReceipts entryKey={receiptKey} onClose={()=>setReceiptKey(null)}/>}
  </section>;
}
