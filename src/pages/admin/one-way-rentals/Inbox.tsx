import { useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { InboxAlert, InboxMessage } from "@/lib/oneWayRentals/api";
import { Failed, Loading, PageHead } from "../direct-bookings/model";
import { when } from "../direct-bookings/shared";
import { Empty, LINK, useAct, useOverview } from "./model";

const TEXT = {
  messages: { title: "Messages", intro: "Questions sent from the One-Way Rentals contact page. Reply by email, then mark the message handled.", none: "No messages yet." },
  alerts: { title: "Deal alerts", intro: "People who asked to hear about a route. Alerts are not emailed automatically: write to them when a matching trip is posted, then mark the alert handled.", none: "Nobody has asked for a deal alert yet." },
} as const;

/** Inbox > Messages and Inbox > Deal alerts: what visitors sent us, newest first. */
export function InboxView({ kind }: { kind: "messages" | "alerts" }) {
  const overview = useOverview();
  const act = useAct();
  const [deleting, setDeleting] = useState<number | null>(null);
  const rows: (InboxMessage | InboxAlert)[] = overview.data?.[kind] ?? [];
  const text = TEXT[kind];
  return (
    <div className="space-y-4" data-owr-inbox={kind}>
      <PageHead title={text.title}>{text.intro}</PageHead>
      {overview.isLoading ? <Loading what={text.title.toLowerCase()} /> : overview.isError ? <Failed error={overview.error} retry={() => void overview.refetch()} />
        : rows.length === 0 ? <Empty>{text.none}</Empty> : (
          <ul className="space-y-2">
            {rows.map(row => (
              <li key={row.id} className="rounded-lg border bg-card p-4" data-owr-inbox-row={row.id} data-handled={!!row.handledAt}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-all font-medium">{"name" in row ? `${row.name} · ` : ""}<a className={LINK} href={`mailto:${row.email}`}>{row.email}</a></p>
                    <p className="text-xs text-muted-foreground">{when(row.createdAt)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className={row.handledAt ? "text-muted-foreground" : "border-amber-500 text-amber-600 dark:text-amber-400"}>{row.handledAt ? "Handled" : "New"}</Badge>
                    <Button size="sm" variant="outline" className="min-h-10" disabled={act.isPending} data-owr-inbox-handle={row.id}
                      onClick={() => act.mutate({ path: `/admin/inbox/${kind}/${row.id}`, body: { handled: !row.handledAt }, done: row.handledAt ? "Marked unhandled" : "Marked handled" })}>{row.handledAt ? "Mark unhandled" : "Mark handled"}</Button>
                    <Button size="sm" variant="outline" className="min-h-10 text-destructive" disabled={act.isPending} onClick={() => setDeleting(row.id)} data-owr-inbox-delete={row.id}>Delete</Button>
                  </div>
                </div>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm">{"message" in row ? row.message : `${row.fromCity || "Any city"} → ${row.toCity || "Any city"}`}</p>
              </li>
            ))}
          </ul>
        )}
      <AlertDialog open={deleting !== null} onOpenChange={open => { if (!open) setDeleting(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Delete this record?</AlertDialogTitle><AlertDialogDescription>This permanently removes the saved message or alert.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep record</AlertDialogCancel>
            <AlertDialogAction data-owr-inbox-delete-confirm onClick={() => { if (deleting !== null) act.mutate({ path: `/admin/inbox/${kind}/${deleting}`, method: "DELETE", done: "Deleted" }); setDeleting(null); }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
