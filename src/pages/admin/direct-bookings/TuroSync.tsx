import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Bot, CheckCircle2, ExternalLink, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { rentalApi, wallLabel } from "@/lib/directRental";
import { ROOT, turoKey, waited, when, type AgentStatus, type TuroConflict, type TuroJob, type TuroOverview } from "./shared";
import { TuroPricesPanel } from "./TuroPrices";

export const useTuroSync = (enabled = true) => useQuery({ queryKey: turoKey, queryFn: () => rentalApi<TuroOverview>(`${ROOT}/turo-sync`), refetchInterval: 20_000, staleTime: 10_000, enabled });

const JOB_STATUS: Record<TuroJob["status"], { label: string; tone: string }> = {
  pending: { label: "To do", tone: "border-amber-500 text-amber-600" },
  working: { label: "Agent working", tone: "border-sky-500 text-sky-600" },
  failed: { label: "Needs a person", tone: "border-red-400 text-red-500" },
  done: { label: "Done", tone: "border-emerald-500 text-emerald-600" },
  cancelled: { label: "Not needed", tone: "border-zinc-400 text-zinc-500" },
};
const RUN_STATUS: Record<string, { label: string; tone: string }> = {
  running: { label: "Working", tone: "border-sky-500 text-sky-600" }, done: { label: "Done", tone: "border-emerald-500 text-emerald-600" },
  needs_person: { label: "Handed to a person", tone: "border-amber-500 text-amber-600" }, failed: { label: "Failed", tone: "border-red-400 text-red-500" },
  abandoned: { label: "Interrupted", tone: "border-zinc-400 text-zinc-500" },
};

function useTuroAction() {
  const { toast } = useToast();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (args: { path: string; method?: "POST" | "PUT"; body?: unknown; done: string }) => rentalApi<unknown>(`${ROOT}${args.path}`, args.method ?? "POST", args.body ?? {}),
    onSuccess: (_result, args) => { toast({ title: args.done }); void client.invalidateQueries({ queryKey: turoKey }); void client.invalidateQueries({ queryKey: [ROOT, "emails"] }); },
    onError: (error: Error) => { toast({ title: "Not saved", description: error.message, variant: "destructive" }); void client.invalidateQueries({ queryKey: turoKey }); },
  });
}

function ConflictCard({ conflict, turnaroundHours, onOpenBooking }: { conflict: TuroConflict; turnaroundHours: number; onOpenBooking: (id: number) => void }) {
  const act = useTuroAction();
  const [noting, setNoting] = useState(false);
  const [note, setNote] = useState("");
  const double = conflict.kind === "overlap";
  return (
    <li data-turo-conflict={conflict.reservationId} className={`rounded-lg border p-4 ${conflict.handledAt ? "opacity-70" : double ? "border-red-400/70 bg-red-500/5" : "border-amber-500/60 bg-amber-500/5"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <AlertTriangle className={`h-4 w-4 ${double ? "text-red-500" : "text-amber-500"}`} aria-hidden="true" />
        <span className="font-medium">{conflict.car}{conflict.plate ? ` · ${conflict.plate}` : ""}</span>
        <Badge variant="outline" className={double ? "border-red-400 text-red-500" : "border-amber-500 text-amber-600"}>{double ? "Double booking" : "Tight turnaround"}</Badge>
        {conflict.handledAt && <Badge variant="outline" className="border-emerald-500 text-emerald-600">Handled</Badge>}
      </div>
      <p className="mt-2 text-sm">{double ? "Both bookings hold this car at the same time. One of them has to move." : `These bookings are back to back with less than the ${turnaroundHours}-hour turnaround.`}</p>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-muted-foreground">Direct rental {conflict.reference}</dt><dd>{conflict.renter || "Renter"}<span className="block text-xs text-muted-foreground">{wallLabel(conflict.bookingStart)} → {wallLabel(conflict.bookingEnd)}</span></dd></div>
        <div><dt className="text-xs text-muted-foreground">Turo trip {conflict.reservationId}</dt><dd>{conflict.guest || "Guest"}<span className="block text-xs text-muted-foreground">{wallLabel(conflict.tripStart)} → {wallLabel(conflict.tripEnd)}</span></dd></div>
      </dl>
      {conflict.handledAt && <p className="mt-2 text-xs text-muted-foreground">Handled by {conflict.handledBy || "staff"} on {when(conflict.handledAt)}{conflict.note ? `: ${conflict.note}` : "."}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" className="min-h-10" onClick={() => onOpenBooking(conflict.bookingId)}>Open direct rental</Button>
        <Button variant="outline" size="sm" className="min-h-10" asChild><a href={`https://turo.com/reservation/${conflict.reservationId}/details`} target="_blank" rel="noreferrer">Open Turo trip<ExternalLink className="ml-2 h-3.5 w-3.5" /></a></Button>
        {!conflict.handledAt && !noting && <Button size="sm" className="min-h-10" onClick={() => setNoting(true)}>Mark handled</Button>}
      </div>
      {noting && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Input aria-label="What was done" value={note} maxLength={1000} placeholder="What was done, e.g. moved the Turo guest to the Tahoe" onChange={e => setNote(e.target.value)} />
          <Button className="min-h-10" disabled={act.isPending} onClick={() => act.mutate({ path: "/turo-sync/conflicts/handled", body: { bookingId: conflict.bookingId, reservationId: conflict.reservationId, note: note.trim() || undefined }, done: "Marked handled" }, { onSuccess: () => setNoting(false) })}>Save</Button>
          <Button variant="ghost" className="min-h-10" onClick={() => setNoting(false)}>Cancel</Button>
        </div>
      )}
    </li>
  );
}

function JobCard({ job, agentOn, onOpenBooking }: { job: TuroJob; agentOn: boolean; onOpenBooking: (id: number) => void }) {
  const act = useTuroAction();
  const open = ["pending", "working", "failed"].includes(job.status);
  return (
    <li data-turo-job={job.id} className="rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{job.action === "block" ? "Block on Turo" : "Reopen on Turo"}: {[job.car.year, job.car.name].filter(Boolean).join(" ")}{job.car.plate ? ` · ${job.car.plate}` : ""}</span>
        <Badge variant="outline" className={JOB_STATUS[job.status].tone}>{JOB_STATUS[job.status].label}</Badge>
      </div>
      <p className="mt-2 text-sm">{job.instruction}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Booking {job.reference}{job.renter ? ` (${job.renter})` : ""}
        {open ? ` · waiting ${waited(job.minutesWaiting)}` : job.doneAt ? ` · done ${when(job.doneAt)}${job.doneBy ? ` by ${job.doneBy}` : ""}` : ""}
        {job.attempts > 0 ? ` · ${job.attempts} agent ${job.attempts === 1 ? "attempt" : "attempts"}` : ""}
      </p>
      {job.note && <p className={`mt-2 rounded-md border p-2 text-sm ${job.status === "failed" ? "border-red-400/50 bg-red-500/5" : "bg-muted/40"}`}>{job.note}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {open && <Button size="sm" className="min-h-10" disabled={act.isPending} onClick={() => act.mutate({ path: `/turo-sync/jobs/${job.id}/done`, done: job.action === "block" ? "Marked as blocked on Turo" : "Marked as reopened on Turo" })}><CheckCircle2 className="mr-2 h-4 w-4" />I did this on Turo</Button>}
        {job.status === "failed" && agentOn && <Button variant="outline" size="sm" className="min-h-10" disabled={act.isPending} onClick={() => act.mutate({ path: `/turo-sync/jobs/${job.id}/retry`, done: "Given back to the agent" })}><RotateCcw className="mr-2 h-4 w-4" />Let the agent try again</Button>}
        {job.car.turoUrl && <Button variant="outline" size="sm" className="min-h-10" asChild><a href={job.car.turoUrl} target="_blank" rel="noreferrer">Turo listing<ExternalLink className="ml-2 h-3.5 w-3.5" /></a></Button>}
        <Button variant="ghost" size="sm" className="min-h-10" onClick={() => onOpenBooking(job.bookingId)}>Open booking</Button>
      </div>
    </li>
  );
}

function AgentPanel({ agent }: { agent: AgentStatus }) {
  const act = useTuroAction();
  const [notes, setNotes] = useState(agent.notes);
  useEffect(() => setNotes(agent.notes), [agent.notes]);
  const [startUrl, setStartUrl] = useState(agent.startUrl);
  useEffect(() => setStartUrl(agent.startUrl), [agent.startUrl]);
  const online = agent.runners.filter(r => r.online);
  const blocked = !agent.configured ? "The server has no AI key (ANTHROPIC_API_KEY), so the agent cannot run." : null;
  return (
    <Card data-turo-agent><CardContent className="space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-semibold"><Bot className="h-5 w-5" />Turo agent
            <Badge variant="outline" className={agent.enabled ? "border-emerald-500 text-emerald-600" : "border-zinc-400 text-zinc-500"}>{agent.enabled ? "On" : "Off"}</Badge></h3>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">When it is on, the agent does the jobs above by itself: it opens the vehicle's calendar on Turo in a browser on an office computer and closes or reopens the dates. Anything it cannot finish stays in the list for a person. It also reads each car's prices from Turo (see below).</p>
        </div>
        <Button variant={agent.enabled ? "outline" : "default"} className="min-h-10" disabled={act.isPending || (!agent.enabled && !!blocked)}
          onClick={() => act.mutate({ path: "/turo-sync/agent", method: "PUT", body: { enabled: !agent.enabled }, done: agent.enabled ? "Turo agent switched off" : "Turo agent switched on" })}>
          {agent.enabled ? "Switch off" : "Switch on"}</Button>
      </div>
      {blocked && <p role="alert" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">{blocked}</p>}
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-muted-foreground">Office computer</dt>
          <dd>{agent.runners.length === 0 ? "None has connected yet. Set one up with the guide in turo-agent/README.md."
            : agent.runners.map(r => <span key={r.name} className="block"><span className={`mr-2 inline-block h-2 w-2 rounded-full ${r.online ? "bg-emerald-500" : "bg-zinc-400"}`} aria-hidden="true" />{r.name}: {r.online ? "connected" : `last seen ${when(r.lastSeenAt)}`}</span>)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Decides with</dt><dd>Claude ({agent.model}), up to {agent.maxSteps} steps per job{agent.priceModel ? `. Prices are read with ${agent.priceModel}, which costs far less.` : ""}</dd></div>
      </dl>
      {agent.signIn && (
        <div data-agent-sign-in className="rounded-md border p-3">
          <label className="flex min-h-10 cursor-pointer items-start gap-3 text-sm">
            <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={agent.signIn.enabled} disabled={act.isPending}
              onChange={e => act.mutate({ path: "/turo-sync/agent", method: "PUT", body: { signIn: e.target.checked }, done: e.target.checked ? "The agent will sign in to Turo by itself" : "A person will sign in to Turo" })} />
            <span><span className="font-medium">Sign back in to Turo by itself</span>
              <span className="block text-xs text-muted-foreground">Turo signs the office computer out from time to time. With this on, the agent clicks Forgot password, and types in the two codes Turo emails to our Turo address. It always chooses email, never a phone code. No password is stored, and it never sets a new one. At most {agent.signIn.maxPerHour} sign-ins an hour.</span></span>
          </label>
          {agent.signIn.enabled && !agent.signIn.mailbox && <p role="alert" className="mt-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-2 text-xs">The server cannot read the mailbox Turo sends its codes to (Gmail is not connected), so a person still has to sign in.</p>}
        </div>
      )}
      {agent.enabled && online.length === 0 && <p role="alert" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">The agent is on, but no office computer is connected, so nothing is being done on Turo. Do the jobs by hand until one is running.</p>}
      <div>
        <label className="text-sm font-medium" htmlFor="turo-agent-notes">How our Turo calendar works</label>
        <p className="text-xs text-muted-foreground">The agent reads this before every job. Write the steps a new employee would need, for example where the calendar is and which buttons close a date.</p>
        <Textarea id="turo-agent-notes" value={notes} maxLength={4000} onChange={e => setNotes(e.target.value)} className="mt-2 min-h-24" />
        <Button variant="outline" className="mt-2 min-h-10" disabled={act.isPending || notes === agent.notes} onClick={() => act.mutate({ path: "/turo-sync/agent", method: "PUT", body: { notes }, done: "Notes saved" })}>Save notes</Button>
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-medium">First page the agent opens</summary>
        <p className="mt-2 text-xs text-muted-foreground">The agent starts each job on the car's Turo calendar. Change this only if that address stops working. Write {"{listing}"} where the car's Turo listing number goes. Leave it empty to use the usual address.</p>
        <Input aria-label="First page the agent opens" value={startUrl} maxLength={300} placeholder={agent.defaultStartUrl} onChange={e => setStartUrl(e.target.value)} className="mt-2" />
        <Button variant="outline" className="mt-2 min-h-10" disabled={act.isPending || startUrl.trim() === agent.startUrl} onClick={() => act.mutate({ path: "/turo-sync/agent", method: "PUT", body: { startUrl: startUrl.trim() }, done: "Address saved" })}>Save address</Button>
      </details>
      {agent.runs.length > 0 && (
        <div>
          <h4 className="mb-2 text-sm font-semibold">What the agent did</h4>
          <ul className="space-y-2" data-agent-runs>
            {agent.runs.slice(0, 10).map(run => (
              <li key={run.id} className="rounded-md border p-3">
                <details>
                  <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <Badge variant="outline" className={(RUN_STATUS[run.status] ?? RUN_STATUS.failed).tone}>{(RUN_STATUS[run.status] ?? { label: run.status }).label}</Badge>
                    <span>{run.kind === "prices" ? `Price read ${run.jobId}` : `Job ${run.jobId}`} · {run.steps} {run.steps === 1 ? "step" : "steps"} · {when(run.startedAt)} · {run.runner}</span>
                  </summary>
                  {run.summary && <p className="mt-2 text-sm">{run.summary}</p>}
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-muted-foreground">{run.log.map((line, i) => <li key={i} className="break-words">{line.text}</li>)}</ol>
                </details>
              </li>
            ))}
          </ul>
        </div>
      )}
    </CardContent></Card>
  );
}

/** Keeping Turo and direct bookings from double-booking a car: collisions, the Turo calendar to-do list, and the agent. */
export function TuroSyncView({ onOpenBooking }: { onOpenBooking: (id: number) => void }) {
  const sync = useTuroSync();
  if (sync.isLoading) return <p className="flex items-center text-sm text-muted-foreground" role="status"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading Turo sync…</p>;
  if (sync.isError || !sync.data) return <p role="alert" className="text-sm text-destructive">{(sync.error as Error)?.message || "Turo sync could not be loaded."} <button type="button" className="underline" onClick={() => void sync.refetch()}>Retry</button></p>;
  const { jobs, conflicts, agent, prices, overdueMinutes, turnaroundHours } = sync.data;
  const unmatched = sync.data.unmatched ?? [];
  const open = jobs.filter(j => ["pending", "working", "failed"].includes(j.status)), past = jobs.filter(j => !["pending", "working", "failed"].includes(j.status)).slice(0, 15);
  return (
    <div className="space-y-8" data-turo-sync>
      <p className="max-w-3xl text-sm text-muted-foreground">A car can be booked on Turo and on our website. Turo trips take a car's dates off our booking page within a minute, by themselves. The other way needs a change on Turo: every direct booking adds a job here to close its dates on the car's Turo calendar. Staff are emailed if a job waits more than {overdueMinutes} minutes, and at once if the two ever overlap.</p>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Double bookings{conflicts.length > 0 ? ` (${conflicts.filter(c => !c.handledAt).length} to deal with)` : ""}</h2>
        {conflicts.length === 0 ? <Card><CardContent className="p-5 text-sm text-muted-foreground">None. No Turo trip overlaps a direct rental on any car.</CardContent></Card>
          : <ul className="space-y-3">{conflicts.map(c => <ConflictCard key={`${c.bookingId}-${c.reservationId}`} conflict={c} turnaroundHours={turnaroundHours} onOpenBooking={onOpenBooking} />)}</ul>}
      </section>

      <section data-turo-unmatched>
        <h2 className="mb-1 text-lg font-semibold">Turo trips not matched to a car{unmatched.length > 0 ? ` (${unmatched.length})` : ""}</h2>
        <p className="mb-3 max-w-3xl text-sm text-muted-foreground">A Turo trip is matched to a car by its VIN, its plate or its Turo listing link. A trip that matches no car does not close any car's dates on our booking page, so the same car could be booked twice. Put the missing VIN, plate or Turo listing link on the car's record; the trip then leaves this list by itself. Staff are emailed when a new one appears.</p>
        {unmatched.length === 0 ? <Card><CardContent className="p-5 text-sm text-muted-foreground">None. Every current Turo trip is matched to a car.</CardContent></Card> : (
          <ul className="space-y-3">{unmatched.map(trip => (
            <li key={trip.key} data-unmatched-trip={trip.reservationId} className="rounded-lg border border-amber-500/60 bg-amber-500/5 p-4 text-sm">
              <p className="font-medium">{trip.carName || "Car not named by Turo"}<span className="font-normal text-muted-foreground"> · {wallLabel(trip.start)} → {wallLabel(trip.end)}</span></p>
              <p className="text-muted-foreground">{[trip.guest ? `Guest: ${trip.guest}` : "", trip.reservationId ? `Turo trip ${trip.reservationId}` : "", trip.vin ? `VIN ${trip.vin}` : "", trip.plate ? `Plate ${trip.plate}` : ""].filter(Boolean).join(" · ")}</p>
              <p className="mt-1">{trip.reason}</p>
              <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                <a className="underline" href="/cars">Open the cars list to fix the car's record</a>
                {trip.carLink && <a className="underline" href={trip.carLink} target="_blank" rel="noreferrer">Turo listing</a>}
              </p>
            </li>
          ))}</ul>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Turo calendar: to do{open.length > 0 ? ` (${open.length})` : ""}</h2>
        {open.length === 0 ? <Card><CardContent className="p-5 text-sm text-muted-foreground">Nothing to do. Every direct booking's dates are closed on Turo.</CardContent></Card>
          : <ul className="space-y-3">{open.map(job => <JobCard key={job.id} job={job} agentOn={agent.enabled} onOpenBooking={onOpenBooking} />)}</ul>}
      </section>

      <AgentPanel agent={agent} />

      {prices && <TuroPricesPanel prices={prices} agent={agent} />}

      {past.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Recently done</h2>
          <ul className="space-y-3">{past.map(job => <JobCard key={job.id} job={job} agentOn={agent.enabled} onOpenBooking={onOpenBooking} />)}</ul>
        </section>
      )}
    </div>
  );
}
