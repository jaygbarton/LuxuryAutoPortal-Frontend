/**
 * Clearing out old open maintenance reports (administrators only).
 *
 * Lists every report that is New, Maintenance Reported or In Progress and was reported more than a week ago. Nothing is
 * deleted until the admin ticks the box and presses the button, and only the reports on the list are deleted.
 * Deleting is permanent: the report leaves the car's history, and its appointment and calendar event are cancelled.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildApiUrl } from "@/lib/queryClient";
import { invalidateMaintenanceReports } from "@/lib/maintenanceReports";
import { getActiveTimezone } from "@/hooks/use-timezone";
import { useToast } from "@/hooks/use-toast";

interface OldOpenReport {
  id: number; carId: number | null; car: string; plate: string | null; status: string; issue: string;
  reservation: string | null; assignedTo: string | null; createdAt: string; hasAppointment: boolean;
}
interface OldOpenList { days: number; batch: number; count: number; reports: OldOpenReport[] }
const KEY = ["/api/operations/maintenance/old-open"];
const STATUS: Record<string, string> = { new: "New", damage_reported: "Maintenance Reported", in_progress: "In Progress" };
const plural = (n: number) => `${n} report${n === 1 ? "" : "s"}`;

/** "Nov 27, 2026 (30 days ago)". The server stores the time in UTC. */
function reported(createdAt: string): string {
  const date = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(createdAt) ? createdAt : `${createdAt.replace(" ", "T")}Z`);
  if (Number.isNaN(date.getTime())) return createdAt;
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  return `${date.toLocaleDateString("en-US", { timeZone: getActiveTimezone(), month: "short", day: "numeric", year: "numeric" })} (${days} days ago)`;
}
async function call<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(buildApiUrl(path), { method: body === undefined ? "GET" : "POST", credentials: "include",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.success) throw new Error(data?.message || data?.error || "Something went wrong. Please try again.");
  return data as T;
}

export function OldOpenReportsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const client = useQueryClient(), { toast } = useToast();
  const [sure, setSure] = useState(false);
  const list = useQuery({ queryKey: KEY, enabled: open, staleTime: 0, gcTime: 0, retry: false, queryFn: () => call<OldOpenList>("/api/operations/maintenance/old-open") });
  const reports = list.data?.reports ?? [], batch = list.data?.batch ?? 500, now = reports.slice(0, batch);
  const close = (next: boolean) => { if (!next) setSure(false); onOpenChange(next); };
  const remove = useMutation({
    mutationFn: () => call<{ deleted: number; skipped: number; failed: number }>("/api/operations/maintenance/old-open/delete", { ids: now.map(report => report.id) }),
    onSuccess: result => {
      void invalidateMaintenanceReports(client);
      const left = [result.skipped ? `${plural(result.skipped)} had changed since the list was made and ${result.skipped === 1 ? "was" : "were"} left alone.` : "",
        result.failed ? `${plural(result.failed)} could not be deleted; open the list again to retry.` : ""].filter(Boolean).join(" ");
      toast({ title: `${plural(result.deleted)} deleted`, description: left || "The old open reports are gone.", variant: result.failed ? "destructive" : undefined });
      setSure(false);
      // More than one batch, or something was left: show what remains. Otherwise the job is done.
      if (reports.length > now.length || result.failed) void list.refetch(); else onOpenChange(false);
    },
  });
  const appointments = now.filter(report => report.hasAppointment).length;
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent data-old-open-reports className="flex max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-3xl flex-col gap-3 overflow-hidden border-border bg-card p-4 text-foreground sm:p-6">
        <DialogHeader>
          <DialogTitle>Delete old open reports</DialogTitle>
          <DialogDescription>Reports that are New, Maintenance Reported or In Progress and were reported more than {list.data?.days ?? 7} days ago. In Review, In Repair and completed reports are not touched.</DialogDescription>
        </DialogHeader>
        {list.isLoading ? <p role="status" className="flex items-center text-sm text-muted-foreground"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Finding old open reports…</p>
          : list.isError ? <p role="alert" className="rounded-md border border-red-400/60 bg-red-500/5 p-3 text-sm text-red-500">{(list.error as Error).message}</p>
          : !reports.length ? <p role="status" className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">There are no open reports older than {list.data?.days ?? 7} days. Nothing to delete.</p>
          : (
            <>
              <p className="text-sm font-medium" data-old-open-count>{plural(reports.length)} found{reports.length > now.length ? `. The first ${now.length} are deleted now; open this again for the rest.` : "."}</p>
              <div className="min-h-0 flex-1 overflow-y-auto rounded-md border">
                <ul className="divide-y" aria-label="Old open maintenance reports">
                  {now.map(report => (
                    <li key={report.id} data-old-open-report={report.id} className="space-y-0.5 p-3 text-sm">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="min-w-0 font-medium">{report.car}{report.plate ? ` · ${report.plate}` : ""}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">{STATUS[report.status] ?? report.status} · #{report.id}</span>
                      </div>
                      <p className="break-words">{report.issue}</p>
                      <p className="text-xs text-muted-foreground">Reported {reported(report.createdAt)}{report.reservation ? ` · Reservation ${report.reservation}` : ""}{report.assignedTo ? ` · ${report.assignedTo}` : ""}
                        {report.hasAppointment && <span className="font-medium text-amber-600"> · Has a confirmed appointment</span>}</p>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="flex gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                <span>Deleting cannot be undone. Each report is removed from its car's history{appointments ? `, and ${appointments === 1 ? "the 1 confirmed appointment" : `the ${appointments} confirmed appointments`} above ${appointments === 1 ? "is" : "are"} cancelled` : ""}. Calendar events for these reports are removed.</span></p>
              {remove.isError && <p role="alert" className="rounded-md border border-red-400/60 bg-red-500/5 p-3 text-sm text-red-500">{(remove.error as Error).message}</p>}
              <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 shrink-0" checked={sure} onChange={event => setSure(event.target.checked)} />
                I looked at the list and want these {plural(now.length)} deleted for good.</label>
            </>
          )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" className="min-h-11" disabled={remove.isPending} onClick={() => close(false)}>{reports.length ? "Keep them" : "Close"}</Button>
          {reports.length > 0 && <Button variant="destructive" className="min-h-11" disabled={!sure || remove.isPending || list.isFetching} onClick={() => remove.mutate()}>
            {remove.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Delete {plural(now.length)}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
