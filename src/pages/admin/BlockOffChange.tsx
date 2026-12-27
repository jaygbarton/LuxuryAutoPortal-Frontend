/**
 * Block Off Change: an owner changes a block-off they already submitted, approved or not.
 *
 * Every detail of the Car Block Off form can be changed. An owner's change is saved at once but always waits for the
 * GLA team: the block-off shows as "Update Requested" and stays off the schedule until the team approves the change or
 * declines it, which puts the block-off back exactly as it was. A staff change applies right away.
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { api } from "@/lib/api";
import { refreshOwnerRentalViews } from "@/lib/ownerRentalViews";
import { optionKeywords } from "@/lib/select-search";
import { BlockOffDatePicker } from "./BlockOffDatePicker";
import {
  CarSelect, REASON_LABELS, STATUS_META, canChange, carNameOf, fmtDateTime, ownerNameOf, toInputValue,
  type CarBlockOff, type PendingChange, type RequestedChange, type SubmissionsResponse,
} from "./carBlockOffShared";

type Reason = CarBlockOff["reason"];

/** The form's fields, as typed. Dates are datetime-local values ("YYYY-MM-DDTHH:MM"). */
export interface BlockOffDraft {
  carId: string;
  carName: string;
  plateNumber: string;
  ownerName: string;
  reason: Reason;
  reasonOther: string;
  pickupDate: string;
  blockOffEndDate: string;
  pickupLocation: string;
  dropoffLocation: string;
}

/** The form filled in from a block-off as it stands. */
export function draftOf(record: CarBlockOff): BlockOffDraft {
  return {
    carId: record.car_id ? String(record.car_id) : "",
    carName: record.car_name ?? "",
    plateNumber: record.plate_number ?? "",
    ownerName: record.owner_name ?? "",
    reason: record.reason,
    reasonOther: record.reason === "others" ? record.reason_other ?? "" : "",
    pickupDate: toInputValue(record.pickup_date),
    blockOffEndDate: toInputValue(record.block_off_end_date),
    pickupLocation: record.pickup_location ?? "",
    dropoffLocation: record.dropoff_location ?? "",
  };
}

const reasonText = (reason: string, other: string) =>
  reason === "others" && other.trim() ? `Others: ${other.trim()}` : REASON_LABELS[reason] ?? reason;

/** What the form would change on the block-off, in the order the form shows the fields. Empty when nothing differs. */
export function draftChanges(record: CarBlockOff, draft: BlockOffDraft): RequestedChange[] {
  const was = draftOf(record);
  const text = (value: string) => value.trim() || null;
  const changes: RequestedChange[] = [];
  const add = (field: string, label: string, from: string | null, to: string | null, date = false) => {
    if ((from ?? "") !== (to ?? "")) changes.push({ field, label, from, to, date });
  };
  add("car_name", "Car", text(was.carName), text(draft.carName));
  add("plate_number", "Plate #", text(was.plateNumber), text(draft.plateNumber));
  add("owner_name", "Car Owner Name", text(was.ownerName), text(draft.ownerName));
  add("reason", "Reason", reasonText(was.reason, was.reasonOther), reasonText(draft.reason, draft.reasonOther));
  add("pickup_date", "Pick Up Date", text(was.pickupDate), text(draft.pickupDate), true);
  add("block_off_end_date", "Block Off End", text(was.blockOffEndDate), text(draft.blockOffEndDate), true);
  add("pickup_location", "Pick Up Location", text(was.pickupLocation), text(draft.pickupLocation));
  add("dropoff_location", "Drop Off Location", text(was.dropoffLocation), text(draft.dropoffLocation));
  // A different car with the same name and plate still has to count as a change.
  if (was.carId !== draft.carId && !changes.some((c) => c.field === "car_name")) {
    changes.unshift({ field: "car_name", label: "Car", from: text(was.carName), to: text(draft.carName) });
  }
  return changes;
}

/** Why the form cannot be sent yet, or null when it can. */
export function draftProblem(record: CarBlockOff, draft: BlockOffDraft): string | null {
  if (!draft.carName.trim()) return "Choose a car.";
  if (!draft.ownerName.trim()) return "Car Owner Name is required.";
  if (!draft.pickupDate) return "Choose the Pick Up date.";
  // An older block-off may have been filed without an end date; one that has an end date keeps one.
  if (!draft.blockOffEndDate && record.block_off_end_date) return "Choose the Drop Off date.";
  if (draft.blockOffEndDate && new Date(draft.blockOffEndDate) <= new Date(draft.pickupDate)) {
    return "Block Off End must be after the Pick Up date/time.";
  }
  if (!draft.pickupLocation.trim()) return "Pick Up Location is required.";
  if (draft.reason === "others" && !draft.reasonOther.trim()) return "Describe the reason.";
  return null;
}

// ── What changed ──────────────────────────────────────────────────────────────

const shown = (change: RequestedChange, value: string | null) =>
  value ? (change.date ? fmtDateTime(value) : value) : "—";

/** "Pick Up Date: 07/01/2026, 10:00 AM → 07/03/2026, 10:00 AM", one line per changed detail. */
export function ChangeList({ changes }: { changes: RequestedChange[] }) {
  return (
    <ul className="space-y-1 text-xs" data-testid="block-off-change-list">
      {changes.map((c) => (
        <li key={c.field} className="whitespace-normal">
          <span className="font-medium text-foreground">{c.label}:</span>{" "}
          <span className="text-muted-foreground line-through">{shown(c, c.from)}</span>
          <ArrowRight className="mx-1 inline h-3 w-3 text-muted-foreground" aria-label="changed to" />
          <span className="text-foreground">{shown(c, c.to)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Under an "Update Requested" block-off: what the owner changed, and for the team the two answers. Approving sets the
 * status to Car Blocked Off; declining puts the block-off back as it was before the change.
 */
export function ChangeReview({ record, canDecide }: { record: PendingChange & { id: number; status: string }; canDecide: boolean }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const done = (title: string, description: string) => {
    toast({ title, description });
    refreshOwnerRentalViews(queryClient);
  };
  const failed = (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" });

  const approve = useMutation({
    mutationFn: () => api.patch(`/api/car-block-off/submissions/${record.id}/status`, { status: "car_blocked_off" }, {
      fallbackMessage: "The change could not be approved",
    }),
    onSuccess: () => done("Change approved", "The block-off is approved with the new details."),
    onError: failed,
  });
  const decline = useMutation({
    mutationFn: () => api.post(`/api/car-block-off/submissions/${record.id}/decline-change`, {}, {
      fallbackMessage: "The change could not be declined",
    }),
    onSuccess: () => done("Change declined", "The block-off is back to what it was before the change. The owner has been told."),
    onError: failed,
  });

  const changes = record.requested_changes ?? [];
  if (record.status !== "update_requested" || changes.length === 0) return null;
  const previous = record.change_previous_status ? STATUS_META[record.change_previous_status]?.label : null;
  const busy = approve.isPending || decline.isPending;

  return (
    <div className="mt-1.5 w-[17rem] max-w-[80vw] space-y-1.5 rounded-md border border-blue-200 bg-blue-50/60 p-2" data-testid="block-off-change-review">
      <p className="whitespace-normal text-xs font-medium text-blue-900">
        Change waiting for approval
        {record.change_requested_at ? ` · requested ${fmtDateTime(record.change_requested_at)}` : ""}
      </p>
      <ChangeList changes={changes} />
      {canDecide ? (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          <Button size="sm" className="h-7 px-2 text-xs" disabled={busy} onClick={() => approve.mutate()}>
            <Check className="mr-1 h-3.5 w-3.5" />{approve.isPending ? "Approving..." : "Approve change"}
          </Button>
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={busy} onClick={() => decline.mutate()}
            title={previous ? `Puts the block-off back as it was (${previous})` : "Puts the block-off back as it was"}>
            <X className="mr-1 h-3.5 w-3.5" />{decline.isPending ? "Declining..." : "Decline change"}
          </Button>
        </div>
      ) : (
        <p className="whitespace-normal text-xs text-muted-foreground">
          The GLA team will approve or decline this change. If it is declined, your block-off goes back to what it was{previous ? ` (${previous})` : ""}.
        </p>
      )}
    </div>
  );
}

// ── The form ──────────────────────────────────────────────────────────────────

const pickerLabel = (r: CarBlockOff) =>
  `${r.car_name}${r.plate_number ? ` (${r.plate_number})` : ""} · ${fmtDateTime(r.pickup_date)}${r.block_off_end_date ? ` to ${fmtDateTime(r.block_off_end_date)}` : ""} · ${STATUS_META[r.status]?.label ?? r.status}`;

export function BlockOffChangeForm({ isAdmin, value, onChange }: {
  isAdmin: boolean;
  /** The block-off being changed; the page sets it when the owner taps the pencil on a row. */
  value: CarBlockOff | null;
  onChange: (record: CarBlockOff | null) => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading } = useQuery<SubmissionsResponse>({
    queryKey: ["/api/car-block-off/submissions", "change-picker"],
    queryFn: () => api.get("/api/car-block-off/submissions?limit=200", { fallbackMessage: "Failed to fetch block-offs" }),
    staleTime: 30_000,
  });
  const options = useMemo(() => {
    const rows = (data?.data ?? []).filter(canChange);
    // A row picked from the table below may be older than the picker's own list.
    return value && !rows.some((r) => r.id === value.id) ? [value, ...rows] : rows;
  }, [data, value]);
  // The freshest copy of the chosen block-off, so the "before" side follows an approval made meanwhile.
  const record = value ? options.find((r) => r.id === value.id) ?? value : null;

  const [draft, setDraft] = useState<BlockOffDraft | null>(null);
  const set = (patch: Partial<BlockOffDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  // Refill the form when another block-off is chosen, not on every refetch, which would drop what was typed.
  useEffect(() => {
    setDraft(value ? draftOf(value) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value?.id]);

  const changes = record && draft ? draftChanges(record, draft) : [];
  const problem = record && draft ? draftProblem(record, draft) : null;

  const submit = useMutation({
    mutationFn: async () => {
      if (!record || !draft) throw new Error("Choose a block-off to change.");
      return api.patch(`/api/car-block-off/submissions/${record.id}/details`, {
        carId: draft.carId ? Number(draft.carId) : null,
        carName: draft.carName.trim(),
        plateNumber: draft.plateNumber.trim() || null,
        ownerName: draft.ownerName.trim(),
        reason: draft.reason,
        reasonOther: draft.reason === "others" ? draft.reasonOther.trim() : null,
        pickupDate: draft.pickupDate,
        blockOffEndDate: draft.blockOffEndDate || null,
        pickupLocation: draft.pickupLocation.trim(),
        dropoffLocation: draft.dropoffLocation.trim() || null,
      }, { fallbackMessage: "The change could not be saved" });
    },
    onSuccess: () => {
      toast(isAdmin
        ? { title: "Block-off updated", description: "The new details are saved." }
        : { title: "Change submitted", description: 'Your change was sent to the GLA team for approval. The block-off shows as "Update Requested" until they answer.' });
      refreshOwnerRentalViews(queryClient);
      onChange(null);
    },
    onError: (err: Error) => toast({ title: "Error", description: err.message, variant: "destructive" }),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!record || !draft) {
      toast({ title: "Choose a block-off", description: "Pick the block-off you want to change.", variant: "destructive" });
      return;
    }
    if (problem) { toast({ title: "Missing details", description: problem, variant: "destructive" }); return; }
    if (changes.length === 0) {
      toast({ title: "Nothing changed", description: "Change at least one detail before submitting.", variant: "destructive" });
      return;
    }
    submit.mutate();
  };

  return (
    <Card className="bg-card border-border" data-testid="block-off-change-form">
      <CardHeader>
        <CardTitle className="text-foreground text-lg">Block Off Change</CardTitle>
        <p className="text-sm text-muted-foreground">
          Change a block-off you already submitted, whether it has been approved yet or not. You can change anything
          from the original form.{" "}
          {isAdmin
            ? "As a team member, your changes apply right away."
            : "Every change needs approval from the GLA team: the block-off shows as \"Update Requested\" and is off the schedule until they approve it. If they decline, it goes back to what it was."}
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label className="text-muted-foreground text-sm">Block-off to change *</Label>
            <Select value={record ? String(record.id) : ""}
              onValueChange={(v) => onChange(options.find((r) => String(r.id) === v) ?? null)}>
              <SelectTrigger className="bg-card border-border text-foreground" aria-label="Block-off to change">
                <SelectValue placeholder={isLoading ? "Loading block-offs..." : "Select a block-off..."} />
              </SelectTrigger>
              <SelectContent className="bg-card border-border text-foreground">
                {options.length === 0 && <SelectItem value="_none" disabled>No block-offs that can be changed</SelectItem>}
                {options.map((r) => (
                  <SelectItem searchKeywords={optionKeywords(r)} key={r.id} value={String(r.id)}>{pickerLabel(r)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1 text-xs text-muted-foreground">
              Cancelled block-offs and ones where the car is already back can't be changed. To add a new block-off, use the Car Block Off tab.
            </p>
          </div>

          {record && draft && (
            <>
              {record.status === "update_requested" && (record.requested_changes?.length ?? 0) > 0 && (
                <div className="rounded-md border border-blue-200 bg-blue-50/60 p-3">
                  <p className="mb-1.5 text-xs font-medium text-blue-900">This block-off already has a change waiting for approval. Submitting again adds to it:</p>
                  <ChangeList changes={record.requested_changes ?? []} />
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label className="text-muted-foreground text-sm">Car *</Label>
                  <CarSelect isAdmin={isAdmin} value={draft.carId}
                    onChange={(v, car) => {
                      if (!car) { set({ carId: v }); return; }
                      set({
                        carId: v,
                        carName: carNameOf(car),
                        plateNumber: car.licensePlate ?? car.plateNumber ?? "",
                        ...(ownerNameOf(car) ? { ownerName: ownerNameOf(car) } : {}),
                        // The dates were picked against the other car's calendar.
                        ...(v !== draft.carId ? { pickupDate: "", blockOffEndDate: "" } : {}),
                      });
                    }} />
                </div>
                <div>
                  <Label className="text-muted-foreground text-sm">Car Owner Name *</Label>
                  <Input value={draft.ownerName} onChange={(e) => set({ ownerName: e.target.value })}
                    className="bg-card border-border text-foreground" placeholder="Full name" aria-label="Car Owner Name" />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label className="text-muted-foreground text-sm">Car Name</Label>
                  <Input value={draft.carName} onChange={(e) => set({ carName: e.target.value })}
                    className="bg-card border-border text-foreground" aria-label="Car Name" />
                </div>
                <div>
                  <Label className="text-muted-foreground text-sm">Plate #</Label>
                  <Input value={draft.plateNumber} onChange={(e) => set({ plateNumber: e.target.value })}
                    className="bg-card border-border text-foreground" aria-label="Plate #" />
                </div>
              </div>

              {draft.carId ? (
                <div>
                  <Label className="text-muted-foreground text-sm">Block Off Dates (Pick Up to Drop Off) *</Label>
                  <p className="text-xs text-muted-foreground mb-2">
                    Days the car is booked on Turo can't be blocked off. The dates of this block-off stay free to pick.
                  </p>
                  <BlockOffDatePicker carId={draft.carId} start={draft.pickupDate} end={draft.blockOffEndDate}
                    allowPast={isAdmin} excludeBlockOffId={record.id}
                    onChange={(pickupDate, blockOffEndDate) => set({ pickupDate, blockOffEndDate })} />
                </div>
              ) : (
                // Older records without a linked car keep the typed fields.
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label className="text-muted-foreground text-sm">Pick Up Date & Time *</Label>
                    <Input type="datetime-local" value={draft.pickupDate} onChange={(e) => set({ pickupDate: e.target.value })}
                      className="bg-card border-border text-foreground" aria-label="Pick Up Date & Time" />
                  </div>
                  <div>
                    <Label className="text-muted-foreground text-sm">Block Off End Date & Time</Label>
                    <Input type="datetime-local" value={draft.blockOffEndDate} min={draft.pickupDate || undefined}
                      onChange={(e) => set({ blockOffEndDate: e.target.value })}
                      className="bg-card border-border text-foreground" aria-label="Block Off End Date & Time" />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label className="text-muted-foreground text-sm">Pick Up Location *</Label>
                  <Input value={draft.pickupLocation} onChange={(e) => set({ pickupLocation: e.target.value })}
                    className="bg-card border-border text-foreground" placeholder="Address or description" aria-label="Pick Up Location" />
                </div>
                <div>
                  <Label className="text-muted-foreground text-sm">Drop Off Location</Label>
                  <Input value={draft.dropoffLocation} onChange={(e) => set({ dropoffLocation: e.target.value })}
                    className="bg-card border-border text-foreground" placeholder="Address or description" aria-label="Drop Off Location" />
                </div>
              </div>

              <div>
                <Label className="text-muted-foreground text-sm">Reason *</Label>
                <div className="flex gap-2 mt-1 flex-wrap">
                  {(["personal_use", "maintenance", "others"] as const).map((r) => (
                    <button key={r} type="button" onClick={() => set({ reason: r })} aria-pressed={draft.reason === r}
                      className={`px-4 py-2 rounded-md text-sm font-medium border transition-colors ${
                        draft.reason === r
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-card text-muted-foreground border-border hover:text-foreground hover:bg-muted"
                      }`}>
                      {REASON_LABELS[r]}
                    </button>
                  ))}
                </div>
                {draft.reason === "others" && (
                  <Input value={draft.reasonOther} onChange={(e) => set({ reasonOther: e.target.value })}
                    className="bg-card border-border text-foreground mt-2" placeholder="Please describe..." aria-label="Reason description" />
                )}
              </div>

              <div className="rounded-md border border-border bg-muted/30 p-3" aria-live="polite">
                <p className="mb-1.5 text-sm font-medium text-foreground">{isAdmin ? "What you are changing" : "What you are asking to change"}</p>
                {changes.length > 0
                  ? <ChangeList changes={changes} />
                  : <p className="text-xs text-muted-foreground">Nothing yet. Change any detail above.</p>}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" className="bg-primary text-primary-foreground hover:bg-primary/80"
                  disabled={submit.isPending || changes.length === 0}>
                  {submit.isPending ? "Submitting..." : isAdmin ? "Save Changes" : "Submit Change for Approval"}
                </Button>
                <Button type="button" variant="outline" onClick={() => onChange(null)} disabled={submit.isPending}>Cancel</Button>
                {problem && changes.length > 0 && <p role="alert" className="text-sm text-red-700">{problem}</p>}
              </div>
            </>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
