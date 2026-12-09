/** Shared by the One-Way Rentals screens under Operations. */
import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { owr, owrKeys, type AdminOverview } from "@/lib/oneWayRentals/api";

export const SELECT = "h-10 rounded-md border border-input bg-background px-3 text-sm";
export const LINK = "font-medium text-primary underline underline-offset-4";

/** Everything staff see, in one call: figures, suppliers, drivers, listings, requests and the two inboxes. */
export function useOverview() {
  return useQuery({ queryKey: owrKeys.admin, staleTime: 20_000, queryFn: () => owr<AdminOverview>("/admin/overview") });
}

/** One change sent to the server, and what to say when it worked. */
export type Action = { path: string; method?: "POST" | "DELETE"; body?: unknown; done?: string };
export function useAct() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method = "POST", body }: Action) => owr(path, method, body),
    onSuccess: (_result, action) => { if (action.done) toast({ title: action.done }); },
    onError: (error: Error) => toast({ title: error.message, variant: "destructive" }),
    // Approving a request books and locks its listing; approving a supplier changes who may list. Refresh everything that shows those.
    onSettled: () => { for (const queryKey of [owrKeys.admin, owrKeys.trips, owrKeys.ownerTrips, owrKeys.ownerRequests, owrKeys.me]) void queryClient.invalidateQueries({ queryKey }); },
  });
}

const GREEN = "border-emerald-500 text-emerald-600 dark:text-emerald-400", AMBER = "border-amber-500 text-amber-600 dark:text-amber-400",
  RED = "border-red-400 text-red-500", BLUE = "border-sky-500 text-sky-600 dark:text-sky-400", GREY = "text-muted-foreground";
const STATUS: Record<string, [string, string]> = {
  pending: ["Pending", AMBER], approved: ["Approved", GREEN], declined: ["Declined", RED], cancelled: ["Cancelled", GREY], in_progress: ["On the road", BLUE], completed: ["Completed", GREEN],
  suspended: ["Suspended", RED], open: ["Open", GREEN], booked: ["Booked", BLUE], closed: ["Closed", GREY],
  paid: ["Paid", GREEN], unpaid: ["Not paid", AMBER], awaiting_payment: ["Awaiting payment", AMBER],
  needs_approval: ["Needs approval", AMBER], not_reviewed: ["Not reviewed yet", AMBER],
};
/** A status as a coloured badge. `as` picks the wording when "pending" alone would not say what is waiting. */
export function Tone({ status, as }: { status: string; as?: string }) {
  const [label, tone] = STATUS[as ?? status] ?? [status, ""];
  return <Badge variant="outline" className={`w-fit ${tone}`} data-status={status}>{label}</Badge>;
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">{children}</p>;
}
/** A label and its value in a details grid. */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words text-sm">{children || "—"}</dd></div>;
}
