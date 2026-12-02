import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { StatusBadge } from "./StatusBadge";

export const MAINTENANCE_STATUSES: { value: string; label: string }[] = [
  { value: "new", label: "New" },
  { value: "damage_reported", label: "Maintenance Reported" },
  { value: "in_review", label: "In Review" },
  { value: "in_progress", label: "In Progress" },
  { value: "in_repair", label: "In Repair" },
  { value: "completed", label: "Completed" },
  { value: "completed_no_receipt", label: "Completed-No Receipt Yet" },
  { value: "charged_customer", label: "Charged Customer" },
];

export const maintenanceStatusLabel = (status: string | null | undefined) =>
  MAINTENANCE_STATUSES.find((s) => s.value === status)?.label ?? String(status ?? "").replace(/_/g, " ");

/** The issue a report is about, without the "Car issue:" prefix reports are saved with. */
export const maintenanceIssueName = (description: string | null | undefined) =>
  String(description ?? "").replace(/^\s*car issues?:\s*/i, "").trim() || "this report";

/** One report's status. `label` names what is being changed, for screen readers and for the visible caption. */
export function MaintenanceStatusSelect({ status, label, onChange, className = "" }: {
  status: string; label: string; onChange: (status: string) => void; className?: string;
}) {
  return (
    <Select value={status} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={`h-auto min-h-11 min-w-0 w-full border-border bg-card px-3 py-2 sm:min-h-9 ${className}`}>
        <StatusBadge status={status} className="min-w-0 whitespace-normal text-left leading-4" />
      </SelectTrigger>
      <SelectContent className="bg-card border-border text-foreground">
        {MAINTENANCE_STATUSES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
