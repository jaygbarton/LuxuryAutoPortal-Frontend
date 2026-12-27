/**
 * Shared pieces of the Car Block Off page: the record type, status and reason labels, date helpers and the car picker.
 * Used by the block-off form (CarBlockOff.tsx) and the block-off change form (BlockOffChange.tsx).
 */
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { optionKeywords } from "@/lib/select-search";
import { useOperationFleetRows } from "./operations/OperationsFleetFilter";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CarOption {
  id: number;
  makeModel: string;
  licensePlate: string | null;
  plateNumber?: string | null;
  year: number | null;
  vin: string | null;
  owner?: { firstName: string; lastName: string } | null;
  ownerNameOverride?: string | null;
  ownerFirstName?: string | null;
  ownerLastName?: string | null;
}

/** One detail an owner asked to change. `date` marks values that are date-times ("YYYY-MM-DD HH:MM:SS"). */
export interface RequestedChange {
  field: string;
  label: string;
  from: string | null;
  to: string | null;
  date?: boolean;
}

/** What the server adds to a block-off whose change is waiting for approval (status "update_requested"). */
export interface PendingChange {
  requested_changes?: RequestedChange[];
  change_requested_at?: string | null;
  change_requested_by?: string | null;
  /** The status the block-off had before the change, which declining the change restores. */
  change_previous_status?: string | null;
}

export interface CarBlockOff extends PendingChange {
  id: number;
  car_id: number | null;
  car_name: string;
  plate_number: string | null;
  owner_name: string;
  owner_user_id: number | null;
  reason: "personal_use" | "maintenance" | "others";
  reason_other: string | null;
  pickup_date: string;
  pickup_location: string;
  pickup_submitted_at: string | null;
  block_off_end_date: string | null;
  dropoff_date: string | null;
  dropoff_location: string | null;
  dropoff_submitted_at: string | null;
  assigned_to: string | null;
  status: "new" | "car_not_available" | "car_blocked_off" | "update_requested" | "cancellation_requested" | "cancellation_approved";
  notes: string | null;
  created_at: string;
}

export interface SubmissionsResponse {
  success: boolean;
  data: CarBlockOff[];
  total: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

export const STATUS_META: Record<string, { label: string; className: string }> = {
  new: { label: "New", className: "bg-gray-100 text-gray-700 border-gray-200" },
  car_blocked_off: { label: "Car Blocked Off", className: "bg-amber-100 text-amber-700 border-amber-200" },
  car_not_available: { label: "Car Not Available", className: "bg-red-100 text-red-700 border-red-200" },
  update_requested: { label: "Update Requested", className: "bg-blue-100 text-blue-700 border-blue-200" },
  cancellation_requested: { label: "Block-Off Cancellation Requested", className: "bg-orange-100 text-orange-700 border-orange-200" },
  cancellation_approved: { label: "Cancelled", className: "bg-purple-100 text-purple-700 border-purple-200" },
  // Legacy statuses (pre-merge) still rendered for any historical rows.
  block_off_started: { label: "Car Blocked Off", className: "bg-amber-100 text-amber-700 border-amber-200" },
  blocked_off_ended: { label: "Car Blocked Off", className: "bg-amber-100 text-amber-700 border-amber-200" },
};

// Statuses an admin can actually set (matches the backend's validStatuses in
// routes/carBlockOff.ts). Excludes the legacy pre-merge keys above, which
// exist only so old rows still render a label — offering them in the
// dropdown showed "Car Blocked Off" three times.
export const SELECTABLE_STATUSES = ["new", "car_blocked_off", "car_not_available", "update_requested", "cancellation_approved"] as const;

// A cancelled block-off can no longer be edited by the owner (an edit would
// flip it back to "Update Requested"). "cancellation_requested" is the older
// waiting-for-approval state; nothing sets it any more.
export const CANCELLATION_STATUSES = new Set(["cancellation_requested", "cancellation_approved"]);

/** The owner may cancel a block-off that is still active and not yet returned. */
export function canCancel(s: { status: string; dropoff_date: string | null }): boolean {
  return !CANCELLATION_STATUSES.has(s.status) && s.status !== "car_not_available" && !s.dropoff_date;
}

/** A block-off can still be changed until it is cancelled or the car has been returned. */
export function canChange(s: { status: string; dropoff_date: string | null }): boolean {
  return !CANCELLATION_STATUSES.has(s.status) && !s.dropoff_date;
}

export const REASON_LABELS: Record<string, string> = {
  personal_use: "Personal Use",
  maintenance: "Maintenance",
  others: "Others",
};

export function statusBadge(status: string) {
  const m = STATUS_META[status] ?? { label: status, className: "bg-gray-100 text-gray-700 border-gray-200" };
  return <Badge variant="outline" className={`text-xs ${m.className}`}>{m.label}</Badge>;
}

export function fmtDateTime(v: string | null | undefined) {
  if (!v) return "—";
  try {
    // DB stores datetime-local value as-is (Mountain time) — parse without UTC conversion
    const normalized = String(v).replace(" ", "T").replace(/Z$/, "");
    const d = new Date(normalized);
    return d.toLocaleString("en-US", {
      month: "2-digit",
      day: "2-digit",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return v;
  }
}

/** DB datetime (stored as-entered Mountain time) → datetime-local input value. */
export function toInputValue(v: string | null | undefined) {
  if (!v) return "";
  return String(v).replace(" ", "T").replace(/Z$/, "").slice(0, 16);
}

/** The owner name the fleet holds for a car, or "" when it holds none. */
export function ownerNameOf(car: CarOption): string {
  if (car.owner) return `${car.owner.firstName} ${car.owner.lastName}`.trim();
  if (car.ownerFirstName) return `${car.ownerFirstName} ${car.ownerLastName ?? ""}`.trim();
  return car.ownerNameOverride ?? "";
}

/** The name a block-off is filed under for a car: "Make Model (Year)". */
export const carNameOf = (car: CarOption): string => `${car.makeModel}${car.year ? ` (${car.year})` : ""}`;

// ── Car selector ──────────────────────────────────────────────────────────────

export function CarSelect({ value, onChange, isAdmin: _isAdmin }: { value: string; onChange: (v: string, car: CarOption | null) => void; isAdmin: boolean }) {
  const { data } = useQuery<{ success: boolean; data: CarOption[] }>({
    queryKey: ["/api/car-block-off/my-cars"],
    queryFn: async () => {
      return api.get("/api/car-block-off/my-cars", {
        fallbackMessage: "Failed to fetch cars",
      });
    },
    staleTime: 1000 * 60 * 5,
  });

  const cars = useOperationFleetRows(data?.data ?? [], car => ({ carId: car.id }));

  return (
    <Select
      value={value}
      onValueChange={(v) => {
        const car = cars.find((c) => String(c.id) === v) ?? null;
        onChange(v, car);
      }}
    >
      <SelectTrigger className="bg-card border-border text-foreground">
        <SelectValue placeholder="Select a car..." />
      </SelectTrigger>
      <SelectContent className="bg-card border-border text-foreground">
        {cars.map((c) => {
          // Admin-requested standard label: "Car Name Model Year - Plate # - Vin #".
          const name = [c.makeModel, c.year].filter(Boolean).join(" ").trim();
          const label =
            [name, (c.licensePlate ?? c.plateNumber)?.trim(), c.vin?.trim()]
              .filter((s) => s && String(s).length > 0)
              .join(" - ") || `Car #${c.id}`;
          return (
            <SelectItem searchKeywords={optionKeywords(c)} key={c.id} value={String(c.id)}>
              {label}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}
