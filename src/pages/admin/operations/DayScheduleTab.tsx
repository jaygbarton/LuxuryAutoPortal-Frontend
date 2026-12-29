import {TripChangeList,SwapVehiclePicker,RestoreReservationPickup,type TripChange} from './DayScheduleTripTools';
import { scheduleTaskStatus } from "@/lib/dayScheduleStatus";
import { compareScheduleTasks, pendingCarryover } from "@/lib/dayScheduleOrder";
import { useChartManagementAccess } from "@/hooks/use-chart-management-access";
import { needsTaskDriver, hasTaskDriver } from "@/lib/dayScheduleDriver";
import { TaskDriverSelect, type TaskDriverMode } from "./TaskDriverSelect";
import { taskDeadlineHasPassed } from "@/lib/dayScheduleDeadline";
import { useOperationFleetRows, useOperationsFleet } from "./OperationsFleetFilter";
import { DayScheduleDriverRankings } from "./DayScheduleDriverRankings";
import { optionKeywords } from "@/lib/select-search";
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useSearch, useLocation } from "wouter";
import { authMeQueryFn, buildApiUrl } from "@/lib/queryClient";
import { isOwnerRentalTask, refreshOwnerRentalViews } from "@/lib/ownerRentalViews";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ChevronDown, ChevronLeft, ChevronRight, CalendarDays, Clock, MapPin, Car, User, ArrowRight, ArrowDownToLine, ArrowUpFromLine, GripVertical, LayoutList, Rows3, Plus, Trash2, CheckCircle, MoreHorizontal, X, RefreshCw } from "lucide-react";
import { PhotoUpload } from "./PhotoUpload";
import { EmployeeSelectCombobox } from "./EmployeeSelectCombobox";
import { CarScheduleImage } from "./CarScheduleImage";
import { operationLocationMatches, useOperationLocationFilter, useResetOperationLocationFilter } from "./OperationLocationFilter";
import { mtLocalInputToUtcIso, mtTodayKey, addUtcDays, dayKeyToUtcDate, utcDateToDayKey } from "@/lib/mt-datetime";
import { useTimezone } from "@/hooks/use-timezone";
import { BookingNavigation } from "@/components/shared/BookingNavigation";
import { dayScheduleBookingKey, linkedScheduleDate, validScheduleDate } from "@/lib/dayScheduleBooking";
import type { FleetCalendarEvent } from "@/lib/fleetCalendar";
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { TripReceiptDialog } from "./TripReceiptDialog";

// ─── Types ────────────────────────────────────────────────────────────────────

type DayEventType =
  | "pickup" | "delivery" | "cleaning" | "refuel" | "custom"
  | "mechanic" | "windshield" | "license_plate" | "airport"
  | "maintenance" | "task_driver" | "maintenance_driver"
  | "inspection" | "block_off"
  | "owner_pickup" | "owner_cleaning" | "owner_dropoff"
  | "trip_start" | "trip_end" | "task_timer";

interface DayEvent {
  /** The Turo trip was cancelled shortly before this time; shown as CANCELLED, read-only. */
  trip_cancelled?: boolean;
  cancellation_reason?: string | null;
  requires_driver?: boolean;
  carryover_note?: string | null;
  airport_parking_required?: boolean;
  /** The saved airport parking receipt (expense form) for this pickup, if any. */
  airport_parking_submission_id?: number | null;
  id: number;
  type: DayEventType;
  bookingKey?: string;
  category: string;
  car_name: string | null;
  plate: string | null;
  guest_name: string | null;
  assigned_to: string | null;
  assigned_to_id: number | null;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  status: string | null;
  notes: string | null;
  detail: string | null;
  reservation_id: string | null;
  extras: string | null;
  vin_number?: string|null;
  vehicle_swap_pending?: boolean;
  vehicle_swap?: boolean;
  vehicle_revision?: string|null;
  trip_changes?: TripChange[];
  trip_start: string | null;
  trip_end: string | null;
  trip_start_mt: string | null;
  trip_end_mt: string | null;
  pickup_location: string | null;
  dropoff_location: string | null;
  location_tag?: string | null;
  photos: string[] | null;
  car_photo: string | null;
  duration_minutes: number | null;
  scheduled_day?: string | null;
  appointment_start_local?: string | null;
  appointment_end_local?: string | null;
  completed_day?: string | null;
  is_carryover?: boolean;
  due_at?: string | null;
  driver_assignment_type?: TaskDriverMode;
  driver_assigned_to?: string | null;
  driver_assigned_to_id?: number | null;
}

interface WorkShift {
  employee_id: number;
  fullname: string;
  start_time: string;
  end_time: string;
  shift_label: string;
}

interface DayScheduleResult {
  date: string;
  events: DayEvent[];
  work_shifts: WorkShift[];
}

// ─── Status options per event type ───────────────────────────────────────────

const TASK_STATUSES = ["new", "completed"];
const INSPECTION_STATUSES = ["new", "completed"];
const MAINTENANCE_STATUSES = ["new", "completed"];
const BLOCK_OFF_STATUSES = ["new", "completed"];

const OPERATION_TASK_TYPES: DayEventType[] = ["cleaning", "delivery", "pickup", "refuel", "custom", "mechanic", "windshield", "license_plate", "airport"];
const DAY_SCHEDULE_REFRESH_MS = 30 * 1000;

// Event types assignable via the on-card employee picker / drag-and-drop.
// Matches ASSIGNABLE_TYPES in routes/operations.ts.
const ASSIGNEE_EDITABLE_TYPES: DayEventType[] = [
  "cleaning", "delivery", "pickup", "refuel", "mechanic", "windshield", "license_plate", "airport",
  "custom", "maintenance", "task_driver", "maintenance_driver",
  "inspection", "block_off", "owner_pickup", "owner_cleaning", "owner_dropoff", "trip_start", "trip_end",
];


function statusOptionsFor(type: DayEventType): string[] | null {
  if (OPERATION_TASK_TYPES.includes(type)) return TASK_STATUSES;
  if (type === "inspection") return INSPECTION_STATUSES;
  if (type === "maintenance") return MAINTENANCE_STATUSES;
  if (type === "block_off" || type === "owner_pickup" || type === "owner_cleaning" || type === "owner_dropoff") return BLOCK_OFF_STATUSES;
  return null; // trip_start / trip_end are read-only trip anchors.
}

function statusEndpointFor(type: DayEventType, id: number): { url: string; method: string } | null {
  if (OPERATION_TASK_TYPES.includes(type)) {
    return { url: `/api/operations/tasks/${id}/status`, method: "PATCH" };
  }
  if (type === "inspection") {
    return { url: `/api/operations/inspections/${id}/status`, method: "PATCH" };
  }
  if (type === "maintenance") {
    return { url: `/api/operations/maintenance/${id}`, method: "PUT" };
  }
  if (type === "block_off" || type === "owner_pickup" || type === "owner_cleaning" || type === "owner_dropoff") {
    return { url: `/api/operations/day-schedule/owner-task-status`, method: "PATCH" };
  }
  return null;
}

function canRefuel(event: DayEvent): boolean {
  if (!event.bookingKey || /cancel[le]+d/i.test(event.status || "")) return false;
  return (event.type === "pickup" || event.type === "trip_end" || event.type === "airport") && event.bookingKey.startsWith("turo:")
    || event.type === "owner_dropoff" && event.bookingKey.startsWith("owner_rental:")
    || event.type === "trip_end" && event.bookingKey.startsWith("direct_booking:");
}

// ─── Constants ────────────────────────────────────────────────────────────────

const CATEGORY_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  "Pick Up":               { bg: "bg-rose-600", text: "text-white", border: "border-rose-700" },
  "Drop Off":              { bg: "bg-emerald-600", text: "text-white", border: "border-emerald-700" },
  "Cleaning":              { bg: "bg-teal-500",    text: "text-white", border: "border-teal-600" },
  "Refuel Run":            { bg: "bg-orange-500",  text: "text-white", border: "border-orange-600" },
  "Custom Entry":          { bg: "bg-stone-700",   text: "text-white", border: "border-stone-800" },
  "Driver":                { bg: "bg-amber-600",   text: "text-white", border: "border-amber-700" },
  "Mechanical Run":        { bg: "bg-red-500",     text: "text-white", border: "border-red-600" },
  "Car Inspection":        { bg: "bg-yellow-500",  text: "text-white", border: "border-yellow-600" },
  "Windshield Run":        { bg: "bg-amber-700",   text: "text-white", border: "border-amber-800" },
  "License Plate Run":     { bg: "bg-cyan-600",    text: "text-white", border: "border-cyan-700" },
  "HR Task":               { bg: "bg-stone-600",   text: "text-white", border: "border-stone-700" },
};

const STATUS_BADGE: Record<string, string> = {
  completed: "bg-green-100 text-green-800 border-green-300",
  new: "bg-gray-100 text-gray-700 border-gray-300",
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

// mtTodayKey/entryTime below are called with the active timezone from inside
// the component (useTimezone() is a hook — it can't be called at module scope).

function formatDisplayDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "short", day: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** "YYYY-MM-DD" -> "Aug/10/2026", for the compact date+time shown on each task card. */
function formatDateCompact(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  const month = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
  return `${month}/${String(d).padStart(2, "0")}/${y}`;
}

function shiftDate(iso: string, delta: number): string {
  return utcDateToDayKey(addUtcDays(dayKeyToUtcDate(iso), delta));
}

function colorFor(category: string) {
  return CATEGORY_COLORS[category] ?? { bg: "bg-slate-500", text: "text-white", border: "border-slate-600" };
}

function taskTypeLabel(type: DayEventType): string {
  switch (type) {
    case "pickup":
    case "airport":
      return "Pick Up";
    case "delivery":
      return "Drop Off";
    case "cleaning":
      return "Cleaning";
    case "refuel":
      return "Refuel Run";
    case "custom":
      return "Custom Entry";
    case "mechanic":
      return "Mechanical Run";
    case "windshield":
      return "Windshield Run";
    case "license_plate":
      return "License Plate Run";
    default:
      return "Task";
  }
}

/** Format "HH:MM" → "9:30 AM" */
function fmt12(t: string | null): string {
  if (!t) return "";
  const [rawHour, m] = t.split(":").map(Number);
  if (isNaN(rawHour)) return t;
  const h = rawHour === 24 ? 0 : rawHour;
  const ampm = h < 12 ? "AM" : "PM";
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

/**
 * Format a full MT datetime "YYYY-MM-DD HH:MM" for display.
 * Shows "Mon Jun 30, 10:00 AM" — used when the trip spans across days so
 * the date context is clear.
 */
function fmtTripDateTime(dt: string | null): string {
  if (!dt) return "—";
  const [datePart, timePart] = dt.split(" ");
  if (!datePart || !timePart) return dt;
  const [y, mo, d] = datePart.split("-").map(Number);
  const dateLabel = new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "2-digit", day: "2-digit", timeZone: "UTC",
  }).format(new Date(Date.UTC(y, mo - 1, d)));
  return `${dateLabel}, ${fmt12(timePart)}`;
}

/** Grouping key: prefer id, fall back to name, null = truly unassigned */
function assigneeKey(e: DayEvent): string | null {
  if (e.assigned_to_id) return `id:${e.assigned_to_id}`;
  if (e.assigned_to?.trim()) return `name:${e.assigned_to.trim()}`;
  return null;
}

function updateDayScheduleEvent(
  current: DayScheduleResult | undefined,
  type: DayEventType,
  id: number,
  updater: (event: DayEvent) => DayEvent,
): DayScheduleResult | undefined {
  if (!current) return current;
  return {
    ...current,
    events: current.events.map((event) => (
      event.type === type && event.id === id ? updater(event) : event
    )),
  };
}

function removeDayScheduleEvent(
  current: DayScheduleResult | undefined,
  eventToRemove: DayEvent,
): DayScheduleResult | undefined {
  if (!current) return current;
  return {
    ...current,
    events: current.events.filter((event) => {
      if (event.id !== eventToRemove.id) return true;
      if (event.type === eventToRemove.type) return false;
      if (eventToRemove.type === "maintenance" && event.type === "maintenance_driver") return false;
      if (eventToRemove.type === "maintenance_driver" && event.type === "maintenance") return false;
      if (OPERATION_TASK_TYPES.includes(eventToRemove.type) && event.type === "task_driver") return false;
      if (eventToRemove.type === "task_driver" && OPERATION_TASK_TYPES.includes(event.type)) return false;
      return true;
    }),
  };
}

// ─── Drag-and-drop ──────────────────────────────────────────────────────────
// Events with their assignee on a row we can update are draggable: drag onto an
// employee to assign, or onto "Needs Assignment" to unassign. Trip Start / End
// are assignable only when their pickup/delivery task already exists — the
// backend rejects otherwise with a helpful message.
const DRAG_MIME = "application/x-gla-day-event";

interface DragPayload {
  type: DayEventType;
  id: number;
  category: string;
}

function setDragData(e: React.DragEvent, event: DayEvent) {
  const payload: DragPayload = { type: event.type, id: event.id, category: event.category };
  e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
  e.dataTransfer.effectAllowed = "move";
}

function readDragData(e: React.DragEvent): DragPayload | null {
  const raw = e.dataTransfer.getData(DRAG_MIME);
  if (!raw) return null;
  try { return JSON.parse(raw) as DragPayload; } catch { return null; }
}

// ─── Event card ───────────────────────────────────────────────────────────────

// A labelled line inside a card's "when & where" block: icon, bold label, value.
// Keeps every detail on the same left rail so the rows read as a table.
function DetailLine({ icon, label, value, className = "" }: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-start gap-1.5 text-xs text-muted-foreground ${className}`}>
      {icon}
      <span className="min-w-0 break-words">
        <span className="font-medium text-foreground">{label}:</span> {value}
      </span>
    </div>
  );
}

const ScheduleBookingContext = createContext<{ selectedBooking: string | null; date: string; now?: number; openAirportReceipt?: (event: DayEvent) => void; undoAirportReceipt?: (event: DayEvent) => void; canUndoParkingReceipt?: boolean; openFuelReceipt?: (event: DayEvent) => void; canRefreshTrips?: boolean; canSelectSwapVehicle?:boolean; canEditTaskNotes?: boolean; saveTaskNote?: (event: DayEvent, note: string) => Promise<void> }>({
  selectedBooking: null, date: "",
});

function TaskNoteEditor({ event }: { event: DayEvent }) {
  const context = useContext(ScheduleBookingContext);
  const [draft, setDraft] = useState(event.carryover_note || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inputId = useId();
  useEffect(() => { setDraft(event.carryover_note || ""); }, [event.carryover_note]);
  if (!context.canEditTaskNotes) return event.carryover_note ? <p className="whitespace-pre-wrap break-words rounded-lg border bg-white p-3 text-sm [overflow-wrap:anywhere]"><strong>Note: </strong>{event.carryover_note}</p> : null;
  return <div className="space-y-2 rounded-lg border border-primary/30 bg-white p-3">
    <label htmlFor={inputId} className="block text-sm font-semibold">Task note</label>
    <textarea id={inputId} value={draft} onChange={e => setDraft(e.target.value)} maxLength={2000} rows={3}
      placeholder="Instructions for the employee completing this task…" className="w-full rounded-md border bg-white p-2 text-base sm:text-sm" />
    <p className="text-xs text-muted-foreground">Visible on the task card to employees. Notes stay visible after completion. Clear the text to remove the note.</p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button type="button" className="h-11 sm:h-9" disabled={saving || draft.trim() === (event.carryover_note || "")} onClick={async () => {
      setSaving(true); setError("");
      try { await context.saveTaskNote?.(event, draft.trim()); }
      catch (error) { setError(error instanceof Error ? error.message : "The note could not be saved."); }
      finally { setSaving(false); }
    }}>{saving ? "Saving…" : "Save task note"}</Button>
  </div>;
}

function ScheduleBookingLinks({ event }: { event: DayEvent }) {
  const context = useContext(ScheduleBookingContext);
  if (!event.bookingKey) return null;
  return <div className="pt-1" onClick={(e) => e.stopPropagation()} onDragStart={(e) => e.stopPropagation()}>
    <BookingNavigation bookingKey={event.bookingKey} currentView="day-schedule" date={context.date} />
    {(event.type === "maintenance" || event.type === "maintenance_driver") && <Button className="mt-2" size="sm" variant="outline" asChild>
      <Link href={`/admin/operations?tab=maintenance&appointment=${event.id}`}>Maintenance record</Link>
    </Button>}
  </div>;
}

function taskSource(event: DayEvent): { label: string; color: string } | null {
  if (event.bookingKey?.startsWith("turo:")) return { label: "Turo", color: "bg-purple-600 text-white" };
  if (event.bookingKey?.startsWith("owner_rental:")) return { label: "Owner rental", color: "bg-[#D3BC8D] text-black" };
  // A rental booked on our own website (not Turo, not an owner). Emerald matches its colour on the internal calendar.
  if (event.bookingKey?.startsWith("direct_booking:")) return { label: "Direct rental", color: "bg-emerald-600 text-white" };
  return null;
}

function scheduleTaskLabel(event: DayEvent): string {
  // Owner pickup/dropoff names describe the owner's movement; employees deliver
  // at the start and retrieve at the end, just as on a Turo rental.
  if (event.type === "owner_pickup" || event.type === "trip_start") return "Drop Off";
  if (event.type === "owner_dropoff" || event.type === "trip_end") return "Pick Up";
  if (event.type === "owner_cleaning") return "Cleaning";
  return event.category;
}

function EventCard(props: ComponentProps<typeof EventControls>) {
  const { event } = props;
  const [open, setOpen] = useState(false);
  const context = useContext(ScheduleBookingContext);
  const timezone = useTimezone();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const refreshTrip = useMutation({
    mutationFn: async () => {
      const tripId = /^turo:([1-9]\d*)$/.exec(event.bookingKey || '')?.[1];
      if (!tripId) throw new Error('This task is not linked to a Turo trip.');
      const response = await fetch(buildApiUrl(`/api/turo-trips/${tripId}/reparse`), {method:'POST', credentials:'include'});
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error(result.message || result.error || 'Trip refresh failed.');
      // A cancellation is an answer too: Turo's emails say the trip is off.
      if (!result.data?.cancelled && !result.data?.parsed?.tripStart && !result.data?.parsed?.tripEnd && !result.data?.vehicleUpdated && !result.data?.extrasUpdated) throw new Error('No confirmed booking or trip-change email could verify this reservation. The task was kept for review.');
      return { cancelled: result.data?.cancelled === true };
    },
    onSuccess: async ({ cancelled: tripCancelled }) => {
      setOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({queryKey:['/api/operations/day-schedule']}),
        queryClient.invalidateQueries({queryKey:['/api/turo-trips']}),
        queryClient.invalidateQueries({queryKey:['/api/internal-calendar/events']}),
      ]);
      toast(tripCancelled
        ? {title:'Trip cancelled', description:"Turo's emails show this trip was cancelled, so it was taken off the schedule."}
        : {title:'Trip refreshed', description:'The reservation and schedule were rechecked against their source emails.'});
    },
  });
  const cancelled = event.trip_cancelled === true;
  // An owner rental or block-off is edited and deleted by the team, not cancelled on Turo: its notices say so.
  const ownerBooking = event.bookingKey?.startsWith("owner_rental:") ? "Owner rental" : event.bookingKey?.startsWith("block_off:") ? "Block-off" : null;
  const past = !cancelled && taskDeadlineHasPassed(event, props.date, timezone, context.now ?? Date.now());
  const taskStatus = scheduleTaskStatus(event);
  const source = taskSource(event);
  const label = scheduleTaskLabel(event);
  const colors = colorFor(label);
  const selected = Boolean(event.bookingKey && event.bookingKey === context.selectedBooking);
  const popupContext = { ...context,
    openAirportReceipt: (task: DayEvent) => { setOpen(false); context.openAirportReceipt?.(task); },
    openFuelReceipt: (task: DayEvent) => { setOpen(false); context.openFuelReceipt?.(task); },
  };
  return <>
    <button type="button" draggable={!cancelled} onDragStart={(e) => { if (cancelled) { e.preventDefault(); return; } setDragData(e, event); }}
      data-day-schedule-card data-booking-key={event.bookingKey} data-task-type={event.type} data-event-id={event.id}
      data-trip-cancelled={cancelled || undefined}
      data-booking-selected={selected || undefined}
      data-task-past={past || undefined}
      aria-label={`${cancelled ? "Cancelled: " : ""}Task details for ${event.car_name || label}`} aria-haspopup="dialog" aria-expanded={open}
      onClick={() => setOpen(true)}
      className={`relative flex w-full min-w-0 items-start gap-3 overflow-hidden rounded-xl border ${cancelled ? "border-red-300 bg-red-50" : past ? "bg-slate-100" : "bg-white"} p-4 text-left text-foreground transition-colors ${past ? "hover:bg-slate-200" : "hover:bg-muted/20"} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${selected ? "ring-2 ring-primary" : "border-border"}`}>
      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${cancelled ? "bg-red-600" : colors.bg}`} />
      <span className="min-w-0 flex-1 space-y-2">
        {cancelled && <span data-cancelled-banner className="block text-2xl font-black uppercase leading-none tracking-wider text-red-700 sm:text-3xl">Cancelled</span>}
        <span className={`block text-xs font-medium ${cancelled ? "text-red-900 line-through" : ""}`}>{event.start_time ? fmt12(event.start_time) : "Time not set"}</span>
        <span className="block break-words text-sm font-semibold sm:text-base">{event.car_name || label}</span>
        <span data-task-location className="flex items-start gap-1.5 text-xs text-muted-foreground"><MapPin aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0"/><span className="min-w-0 break-words [overflow-wrap:anywhere]">{event.location?.trim() || 'Location not set'}</span></span>
        <span className="flex flex-wrap gap-1.5">
          <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${colors.bg} ${colors.text}`}>{label}</span>
          {cancelled
            ? <span data-task-status className="rounded border border-red-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-red-700">{ownerBooking ? `${ownerBooking} deleted` : "Trip cancelled"}</span>
            : <span data-task-status className={`rounded border px-2 py-0.5 text-[11px] font-semibold capitalize ${taskStatus === "completed" ? "border-green-200 bg-green-50 text-green-800" : "border-slate-300 bg-white text-slate-700"}`}>{taskStatus}</span>}
          {source && <span data-booking-source={source.label} className={`rounded px-2 py-0.5 text-[11px] font-semibold ${source.color}`}>{source.label}</span>}
          {/* The server checks the actual deadline against now. Browsing a later
              date must never turn an upcoming task into an overdue one. */}
          {pendingCarryover(event) && <span data-task-carryover className="rounded bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white">Carried over</span>}
        </span>
        {cancelled && <span data-cancellation-reason className="block break-words text-xs font-medium text-red-900">{event.cancellation_reason?.trim() || "No reason provided"}</span>}
        {event.vehicle_swap&&<span data-swapped-badge className="inline-block rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-950">Swapped</span>}
        <TripChangeList changes={event.trip_changes} formatDateTime={fmtTripDateTime} title={ownerBooking ? `Modified ${ownerBooking.toLowerCase()}` : undefined}/>
        {event.vehicle_swap_pending && <span role="status" data-vehicle-swap-pending className="block w-fit rounded border border-amber-400 bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-950">Vehicle swap confirmed — replacement needs verification</span>}
        {event.extras && <span data-trip-extras className="gla-trip-extras block w-fit max-w-full break-words rounded px-2 py-1 text-xs font-semibold text-amber-950"><span>Extras: </span>{event.extras}</span>}
        {event.carryover_note && <span data-task-note data-carryover-note className="block whitespace-pre-wrap break-words rounded-lg border border-primary/30 bg-white p-2 text-sm text-foreground [overflow-wrap:anywhere]"><span className="font-semibold">Note: </span>{event.carryover_note}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span data-task-plate className="w-16 break-words text-center text-sm font-semibold text-foreground sm:w-20 sm:text-base">{event.plate || "Plate not set"}</span>
        <CarScheduleImage carPhoto={event.car_photo} carName={event.car_name} className="h-16 w-24 rounded-lg bg-muted/30 sm:h-20 sm:w-28" size={256} hideBelowMd={false} fallback={<span className="flex h-full items-center justify-center text-muted-foreground" role="img" aria-label="Vehicle photo unavailable"><Car className="h-7 w-7" /></span>} />
      </span>
    </button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-3xl" data-day-schedule-controls>
        <DialogHeader className="flex-row items-start justify-between gap-2 space-y-0 text-left">
          <div className="min-w-0"><DialogTitle>{label} · {event.car_name || "Task"}</DialogTitle>
          <DialogDescription>{formatDisplayDate(props.date)} · {event.start_time ? fmt12(event.start_time) : "Time not set"}{event.plate ? ` · ${event.plate}` : ""}</DialogDescription></div>
          <DialogClose asChild><Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Close task details"><X className="h-4 w-4" /></Button></DialogClose>
        </DialogHeader>
        {context.canRefreshTrips && event.bookingKey?.startsWith('turo:') && <div className="space-y-2">
          <Button type="button" variant="outline" disabled={refreshTrip.isPending} onClick={() => refreshTrip.mutate()}>
            <RefreshCw className={`mr-2 h-4 w-4 ${refreshTrip.isPending ? 'animate-spin' : ''}`} />
            {refreshTrip.isPending ? 'Checking source emails…' : 'Refresh trip from emails'}
          </Button>
          {refreshTrip.isError && <p role="alert" className="text-sm text-red-700">{refreshTrip.error.message}</p>}
        </div>}
        {(event.vehicle_swap||event.vehicle_swap_pending)&&context.canSelectSwapVehicle&&/^turo:[1-9]\d*$/.test(event.bookingKey||'')&&<SwapVehiclePicker tripId={Number(event.bookingKey!.split(':')[1])} revision={event.vehicle_revision??null} pending={!!event.vehicle_swap_pending}/>}
        <TripChangeList changes={event.trip_changes} formatDateTime={fmtTripDateTime} title={ownerBooking ? `Modified ${ownerBooking.toLowerCase()}` : undefined}/>
        {cancelled && <div role="status" data-cancelled-notice className="rounded-lg border-2 border-red-300 bg-red-50 p-4">
          <p className="text-2xl font-black uppercase tracking-wider text-red-700">Cancelled</p>
          <p className="mt-1 text-sm text-red-900">{ownerBooking
            ? `This ${ownerBooking.toLowerCase()} was deleted and is no longer happening. ${event.cancellation_reason?.trim() || "Deleted"}.`
            : `This trip was cancelled on Turo. Reason: ${event.cancellation_reason?.trim() || "No reason provided"}.`} Nothing needs to be done for it. It stays here so the change is clear.</p>
        </div>}
        <ScheduleBookingContext.Provider value={popupContext}>
          {!cancelled && (canRefuel(event) || event.airport_parking_required) && <div className="flex flex-wrap gap-2" aria-label="Trip receipt actions">
            {event.airport_parking_required && (popupContext.canUndoParkingReceipt && event.airport_parking_submission_id
              ? <Button type="button" variant="outline" data-undo-parking-receipt className="h-11 min-w-0 flex-1 rounded-lg border-red-300 px-3 text-xs text-red-700 hover:bg-red-50 hover:text-red-800 sm:flex-none" onClick={()=>popupContext.undoAirportReceipt?.(event)}>Undo parking receipt</Button>
              : <Button type="button" variant="outline" className="h-11 min-w-0 flex-1 rounded-lg px-3 text-xs sm:flex-none" onClick={()=>popupContext.openAirportReceipt(event)}>Airport parking receipt</Button>)}
            {canRefuel(event) && <Button type="button" className="h-11 min-w-0 flex-1 rounded-lg px-3 text-xs sm:flex-none" title="Upload a Gas – Charged to Guest receipt" onClick={()=>popupContext.openFuelReceipt(event)}>Refuel</Button>}
          </div>}
          {!cancelled && <EventControls {...props} onStatusChange={(type, id, status, completedDate) => {
            if (event.airport_parking_required && status === "completed") setOpen(false);
            props.onStatusChange(type, id, status, completedDate);
          }} />}
          <TaskNoteEditor event={event} />
        </ScheduleBookingContext.Provider>
      </DialogContent>
    </Dialog>
  </>;
}

function EventControls({
  event,
  date,
  onStatusChange,
  onAssign,
  onUnassign,
  onDriverChange,
  onDelete,
  isAdmin,
  showAssignee = false,
  quickAssign = false,
}: {
  event: DayEvent;
  /** The Day Schedule page's selected date ("YYYY-MM-DD"), shown on the card
   *  alongside its time so the date is clear without depending on the page's
   *  date-nav header staying in view (e.g. after scrolling). */
  date: string;
  onStatusChange: (type: DayEventType, id: number, status: string, completedDate?: string) => void;
  /** Show the assigned employee's name on the card itself. Used by the flat
   *  Timeline view, which (unlike the Employee view) has no per-employee
   *  header to convey who a task belongs to. */
  showAssignee?: boolean;
  quickAssign?: boolean;
  onAssign: (event: DayEvent, employeeId: number, fullname: string) => void;
  onUnassign: (event: DayEvent) => void;
  onDriverChange: (
    event: DayEvent,
    assignmentType: TaskDriverMode,
    employeeId?: number | null,
    fullname?: string | null,
  ) => void;
  onDelete: (event: DayEvent) => void;
  isAdmin: boolean;
}) {
  const c = colorFor(event.category);
  const displayDay = event.appointment_start_local ? date : event.scheduled_day ?? date;
  const badgeClass = STATUS_BADGE[scheduleTaskStatus(event)];
  const statusOptions = event.airport_parking_required ? null : statusOptionsFor(event.type);
  const displayStatus = scheduleTaskStatus(event);
  const canEditAssignee = ASSIGNEE_EDITABLE_TYPES.includes(event.type);
  const canEditDriver = needsTaskDriver(event);
  const [showAlreadyCleanBy, setShowAlreadyCleanBy] = useState(false);
  const detailsId = useId();
  const mobileContentId = useId();
  const [completionDate, setCompletionDate] = useState(event.completed_day || date);
  const showCompletionDatePicker = !!event.is_carryover && !!statusOptions && displayStatus !== "completed";
  const showActualCompletedDate = !event.appointment_start_local && !!event.completed_day && event.completed_day !== (event.scheduled_day ?? date);

  return (
    <div className="flex min-w-0 flex-col sm:flex-row">
      {/* Color bar */}
      <div className={`hidden flex-shrink-0 ${c.bg} sm:block sm:w-1.5`} />

      {/* Time gutter */}
      <div className="hidden flex-shrink-0 gap-2 border-border bg-muted/30 py-2 text-xs leading-tight text-muted-foreground sm:flex sm:w-20 sm:flex-col sm:items-end sm:justify-center sm:border-r sm:px-1.5 sm:text-right">
        <span>{formatDateCompact(displayDay)}</span>
        {event.start_time ? (
          <span className="flex items-center gap-1.5 sm:flex-col sm:items-end sm:gap-0">
            <span className="font-medium text-foreground">{fmt12(event.start_time)}</span>
            {event.end_time && <span>{fmt12(event.end_time)}</span>}
          </span>
        ) : (
          <span className="italic">No time</span>
        )}
      </div>

      {/* Content — one vertical rhythm: header → vehicle → where/when → notes → controls */}
      <div id={mobileContentId} className="flex min-w-0 flex-1 flex-col gap-3 px-1 py-2 sm:px-3">
        {/* Header: task type, status, quick actions, delete */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            <GripVertical className="hidden h-3 w-3 flex-shrink-0 text-muted-foreground/40 group-hover/event:text-muted-foreground sm:block" />
            <span className={`hidden rounded-md px-2 py-1 text-xs font-semibold sm:block sm:px-1.5 sm:py-0.5 ${c.bg} ${c.text}`}>
              {event.category}
            </span>
            {statusOptions ? (
              <span onClick={(e) => e.stopPropagation()} onDragStart={(e) => e.stopPropagation()}>
                <Select
                  value={displayStatus}
                  onValueChange={(val) => onStatusChange(event.type, event.id, val, val === "completed" ? completionDate : undefined)}
                >
                  <SelectTrigger aria-label="Task status" className={`h-11 w-auto min-w-0 cursor-pointer gap-1 rounded-lg border-0 px-2 py-0 text-xs sm:h-8 sm:border sm:px-1.5 ${badgeClass}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {statusOptions.map((s) => (
                      <SelectItem searchKeywords={optionKeywords(s)} key={s} value={s} className="text-xs">
                        {s === "completed" ? "Completed" : "New"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </span>
            ) : event.status ? (
              <span className={`rounded border px-2 py-1 text-[11px] sm:px-1.5 sm:py-0.5 sm:text-xs ${badgeClass}`}>
                {displayStatus === "completed" ? "Completed" : "New"}
              </span>
            ) : null}
            {showAssignee && (
              <span className="hidden items-center gap-1 rounded border border-border bg-muted/50 px-1.5 py-0.5 text-[11px] sm:inline-flex sm:text-xs">
                <User className="h-3 w-3 flex-shrink-0 text-muted-foreground" />
                <span className={event.assigned_to ? "font-medium text-foreground" : "italic text-muted-foreground"}>
                  {event.assigned_to ?? "Unassigned"}
                </span>
              </span>
            )}
          </div>
          {(isAdmin || (event.type === "cleaning" && event.status !== "completed")) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11 shrink-0 sm:h-8 sm:w-8"
                  aria-label={`More actions for ${event.category}${event.car_name ? `, ${event.car_name}` : ""}`}
                  onClick={(e) => e.stopPropagation()}
                  onDragStart={(e) => e.stopPropagation()}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {event.type === "cleaning" && event.status !== "completed" && (
                  <DropdownMenuItem className="min-h-11" onSelect={() => {
                    setShowAlreadyCleanBy((v) => !v);
                  }}>
                    <CheckCircle className="h-4 w-4" /> Already clean?
                  </DropdownMenuItem>
                )}
                {isAdmin && (
                  <DropdownMenuItem className="min-h-11 text-destructive focus:text-destructive" data-day-schedule-delete onSelect={() => onDelete(event)}>
                    <Trash2 className="h-4 w-4" /> Delete task
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>

        {/* Vehicle identity: car + plate, then reservation / guest on one muted line */}
        {(event.car_name || event.reservation_id || event.guest_name) && (
          <div className="hidden min-w-0 items-center gap-3 sm:flex">
            <CarScheduleImage
              carPhoto={event.car_photo}
              carName={event.car_name}
              className="h-16 w-20 rounded-xl bg-muted/30 md:hidden"
              size={160}
              hideBelowMd={false}
              fit="contain"
            />
            <div className="min-w-0 flex-1">
              {event.car_name && (
                <div className="flex items-start gap-1.5 text-sm leading-snug text-foreground">
                  <Car className="mt-0.5 hidden h-3.5 w-3.5 flex-shrink-0 text-muted-foreground sm:block" />
                  <span className="min-w-0 break-words font-semibold">
                    {event.car_name}
                    {event.plate && <span className="block text-xs font-normal text-muted-foreground sm:inline"> <span className="hidden sm:inline">· </span>{event.plate}</span>}
                  </span>
                </div>
              )}
              {(event.reservation_id || event.guest_name) && (
                <div className="mt-0.5 hidden flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground sm:flex sm:pl-5">
                  {event.reservation_id && (
                    <span>
                      <span className="font-medium text-foreground">Res:</span> {event.reservation_id}
                    </span>
                  )}
                  {event.guest_name && (
                    <span className="inline-flex items-center gap-1">
                      <User className="h-3 w-3 flex-shrink-0" />
                      {event.guest_name}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {event.extras && (
          <div className="inline-flex w-fit max-w-full items-start gap-1 rounded bg-amber-100 px-2 py-1 text-xs font-medium text-amber-900 break-words">
            <span className="font-semibold">Extras:</span> {event.extras}
          </div>
        )}

        {event.appointment_start_local && event.appointment_end_local && <div className="rounded-md bg-red-50 px-2 py-1.5 text-xs text-red-950" data-maintenance-appointment>
          <span className="font-medium">Confirmed maintenance:</span> {fmtTripDateTime(event.appointment_start_local)} — {fmtTripDateTime(event.appointment_end_local)}
        </div>}

        {event.airport_parking_required && displayStatus !== "completed" && <p className="text-xs font-medium text-amber-800">Submit an airport parking receipt to complete this pickup.</p>}
        {event.is_carryover && (
          <span className="text-xs font-medium text-amber-800 sm:hidden">Carried over from {formatDateCompact(displayDay)}</span>
        )}

        {quickAssign && canEditAssignee && <div onDragStart={(e) => e.stopPropagation()}>
          <EmployeeSelectCombobox value="" onChange={() => {}} placeholder="Assign to employee" ariaLabel={`Assign ${event.car_name || event.category}`} touchFriendly
            onSelectEmployee={(employee) => { if (employee) onAssign(event, employee.employee_aid, [employee.employee_first_name, employee.employee_last_name].filter(Boolean).join(" ")); }} />
        </div>}

        <div id={detailsId} className="flex min-w-0 flex-col gap-3">
          {(event.reservation_id || event.guest_name) && <p className="text-xs text-muted-foreground sm:hidden">
            {event.guest_name}{event.guest_name && event.reservation_id ? " · " : ""}{event.reservation_id && `Reservation ${event.reservation_id}`}
          </p>}

          {/* When & where — one aligned block instead of loose stacked lines */}
          {(event.trip_start_mt || event.trip_end_mt || event.pickup_location || event.dropoff_location || event.location) && (
            <div className="grid gap-x-4 gap-y-1 rounded-md bg-muted/40 px-2.5 py-2 sm:grid-cols-2">
              {(event.trip_start_mt || event.trip_end_mt) && (
                <DetailLine
                  className="sm:col-span-2"
                  icon={<Clock className="mt-0.5 h-3 w-3 flex-shrink-0 text-muted-foreground" />}
                  label="Trip"
                  value={
                    <span className="inline-flex flex-wrap items-center gap-1 font-medium text-foreground">
                      {fmtTripDateTime(event.trip_start_mt)}
                      <ArrowRight className="h-3 w-3 flex-shrink-0 text-muted-foreground" />
                      {fmtTripDateTime(event.trip_end_mt)}
                    </span>
                  }
                />
              )}
              {event.pickup_location && (
                <DetailLine
                  icon={<ArrowUpFromLine className="mt-0.5 h-3 w-3 flex-shrink-0 text-rose-600" />}
                  label="Pick Up"
                  value={event.pickup_location}
                />
              )}
              {event.dropoff_location && (
                <DetailLine
                  icon={<ArrowDownToLine className="mt-0.5 h-3 w-3 flex-shrink-0 text-emerald-600" />}
                  label="Drop Off"
                  value={event.dropoff_location}
                />
              )}
              {/* Generic location (non-trip events: e.g. cleaning's own scheduled location, repair shop) — only when no trip endpoints shown */}
              {event.location && !event.pickup_location && !event.dropoff_location && (
                <DetailLine
                  className="sm:col-span-2"
                  icon={<MapPin className="mt-0.5 h-3 w-3 flex-shrink-0 text-muted-foreground" />}
                  label="Location"
                  value={event.location}
                />
              )}
            </div>
          )}

          {(event.detail || event.notes) && (
            <div className="space-y-0.5 text-xs text-muted-foreground">
              {event.detail && <div className="break-words italic">{event.detail}</div>}
              {event.notes && <div className="break-words">{event.notes}</div>}
            </div>
          )}

          {(event.is_carryover || showActualCompletedDate) && (
            <div
              className="flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-950"
              onClick={(e) => e.stopPropagation()}
              onDragStart={(e) => e.stopPropagation()}
            >
              <span className="font-medium">Supposed:</span>
              <span>{formatDateCompact(event.scheduled_day ?? date)}</span>
              {showCompletionDatePicker ? (
                <>
                  <span className="font-medium">Actually done:</span>
                  <input
                    type="date"
                    value={completionDate}
                    onChange={(e) => e.target.value && setCompletionDate(e.target.value)}
                    aria-label="Actual completion date"
                    className="h-11 min-w-0 max-w-full rounded border border-amber-300 bg-white px-2 text-base text-foreground sm:h-8 sm:text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="h-11 gap-1 bg-green-700 px-3 text-sm text-white hover:bg-green-800 sm:h-8 sm:text-xs"
                    onClick={() => onStatusChange(event.type, event.id, "completed", completionDate)}
                  >
                    <CheckCircle className="h-3 w-3" />
                    Complete
                  </Button>
                </>
              ) : showActualCompletedDate ? (
                <>
                  <span className="font-medium">Done:</span>
                  <span>{formatDateCompact(event.completed_day!)}</span>
                </>
              ) : null}
            </div>
          )}

          {/* Photos from the underlying inspection/maintenance record — lets the
              morning-meeting review "back-track" what was actually done that day. */}
          {event.photos && event.photos.length > 0 && (
            <div onClick={(e) => e.stopPropagation()} onDragStart={(e) => e.stopPropagation()}>
              <PhotoUpload
                photos={event.photos}
                onPhotosChange={() => {}}
                entityType={event.type === "maintenance" ? "maintenance" : "inspection"}
                disabled
                compact
              />
            </div>
          )}

          {/* Controls footer — every editable field on one separated row */}
          {(canEditAssignee || canEditDriver) && (
            <div
              className="mt-auto grid min-w-0 grid-cols-1 gap-3 border-t border-border/60 pt-3 sm:flex sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-2 sm:pt-2"
              onClick={(e) => e.stopPropagation()}
              onDragStart={(e) => e.stopPropagation()}
            >
              {canEditAssignee && (
                <label className="flex w-full min-w-0 flex-col gap-1.5 sm:w-auto sm:flex-row sm:items-center">
                  <span className="text-xs text-muted-foreground md:text-xs">Assignee</span>
                  <div className="min-w-0 sm:w-36">
                    <EmployeeSelectCombobox
                      value={event.assigned_to ?? ""}
                      onChange={() => {}}
                      onSelectEmployee={(emp) => {
                        if (emp) onAssign(event, emp.employee_aid, [emp.employee_first_name, emp.employee_last_name].filter(Boolean).join(" ").trim() || `Employee #${emp.employee_aid}`);
                        else onUnassign(event);
                      }}
                      placeholder="Unassigned"
                    />
                  </div>
                </label>
              )}
              {canEditDriver && <TaskDriverSelect value={event.driver_assigned_to_id} assignmentType={event.driver_assignment_type} onChange={(mode, id, name) => onDriverChange(event, mode, id, name)} />}
              {event.type === "cleaning" && event.status !== "completed" && showAlreadyCleanBy && (
                <div className="flex w-full min-w-0 flex-wrap items-center gap-1.5">
                  <span className="w-full text-xs text-muted-foreground sm:w-auto md:text-xs">Completed by:</span>
                  <div className="min-w-0 flex-1 sm:w-36 sm:flex-none">
                    <EmployeeSelectCombobox
                      value={event.assigned_to ?? ""}
                      onChange={() => {}}
                      onSelectEmployee={(emp) => {
                        if (!emp) return;
                        const fullname = [emp.employee_first_name, emp.employee_last_name].filter(Boolean).join(" ").trim() || `Employee #${emp.employee_aid}`;
                        onAssign(event, emp.employee_aid, fullname);
                        onStatusChange(event.type, event.id, "completed");
                        setShowAlreadyCleanBy(false);
                      }}
                      placeholder="Select employee"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
          <ScheduleBookingLinks event={event} />
        </div>
      </div>

      {/* Vehicle photo — a real column, so it never overlaps the details or the
          delete button and the card height follows its content. */}
      <CarScheduleImage
        carPhoto={event.car_photo}
        carName={event.car_name}
        className="my-2 mr-2 hidden w-36 self-stretch md:block lg:w-44"
        fit="contain"
      />
    </div>
  );
}

// ─── Employee section ─────────────────────────────────────────────────────────

interface EmpInfo {
  fullname: string;
  // An employee can have more than one shift on the same day.
  shifts: { start: string; end: string }[];
}

function EmployeeSection({
  empKey,
  emp,
  events,
  date,
  onAssign,
  onStatusChange,
  onAssignEvent,
  onUnassignEvent,
  onDriverChange,
  onDelete,
  isAdmin,
}: {
  empKey: string;
  emp: EmpInfo;
  events: DayEvent[];
  date: string;
  onAssign: (payload: DragPayload, employeeId: number, fullname: string) => void;
  onStatusChange: (type: DayEventType, id: number, status: string, completedDate?: string) => void;
  onAssignEvent: (event: DayEvent, employeeId: number, fullname: string) => void;
  onUnassignEvent: (event: DayEvent) => void;
  onDriverChange: (
    event: DayEvent,
    assignmentType: TaskDriverMode,
    employeeId?: number | null,
    fullname?: string | null,
  ) => void;
  onDelete: (event: DayEvent) => void;
  isAdmin: boolean;
}) {
  const sorted = [...events].sort(compareScheduleTasks);
  const [dragOver, setDragOver] = useState(false);

  // Only employees identified by a real employee_id can receive assignments.
  const employeeId = empKey.startsWith("id:") ? Number(empKey.slice(3)) : null;

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    if (employeeId == null) return;
    const payload = readDragData(e);
    if (payload) onAssign(payload, employeeId, emp.fullname);
  }

  return (
    <div
      onDragOver={(e) => {
        if (employeeId == null) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      className={`overflow-hidden rounded-2xl border border-border/70 transition-colors sm:rounded-lg ${sorted.length === 0 ? "hidden md:block" : ""} ${
        dragOver ? "border-primary ring-2 ring-primary/40 bg-primary/5" : "border-border"
      }`}
    >
      {/* Employee header */}
      <div className="flex items-center gap-2 border-b border-border/60 bg-muted/30 px-3 py-2.5 sm:gap-3 sm:bg-muted">
        <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
          <User className="w-3.5 h-3.5 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-foreground">{emp.fullname}</div>
          {emp.shifts.length > 0 ? (
            <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-1 gap-y-0.5 sm:text-xs">
              <Clock className="w-3 h-3" />
              <span>Shift{emp.shifts.length > 1 ? "s" : ""}:</span>
              {emp.shifts.map((sh, i) => (
                <span key={`${sh.start}-${sh.end}-${i}`}>
                  {fmt12(sh.start)} – {fmt12(sh.end)}{i < emp.shifts.length - 1 ? "," : ""}
                </span>
              ))}
            </div>
          ) : (
            <div className="text-xs text-muted-foreground italic sm:text-xs">No shift on record</div>
          )}
        </div>
        <Badge variant="outline" className="ml-auto text-xs">
          {events.length} task{events.length !== 1 ? "s" : ""}
        </Badge>
      </div>

      {/* Event list */}
      <div className="space-y-2 bg-muted/15 p-2 sm:space-y-1.5 sm:bg-background">
        {sorted.length === 0 ? (
          <div className="text-xs text-muted-foreground text-center py-3 italic">No tasks scheduled</div>
        ) : (
          sorted.map((e) => (
            <EventCard
              key={`${e.type}-${e.id}`}
              event={e}
              date={date}
              onStatusChange={onStatusChange}
              onAssign={onAssignEvent}
              onUnassign={onUnassignEvent}
              onDriverChange={onDriverChange}
              onDelete={onDelete}
              isAdmin={isAdmin}
            />
          ))
        )}
      </div>
    </div>
  );
}

/** An unfinished drop-off, pick-up or cleaning tied to a Turo reservation. */
function openTuroTripWork(event: DayEvent): boolean {
  return !event.trip_cancelled && /^turo:[1-9]\d*$/.test(event.bookingKey || '') && String(event.status || '').toLowerCase() !== 'completed'
    && ['delivery', 'pickup', 'cleaning', 'airport', 'trip_start', 'trip_end'].includes(event.type);
}

export function DayScheduleTab() {
  const activeTz = useTimezone();
  const [clockNow, setClockNow] = useState(Date.now);
  useEffect(() => { const timer = window.setInterval(() => setClockNow(Date.now()), 30_000); return () => window.clearInterval(timer); }, []);
  const search = useSearch();
  const [,navigate]=useLocation();
  const fleetFilter=useOperationsFleet();
  const resetLocation=useResetOperationLocationFilter();
  const [restoredPickup,setRestoredPickup]=useState<{id:number;bookingKey:string;date:string}|null>(null);
  const restoredScroll=useRef<string|null>(null);
  const selectedBooking = dayScheduleBookingKey(search);
  const requestedDate = validScheduleDate(new URLSearchParams(search).get("date"));
  const requestedLink = useRef<string | null>(null);
  const scrolledLink = useRef<string | null>(null);
  // Lazy-initialized once at mount, using whatever timezone is resolved at
  // that instant (falls back to Mountain Time if /api/auth/me hasn't loaded
  // yet — see useTimezone()'s doc comment). Deliberately NOT re-derived if
  // the timezone resolves differently a moment later: once the user has
  // navigated (e.g. to yesterday), silently jumping "today" out from under
  // them would be more surprising than a one-time stale seed. The "Today"
  // button (below) always uses the current activeTz, so it self-corrects.
  const [date, setDate] = useState(() => {
    return requestedDate ?? mtTodayKey(activeTz);
  });
  const locationFilter = useOperationLocationFilter();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [unassignOver, setUnassignOver] = useState(false);
  const [showAllUnassigned, setShowAllUnassigned] = useState(true);
  const [unassignedSearch, setUnassignedSearch] = useState("");
  const [fuelReturn, setFuelReturn] = useState<DayEvent | null>(null);
  const [parkingTask, setParkingTask] = useState<{ event: DayEvent; status: string; completedDate?: string } | null>(null);
  // A manual choice overrides the role-based default for this account/view only.
  const [categorySelection, setCategorySelection] = useState<{identity: string; categories: Set<string>} | null>(null);
  const [viewMode, setViewMode] = useState<"employee" | "timeline">("timeline");
  const [showAddEntry, setShowAddEntry] = useState(false);
  const [entryType, setEntryType] = useState<"refuel" | "custom">("refuel");
  const [entryCarName, setEntryCarName] = useState("");
  // Seed from the active timezone's wall clock, not the browser's — `date`
  // (the day being browsed) is now in that same zone, and the two must stay
  // paired: combining a day key from one zone with a time from another at
  // submit is exactly the day-shift bug this form was originally fixed for.
  const [entryTime, setEntryTime] = useState(() =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: activeTz,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date()),
  );
  const [entryNotes, setEntryNotes] = useState("");
  const [entryEmployee, setEntryEmployee] = useState<{ id: number | null; name: string }>({ id: null, name: "" });
  const { data: authData } = useQuery<{ user?: { id?: number; viewAsEmployee?: { employeeId: number }; viewAsCoHost?: { coHostId: number }; viewAsClient?: { clientId: number }; isAdmin?: boolean; isCoHost?: boolean; isEmployee?: boolean; isSuperAdmin?: boolean; impersonatorIsAdmin?: boolean } }>({
    queryKey: ["/api/auth/me"],
    queryFn: authMeQueryFn,
    refetchOnMount: "always",
  });
  const canBulkCompleteOldTasks = authData?.user?.isAdmin === true && !authData?.user?.viewAsEmployee && !authData?.user?.viewAsCoHost && !authData?.user?.viewAsClient;
  const canForceUpdate = canBulkCompleteOldTasks && authData?.user?.isCoHost !== true;
  const managerAccess = useChartManagementAccess();
  const canEditTaskNotes = !authData?.user?.viewAsClient && !authData?.user?.viewAsCoHost && (canBulkCompleteOldTasks || managerAccess.data?.canManage === true);
  const isAdmin = authData?.user?.isAdmin === true || authData?.user?.impersonatorIsAdmin === true || authData?.user?.isEmployee === true;
  const preferenceKey = ["/api/me/preferences/day-schedule", authData?.user?.id, authData?.user?.viewAsEmployee?.employeeId, authData?.user?.viewAsCoHost?.coHostId, authData?.user?.viewAsClient?.clientId, authData?.user?.isAdmin, authData?.user?.isEmployee];
  const categoryIdentity = JSON.stringify(preferenceKey);
  const schedulePreference = useQuery<{ myTasksFirst: boolean; employeeId: number | null; defaultTaskCategories?: string[] }>({
    queryKey: preferenceKey,
    enabled: !!authData?.user?.id,
    queryFn: async () => {
      const response = await fetch(buildApiUrl("/api/me/preferences/day-schedule"), { credentials: "include" });
      if (!response.ok) throw new Error("Could not load your schedule preference.");
      return response.json();
    },
  });
  const activeCategories = categorySelection?.identity === categoryIdentity ? categorySelection.categories :
    new Set(schedulePreference.data?.defaultTaskCategories ?? ['Pick Up', 'Drop Off']);
  function setActiveCategories(value: Set<string> | ((previous: Set<string>) => Set<string>)) {
    setCategorySelection(previous => {
      const current = previous?.identity === categoryIdentity ? previous.categories : activeCategories;
      return {identity: categoryIdentity, categories: typeof value === 'function' ? value(current) : value};
    });
  }
  const saveSchedulePreference = useMutation({
    mutationFn: async (enabled: boolean) => {
      const response = await fetch(buildApiUrl("/api/me/preferences/day-schedule"), {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ myTasksFirst: enabled }),
      });
      if (!response.ok) throw new Error("Your schedule preference could not be saved. Please retry.");
      return response.json() as Promise<{ myTasksFirst: boolean }>;
    },
    onSuccess: result => queryClient.setQueryData(preferenceKey, (previous: typeof schedulePreference.data) => ({ ...previous, ...result })),
    onError: (error: Error) => toast({ variant: "destructive", title: "Setting not saved", description: error.message }),
  });
  const myTasksFirst = saveSchedulePreference.isPending ? saveSchedulePreference.variables : schedulePreference.data?.myTasksFirst ?? true;

  const bookingContextQuery = useQuery<{ event: FleetCalendarEvent; timezone: string }>({
    queryKey: ["/api/internal-calendar/bookings", selectedBooking, activeTz],
    enabled: Boolean(selectedBooking),
    queryFn: async () => {
      const res = await fetch(buildApiUrl(`/api/internal-calendar/bookings/${encodeURIComponent(selectedBooking!)}?${new URLSearchParams({ timezone: activeTz })}`), { credentials: "include" });
      if (!res.ok) throw new Error(res.status === 404 ? "Booking not found or unavailable for this account." : "Booking details could not be loaded.");
      const result = await res.json();
      if (!result.event || result.event.bookingKey !== selectedBooking) throw new Error("Booking details did not match the selected booking.");
      return result;
    },
    staleTime: 30 * 1000,
    retry: false,
  });
  const linkedBooking = bookingContextQuery.data?.event;

  useEffect(() => {
    // Apply each incoming link once. Background refreshes must not undo a
    // worker's manual date navigation after opening the booking.
    const requestKey = `${selectedBooking ?? ""}|${requestedDate ?? ""}|${activeTz}`;
    if (requestedLink.current === requestKey) return;
    const resolvedDate = linkedScheduleDate(requestedDate, linkedBooking?.start ?? null, activeTz);
    if (resolvedDate) {
      setDate(resolvedDate);
      requestedLink.current = requestKey;
    } else if (!selectedBooking || linkedBooking) {
      requestedLink.current = requestKey;
    }
  }, [selectedBooking, requestedDate, activeTz, linkedBooking]);

  function toggleCategoryFilter(category: string) {
    setActiveCategories((prev) => {
      const next = new Set(prev);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  }

  const { data, isLoading, error } = useQuery<DayScheduleResult>({
    queryKey: ["/api/operations/day-schedule", date],
    queryFn: async () => {
      const res = await fetch(buildApiUrl(`/api/operations/day-schedule?date=${date}`), {
        credentials: "include",
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    refetchInterval: DAY_SCHEDULE_REFRESH_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 30 * 1000,
  });
  const dayScheduleQueryKey = ["/api/operations/day-schedule", date] as const;
  const forceUpdate = useMutation({
    mutationFn: async (scheduleDate: string) => {
      const response = await fetch(buildApiUrl('/api/operations/day-schedule/force-update'), {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: scheduleDate }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'The schedule could not be updated. Please retry.');
      if (!result.success || result.schedule?.date !== scheduleDate || !Array.isArray(result.schedule?.events)) {
        throw new Error('The schedule update could not be confirmed. Please retry.');
      }
      const warnings = Array.isArray(result.warnings) ? result.warnings.filter((warning: unknown): warning is string => typeof warning === 'string') : [];
      return { schedule: result.schedule as DayScheduleResult, warnings };
    },
    onSuccess: async ({ schedule, warnings }) => {
      // An older background request must not overwrite the force-sync result.
      await queryClient.cancelQueries({ queryKey: ['/api/operations/day-schedule'] });
      queryClient.setQueryData(['/api/operations/day-schedule', schedule.date], schedule);
      // If the admin navigated to another date while syncing, refresh that day too.
      await queryClient.invalidateQueries({ queryKey: ['/api/operations/day-schedule'], predicate: query => query.queryKey[1] !== schedule.date });
      void queryClient.invalidateQueries({ queryKey: ['/api/turo-trips'] });
      void queryClient.invalidateQueries({ queryKey: ['/api/internal-calendar/events'] });
      // The schedule is rebuilt even when part of the email import failed; say what was missed.
      toast(warnings.length
        ? { title: 'Schedule updated, with a warning', description: warnings.join(' '), duration: 15000 }
        : { title: 'Schedule updated', description: 'Turo email sync and task reconciliation completed.' });
    },
  });

  // Drag-and-drop assign / unassign. employeeId === null means unassign.
  const assignMutation = useMutation({
    mutationFn: async (body: {
      type: DayEventType;
      eventId: number;
      employeeId: number | null;
      fullname: string | null;
    }) => {
      const res = await fetch(buildApiUrl(`/api/operations/day-schedule/assign`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to update assignment");
      }
      return res.json();
    },
    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: dayScheduleQueryKey });
      const previous = queryClient.getQueryData<DayScheduleResult>(dayScheduleQueryKey);
      queryClient.setQueryData<DayScheduleResult>(dayScheduleQueryKey, (current) =>
        updateDayScheduleEvent(current, vars.type, vars.eventId, (event) => ({
          ...event,
          assigned_to: vars.fullname,
          assigned_to_id: vars.employeeId,
        })),
      );
      return { previous };
    },
    onSuccess: (_d, vars) => {
      queryClient.invalidateQueries({ queryKey: dayScheduleQueryKey, exact: true, refetchType: "active" });
      toast({ title: vars.employeeId == null ? "Moved to Needs Assignment" : `Assigned to ${vars.fullname}` });
    },
    onError: (e: Error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(dayScheduleQueryKey, context.previous);
      toast({ variant: "destructive", title: "Couldn't reassign", description: e.message });
    },
  });

  function assignTo(payload: DragPayload, employeeId: number, fullname: string) {
    assignMutation.mutate({ type: payload.type, eventId: payload.id, employeeId, fullname });
  }
  function unassign(payload: DragPayload) {
    assignMutation.mutate({ type: payload.type, eventId: payload.id, employeeId: null, fullname: null });
  }
  // Same assign/unassign mutation, but driven by the on-card employee picker
  // (image 7's "users must be able to change the assigned employees") rather
  // than drag-and-drop.
  function assignEventTo(event: DayEvent, employeeId: number, fullname: string) {
    assignMutation.mutate({ type: event.type, eventId: event.id, employeeId, fullname });
  }
  function unassignEvent(event: DayEvent) {
    assignMutation.mutate({ type: event.type, eventId: event.id, employeeId: null, fullname: null });
  }

  const driverMutation = useMutation({
    mutationFn: async (body: {
      type: DayEventType;
      eventId: number;
      assignmentType: TaskDriverMode;
      employeeId?: number | null;
      fullname?: string | null;
    }) => {
      const res = await fetch(buildApiUrl(`/api/operations/day-schedule/driver`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ ...body, date }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to update driver");
      }
      return res.json();
    },
    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: dayScheduleQueryKey });
      const previous = queryClient.getQueryData<DayScheduleResult>(dayScheduleQueryKey);
      queryClient.setQueryData<DayScheduleResult>(dayScheduleQueryKey, (current) =>
        updateDayScheduleEvent(current, vars.type, vars.eventId, (event) => ({
          ...event,
          driver_assignment_type: vars.assignmentType,
          driver_assigned_to: vars.assignmentType === "employee" ? vars.fullname ?? null : null,
          driver_assigned_to_id: vars.assignmentType === "employee" ? vars.employeeId ?? null : null,
        })),
      );
      return { previous };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: dayScheduleQueryKey, exact: true, refetchType: "active" });
    },
    onError: (e: Error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(dayScheduleQueryKey, context.previous);
      toast({ variant: "destructive", title: "Couldn't update driver", description: e.message });
    },
  });

  function handleDriverChange(
    event: DayEvent,
    assignmentType: TaskDriverMode,
    employeeId: number | null = null,
    fullname: string | null = null,
  ) {
    driverMutation.mutate({ type: event.type, eventId: event.id, assignmentType, employeeId, fullname });
  }

  const addEntryMutation = useMutation({
    mutationFn: async () => {
      // `date` is a day key in the viewer's active timezone and `entryTime` a
      // wall time in that same zone, so the pair has to be interpreted as
      // that zone — letting `new Date()` parse it applied the *browser's*
      // offset instead, which filed a Manila user's entry under the previous
      // day (the original bug this form was fixed for).
      const scheduledAt = mtLocalInputToUtcIso(`${date}T${entryTime || "09:00"}`, activeTz);
      if (!scheduledAt) throw new Error("Pick a valid date and time");
      const res = await fetch(buildApiUrl(`/api/operations/day-schedule/entry`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          entryType,
          carName: entryCarName,
          scheduledAt,
          notes: entryNotes,
          employeeId: entryEmployee.id,
          fullname: entryEmployee.name,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to add entry");
      }
      return res.json();
    },
    onSuccess: (result) => {
      queryClient.setQueryData<DayScheduleResult>(dayScheduleQueryKey, (current) => {
        if (!current) return current;
        const event: DayEvent = {
          id: Number(result?.id ?? Date.now()),
          type: entryType,
          category: taskTypeLabel(entryType),
          car_name: entryCarName.trim(),
          plate: null,
          guest_name: null,
          assigned_to: entryEmployee.name || null,
          assigned_to_id: entryEmployee.id,
          start_time: entryTime || "09:00",
          end_time: null,
          location: null,
          status: "new",
          notes: entryNotes.trim() ? `Manual Day Schedule entry: ${entryNotes.trim()}` : "Manual Day Schedule entry",
          detail: null,
          reservation_id: null,
          extras: null,
          trip_start: null,
          trip_end: null,
          trip_start_mt: null,
          trip_end_mt: null,
          pickup_location: null,
          dropoff_location: null,
          photos: null,
          car_photo: null,
          location_tag: null,
          duration_minutes: null,
          scheduled_day: date,
          completed_day: null,
          is_carryover: false,
          driver_assignment_type: null,
          driver_assigned_to: null,
          driver_assigned_to_id: null,
        };
        return { ...current, events: [...current.events, event] };
      });
      queryClient.invalidateQueries({ queryKey: dayScheduleQueryKey, exact: true, refetchType: "active" });
      setShowAddEntry(false);
      setEntryCarName("");
      setEntryNotes("");
      setEntryEmployee({ id: null, name: "" });
      toast({ title: "Entry added" });
    },
    onError: (e: Error) => toast({ variant: "destructive", title: "Couldn't add entry", description: e.message }),
  });

  const statusMutation = useMutation({
    mutationFn: async ({ type, id, status, completedDate, airportParkingSubmissionId }: { type: DayEventType; id: number; status: string; completedDate?: string; airportParkingSubmissionId?: number }) => {
      const endpoint = statusEndpointFor(type, id);
      if (!endpoint) throw new Error("Cannot update status for this event type");
      const res = await fetch(buildApiUrl(endpoint.url), {
        method: endpoint.method,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status, ...(["owner_pickup", "owner_dropoff", "owner_cleaning", "block_off"].includes(type) ? { type, eventId: id } : {}), ...(completedDate ? { completedDate } : {}), ...(airportParkingSubmissionId ? { airportParkingSubmissionId } : {}) }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to update status");
      }
      return res.json();
    },
    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: dayScheduleQueryKey });
      const previous = queryClient.getQueryData<DayScheduleResult>(dayScheduleQueryKey);
      queryClient.setQueryData<DayScheduleResult>(dayScheduleQueryKey, (current) =>
        updateDayScheduleEvent(current, vars.type, vars.id, (event) => ({
          ...event,
          status: vars.status,
          completed_day: vars.status === "new" ? null : vars.completedDate ?? event.completed_day,
        })),
      );
      return { previous };
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: dayScheduleQueryKey, exact: true, refetchType: "active" });
      if (["block_off", "owner_pickup", "owner_cleaning", "owner_dropoff"].includes(vars.type)) {
        queryClient.invalidateQueries({ queryKey: ["/api/turo-trips/calendar"] });
      }
    },
    onError: (e: Error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(dayScheduleQueryKey, context.previous);
      toast({ variant: "destructive", title: "Couldn't update status", description: e.message });
    },
  });

  function handleStatusChange(type: DayEventType, id: number, status: string, completedDate?: string) {
    const event = data?.events.find((e) => e.id === id && e.type === type);
    if (event && status === "completed" && !event.airport_parking_required && needsTaskDriver(event) && !hasTaskDriver(event)) {
      toast({ variant: "destructive", title: "Driver required", description: "Select a driver before completing this task." });
      return;
    }
    if (event?.airport_parking_required && status === "completed") {
      setParkingTask({ event, status, completedDate });
      return;
    }
    statusMutation.mutate({ type, id, status, completedDate });
  }

  async function saveTaskNote(event: DayEvent, note: string) {
    const response = await fetch(buildApiUrl('/api/operations/day-schedule/task-note'), {
      method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: event.type, eventId: event.id, date, note, expectedNote: event.carryover_note ?? null }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'The task note could not be saved.');
    queryClient.setQueryData<DayScheduleResult>(dayScheduleQueryKey, current => current ? {
      ...current, events: current.events.map(row => row.id === event.id && (row.type === event.type || (row.type === 'task_driver' || OPERATION_TASK_TYPES.includes(row.type)) && (event.type === 'task_driver' || OPERATION_TASK_TYPES.includes(event.type)) || ['maintenance', 'maintenance_driver'].includes(row.type) && ['maintenance', 'maintenance_driver'].includes(event.type))
        ? { ...row, carryover_note: result.note } : row),
    } : current);
    // The saved note is already on the card (above). Waiting here for the whole schedule to
    // reload kept the button on "Saving…" for seconds after the note had been saved.
    void queryClient.invalidateQueries({ queryKey: dayScheduleQueryKey, exact: true });
  }

  const deleteMutation = useMutation({
    mutationFn: async (event: DayEvent) => {
      const res = await fetch(buildApiUrl(`/api/operations/day-schedule/event`), {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ type: event.type, eventId: event.id }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to delete task");
      }
      return res.json();
    },
    onMutate: async (event) => {
      await queryClient.cancelQueries({ queryKey: dayScheduleQueryKey });
      const previous = queryClient.getQueryData<DayScheduleResult>(dayScheduleQueryKey);
      queryClient.setQueryData<DayScheduleResult>(dayScheduleQueryKey, (current) =>
        removeDayScheduleEvent(current, event),
      );
      return { previous };
    },
    onSuccess: (_data, event) => {
      // An owner rental's task is the rental itself: deleting it also removes its other tasks (the pick-up, the return
      // and the cleaning can be on other days) and its entry on the block-off list and the calendars.
      if (isOwnerRentalTask(event.type)) refreshOwnerRentalViews(queryClient);
      else queryClient.invalidateQueries({ queryKey: dayScheduleQueryKey, exact: true, refetchType: "active" });
      toast({ title: "Task deleted" });
    },
    onError: (e: Error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(dayScheduleQueryKey, context.previous);
      toast({ variant: "destructive", title: "Couldn't delete task", description: e.message });
    },
  });

  function handleDelete(event: DayEvent) {
    // An owner rental's pick-up, cleaning and return are one record: deleting any one card deletes the rental.
    const ownerRental = ["block_off", "owner_pickup", "owner_cleaning", "owner_dropoff"].includes(event.type);
    const question = ownerRental
      ? `Delete the whole owner rental${event.car_name ? ` for ${event.car_name}` : ""}?\n\nThis removes its pick-up, cleaning and return from the schedule and takes the rental off the calendar, including Google Calendar. To change a time, edit the rental instead.`
      : `Delete this ${event.category} task${event.car_name ? ` for ${event.car_name}` : ""}?`;
    if (!window.confirm(question)) return;
    deleteMutation.mutate(event);
  }

  const fleetMatched = useOperationFleetRows(data?.events ?? []);
  // Open Turo trip work is real work today even when its car's fleet status is
  // behind (reservation 62485497's Yukon XL BP55PW is car #1020, not marked
  // active), so the default Active view keeps it instead of hiding the pick-up.
  const fleetEvents = useMemo(() => {
    if (fleetFilter.fleet !== 'active') return fleetMatched;
    const kept = new Set(fleetMatched);
    return (data?.events ?? []).filter(event => kept.has(event) || openTuroTripWork(event));
  }, [fleetMatched, data?.events, fleetFilter.fleet]);
  const allEvents = fleetEvents.filter((event) =>
    operationLocationMatches(locationFilter, [
      event.location_tag,
      event.pickup_location,
      event.dropoff_location,
      event.location,
      event.car_name,
      event.plate,
    ]),
  );
  // Category counts for the summary badges/legend are always computed from
  // the FULL unfiltered list, so a user can see (and toggle back on) every
  // category's total even while other categories are filtered out.
  const events = activeCategories.size === 0
    ? allEvents
    : allEvents.filter((e) => activeCategories.has(scheduleTaskLabel(e)));
  useEffect(()=>{
    if(!restoredPickup||restoredPickup.date!==date)return;
    const key=`${restoredPickup.bookingKey}:${restoredPickup.id}:${date}`;
    if(restoredScroll.current===key)return;
    const card=document.querySelector<HTMLElement>(`[data-day-schedule-card][data-event-id="${restoredPickup.id}"][data-task-type="pickup"][data-booking-key="${restoredPickup.bookingKey}"]`);
    if(!card?.getClientRects().length)return;
    card.scrollIntoView({block:'center',behavior:'auto'});card.focus({preventScroll:true});restoredScroll.current=key;
  },[restoredPickup,date,data,viewMode,locationFilter,fleetFilter.fleet,activeCategories]);
  const shifts = data?.work_shifts ?? [];
  const matchingBookingEvents = (data?.events ?? []).filter((event) => event.bookingKey === selectedBooking);
  const visibleBookingEvents = events.filter((event) => event.bookingKey === selectedBooking);
  useEffect(() => {
    if (!selectedBooking || isLoading || !data || data.date !== date) return;
    const scrollKey = `${selectedBooking}|${date}|${viewMode}`;
    if (scrolledLink.current === scrollKey) return;
    const target = [...document.querySelectorAll<HTMLElement>("[data-booking-selected]")]
      .find((element) => element.dataset.bookingKey === selectedBooking && element.getClientRects().length > 0);
    if (target) {
      target.scrollIntoView({ block: "nearest", behavior: "smooth" });
      scrolledLink.current = scrollKey;
    }
  }, [selectedBooking, date, viewMode, data, isLoading, showAllUnassigned, visibleBookingEvents.length]);

  // Build employee map from work_sched. An employee can have multiple shifts
  // in a day, so accumulate them rather than overwriting on employee_id.
  const empById = new Map<string, EmpInfo>();
  for (const s of shifts) {
    const key = `id:${s.employee_id}`;
    const existing = empById.get(key);
    const shift = { start: s.start_time.slice(0, 5), end: s.end_time.slice(0, 5) };
    if (existing) {
      existing.shifts.push(shift);
    } else {
      empById.set(key, { fullname: s.fullname, shifts: [shift] });
    }
  }

  // Group events by assignee key
  const assignedMap = new Map<string, DayEvent[]>();
  const unassigned: DayEvent[] = [];

  for (const e of events) {
    const key = assigneeKey(e);
    if (!key) { unassigned.push(e); continue; }
    if (!assignedMap.has(key)) assignedMap.set(key, []);
    assignedMap.get(key)!.push(e);
    if (!empById.has(key)) {
      empById.set(key, { fullname: e.assigned_to ?? key, shifts: [] });
    }
  }
  unassigned.sort(compareScheduleTasks);

  // Employees with a shift but no events still appear
  for (const s of shifts) {
    const key = `id:${s.employee_id}`;
    if (!assignedMap.has(key)) assignedMap.set(key, []);
  }

  // Sort: shift employees first, then alphabetically
  const sortedEmployees = [...empById.entries()].sort(([, a], [, b]) => {
    const aHas = a.shifts.length > 0, bHas = b.shifts.length > 0;
    if (aHas && !bHas) return -1;
    if (!aHas && bHas) return 1;
    return a.fullname.localeCompare(b.fullname);
  });
  // Employee IDs come from the staff record, never the unrelated login user ID.
  const myEmployeeKey = schedulePreference.data?.employeeId ? `id:${schedulePreference.data.employeeId}` : null;
  const myEvents = myTasksFirst && myEmployeeKey ? assignedMap.get(myEmployeeKey) ?? [] : [];
  const pinMyTasks = viewMode === "employee" && myEvents.length > 0;
  const unassignedFirst = viewMode === "employee" && myTasksFirst && !pinMyTasks;

  // Carryovers precede the day's time-sorted work in every task list.
  const timelineEvents = events.filter(e => !pinMyTasks || assigneeKey(e) !== myEmployeeKey)
    .sort(compareScheduleTasks);
  const searchedUnassigned = showAllUnassigned && unassignedSearch.trim()
    ? unassigned.filter((event) => [event.car_name, event.plate, event.guest_name, event.reservation_id, event.category, event.location, event.notes, event.scheduled_day].filter(Boolean).join(" ").toLowerCase().includes(unassignedSearch.trim().toLowerCase()))
    : unassigned;
  const oldNormalUnassignedCount = unassigned.filter((event) =>
    (event.type === "pickup" || event.type === "delivery" || event.type === "cleaning") &&
    !event.airport_parking_required && !needsTaskDriver(event) &&
    (event.type !== "pickup" || !!event.location?.trim()) &&
    event.scheduled_day != null &&
    event.scheduled_day < date &&
    event.status !== "completed" &&
    event.status !== "delivered"
  ).length;

  const completeOldNormalTasksMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(buildApiUrl(`/api/operations/day-schedule/complete-old-normal-tasks`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ date }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to complete old tasks");
      }
      return res.json() as Promise<{ success: boolean; completed: number }>;
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: dayScheduleQueryKey, exact: true, refetchType: "active" });
      toast({ title: "Old tasks archived", description: `${result.completed ?? 0} task${result.completed === 1 ? "" : "s"} marked completed.` });
    },
    onError: (e: Error) => {
      toast({ variant: "destructive", title: "Couldn't archive old tasks", description: e.message });
    },
  });

  function handleCompleteOldNormalTasks() {
    if (oldNormalUnassignedCount <= 0) return;
    if (!window.confirm(`Mark ${oldNormalUnassignedCount} old unassigned pick up, drop off, and cleaning task${oldNormalUnassignedCount === 1 ? "" : "s"} completed without assigning an employee?`)) return;
    completeOldNormalTasksMutation.mutate();
  }

  // Category totals for summary bar — always from the full unfiltered list.
  const categoryCounts = allEvents.reduce<Record<string, number>>((acc, e) => {
    const category = scheduleTaskLabel(e);
    acc[category] = (acc[category] ?? 0) + 1;
    return acc;
  }, {});

  // Admins only: remove a parking receipt filed on the wrong vehicle (form entry + commission chart entry) and reopen the pickup.
  const undoParkingReceipt = async (event: DayEvent) => {
    const vehicle = [event.car_name, event.plate].filter(Boolean).join(" · ") || "this pickup";
    if (!window.confirm(`Undo the airport parking receipt for ${vehicle}?\n\nThis deletes the expense form entry and its commission chart entry, and reopens the pickup so the right receipt can be submitted.`)) return;
    try {
      const response = await fetch(buildApiUrl(`/api/operations/tasks/${event.id}/airport-parking-receipt`), { method: "DELETE", credentials: "include" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "The receipt could not be undone. Please try again.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["/api/operations/day-schedule"] }),
        queryClient.invalidateQueries({ queryKey: ["/api/operations/day-schedule/driver-rankings"] }),
        queryClient.invalidateQueries({ queryKey: ["/api/operations/chart-management"] }),
      ]);
      toast({ title: "Parking receipt undone", description: body.reopened ? "The form and chart entries were deleted and the pickup is open again." : "The form and chart entries were deleted." });
    } catch (error) {
      toast({ title: "Couldn't undo the receipt", description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });
    }
  };

  return (
    <ScheduleBookingContext.Provider value={{ selectedBooking, date, now: clockNow, canRefreshTrips:canForceUpdate, canSelectSwapVehicle:!!(authData?.user?.isAdmin||authData?.user?.isEmployee)&&!authData?.user?.viewAsClient, canEditTaskNotes, saveTaskNote, canUndoParkingReceipt: canForceUpdate, undoAirportReceipt: (event) => { void undoParkingReceipt(event); }, openAirportReceipt: (event) => setParkingTask({ event, status: "completed", completedDate: event.completed_day || date }), openFuelReceipt: setFuelReturn }}>
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
    <div className="min-w-0 space-y-3 sm:space-y-4">
      {fuelReturn?.bookingKey && <TripReceiptDialog key={fuelReturn.bookingKey} kind="gas" bookingKey={fuelReturn.bookingKey} onClose={() => setFuelReturn(null)} onComplete={async () => {
        // Saved: say so now, and let the schedule and charts catch up behind it.
        void queryClient.invalidateQueries({ queryKey: ["/api/operations/day-schedule"] });
        void queryClient.invalidateQueries({ queryKey: ["/api/operations/day-schedule/driver-rankings"] });
        toast({ title: "Gas receipt submitted", description: "Refuel Run completed. Receipt saved for expense approval." });
      }} />}
      {parkingTask && <TripReceiptDialog key={parkingTask.event.id} taskId={parkingTask.event.id} scheduleDate={date} onClose={() => setParkingTask(null)} canCompleteWithoutReceipt={canForceUpdate} completedDate={parkingTask.completedDate} onCompletedWithoutReceipt={() => {
        toast({ title: "Pickup completed", description: "Completed without a parking receipt. The reason is saved on the task." });
      }} onComplete={async (submissionId) => {
        await statusMutation.mutateAsync({ type: parkingTask.event.type, id: parkingTask.event.id, status: parkingTask.status, completedDate: parkingTask.completedDate, airportParkingSubmissionId: submissionId });
        void queryClient.invalidateQueries({ queryKey: ["/api/operations/day-schedule/driver-rankings"] });
        toast({ title: "Pickup completed", description: "Parking receipt saved for expense approval." });
      }} />}
      {selectedBooking && (
        <section aria-label="Selected booking" className="space-y-2 rounded-xl border border-primary/40 bg-primary/5 p-3">
          {bookingContextQuery.isLoading ? <p className="text-sm" role="status">Loading selected booking…</p> : bookingContextQuery.isError ? (
            <div className="flex flex-wrap items-center gap-2"><p className="text-sm text-destructive" role="alert">{bookingContextQuery.error.message}</p><Button size="sm" variant="outline" onClick={() => bookingContextQuery.refetch()}>Retry booking details</Button></div>
          ) : linkedBooking ? (
            <>
              <p className="text-sm font-semibold">{linkedBooking.title} · {linkedBooking.carName}</p>
              <p className="text-xs text-muted-foreground">{linkedBooking.reservationId ? `Reservation ${linkedBooking.reservationId} · ` : ""}{linkedBooking.status.replace(/_/g, " ")}</p>
              {linkedBooking.cancelled ? <p className="text-sm">Cancelled booking — shown for reference. No cancelled work is added to this schedule.</p> : matchingBookingEvents.length === 0 && !isLoading ? <p className="text-sm">No linked operational tasks on this day. The booking remains available in the internal calendar.</p> : null}
              {matchingBookingEvents.length > visibleBookingEvents.length && <p className="text-sm">Some linked tasks are hidden by the current task-type or location filters.</p>}
            </>
          ) : null}
          <BookingNavigation bookingKey={selectedBooking} currentView="day-schedule" date={date} />
        </section>
      )}
      {/* Date nav */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 rounded-2xl border border-border/70 bg-card p-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3 sm:rounded-xl sm:p-3">
        <div className="col-span-2 grid grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-2 sm:flex sm:gap-3">
        <Button aria-label="Previous day" variant="outline" size="sm" className="h-11 w-11 p-0 sm:h-9 sm:w-9" onClick={() => setDate((d) => shiftDate(d, -1))}>
          <ChevronLeft className="w-4 h-4" />
        </Button>
        <div className="relative flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-lg focus-within:ring-2 focus-within:ring-ring sm:min-h-0 sm:justify-start">
          <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="truncate text-sm font-semibold" aria-live="polite">{formatDisplayDate(date)}</span>
          <input
            type="date"
            aria-label="Schedule date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* The native input remains available in browsers without showPicker support. */ } }}
            className="absolute inset-0 h-11 w-full min-w-0 cursor-pointer text-base opacity-0 sm:static sm:h-9 sm:w-auto sm:rounded-md sm:border sm:border-border sm:bg-background sm:px-2 sm:text-sm sm:text-foreground sm:opacity-100"
          />
        </div>
        <Button aria-label="Next day" variant="outline" size="sm" className="h-11 w-11 p-0 sm:h-9 sm:w-9" onClick={() => setDate((d) => shiftDate(d, 1))}>
          <ChevronRight className="w-4 h-4" />
        </Button>
        </div>
        <div className="flex min-w-0 gap-1.5 sm:gap-2">
        <Button variant="outline" size="sm" className="h-11 px-2.5 text-xs sm:h-9 sm:text-sm" onClick={() => setDate(mtTodayKey(activeTz))}>
          Today
        </Button>
        <Button variant="default" size="sm" className="h-11 px-2.5 text-xs sm:h-9 sm:text-sm" aria-expanded={showAddEntry} aria-controls="day-schedule-add-entry" onClick={() => setShowAddEntry((v) => !v)}>
          <Plus className="hidden h-4 w-4 sm:block" />
          <span className="sm:hidden">Add</span><span className="hidden sm:inline">Add Entry</span>
        </Button>
        {canForceUpdate && <Button type="button" variant="outline" size="sm" className="h-11 px-2.5 text-xs sm:h-9 sm:text-sm" disabled={forceUpdate.isPending} onClick={() => forceUpdate.mutate(date)}>
          <RefreshCw aria-hidden="true" className={`mr-1 h-4 w-4 ${forceUpdate.isPending ? 'animate-spin' : ''}`} />
          {forceUpdate.isPending ? 'Updating…' : 'Force update'}
        </Button>}
        </div>

        {/* Timeline opens by default; employees can switch to grouped tasks. */}
        <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-border bg-muted/40 sm:ml-auto sm:inline-flex" aria-label="Schedule view">
          <button
            type="button"
            onClick={() => setViewMode("employee")}
            aria-pressed={viewMode === "employee"}
            className={`inline-flex h-11 items-center justify-center gap-1.5 px-1.5 py-1.5 text-xs font-medium transition-colors sm:h-9 sm:px-2.5 ${
              viewMode === "employee" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:bg-muted"
            }`}
          >
            <Rows3 className="hidden h-3.5 w-3.5 sm:block" /> <span className="sm:hidden">Employees</span><span className="hidden sm:inline">By Employee</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("timeline")}
            aria-pressed={viewMode === "timeline"}
            className={`inline-flex h-11 items-center justify-center gap-1.5 border-l border-border px-1.5 py-1.5 text-xs font-medium transition-colors sm:h-9 sm:px-2.5 ${
              viewMode === "timeline" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:bg-muted"
            }`}
          >
            <LayoutList className="hidden h-3.5 w-3.5 sm:block" /> Timeline
          </button>
        </div>
      </div>

      {canForceUpdate&&<RestoreReservationPickup onRestored={async({schedule,tripId,taskId})=>{
        await queryClient.cancelQueries({queryKey:['/api/operations/day-schedule']});
        queryClient.setQueryData(['/api/operations/day-schedule',schedule.date],schedule);
        fleetFilter.showAllRecords();resetLocation?.();setActiveCategories(new Set());setViewMode('timeline');setUnassignedSearch('');setShowAllUnassigned(true);
        setDate(schedule.date);restoredScroll.current=null;setRestoredPickup({id:taskId,bookingKey:`turo:${tripId}`,date:schedule.date});
        const params=new URLSearchParams(search);params.set('tab','day-schedule');params.set('date',schedule.date);params.delete('booking');
        navigate(`/admin/operations?${params.toString()}`,{replace:true});
        void queryClient.invalidateQueries({queryKey:['/api/operations/day-schedule']});
        toast({title:'Pickup restored',description:`Showing the verified pickup on ${schedule.date}.`});
      }}/>}
      {forceUpdate.isError && <p role="alert" className="text-sm text-destructive">{forceUpdate.error.message}</p>}
      {schedulePreference.isError && <p role="alert" className="text-sm text-destructive">Could not load your saved schedule setting. <button className="underline" onClick={() => void schedulePreference.refetch()}>Retry</button></p>}

      {showAddEntry && (
        <div id="day-schedule-add-entry" className="border border-border rounded-xl bg-background p-3">
          <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Type</span>
              <Select value={entryType} onValueChange={(v) => setEntryType(v as "refuel" | "custom")}>
                <SelectTrigger aria-label="Entry type" className="h-11 sm:h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="refuel">Refuel Run</SelectItem>
                  <SelectItem value="custom">Custom Entry</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <label className="space-y-1 md:col-span-2">
              <span className="text-xs font-medium text-muted-foreground">Car</span>
              <input
                value={entryCarName}
                onChange={(e) => setEntryCarName(e.target.value)}
                placeholder="Car refueled or worked on"
                className="w-full h-11 rounded-md border border-border bg-background px-3 text-base sm:h-9 sm:text-sm"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Time</span>
              <input
                type="time"
                value={entryTime}
                onChange={(e) => setEntryTime(e.target.value)}
                className="w-full h-11 rounded-md border border-border bg-background px-3 text-base sm:h-9 sm:text-sm"
              />
            </label>
            <label className="space-y-1 md:col-span-2">
              <span className="text-xs font-medium text-muted-foreground">Employee</span>
              <EmployeeSelectCombobox
                value={entryEmployee.name}
                onChange={(name) => setEntryEmployee((prev) => ({ ...prev, name }))}
                onSelectEmployee={(emp) => {
                  if (!emp) {
                    setEntryEmployee({ id: null, name: "" });
                    return;
                  }
                  const fullname = [emp.employee_first_name, emp.employee_last_name].filter(Boolean).join(" ").trim() || `Employee #${emp.employee_aid}`;
                  setEntryEmployee({ id: emp.employee_aid, name: fullname });
                }}
                placeholder="Optional"
              />
            </label>
            <label className="space-y-1 md:col-span-5">
              <span className="text-xs font-medium text-muted-foreground">Notes</span>
              <input
                value={entryNotes}
                onChange={(e) => setEntryNotes(e.target.value)}
                placeholder="Details"
                className="w-full h-11 rounded-md border border-border bg-background px-3 text-base sm:h-9 sm:text-sm"
              />
            </label>
            <Button
              type="button"
              disabled={!entryCarName.trim() || addEntryMutation.isPending}
              className="h-11 sm:h-9"
              onClick={() => addEntryMutation.mutate()}
            >
              Save Entry
            </Button>
          </div>
        </div>
      )}

      {/* Summary badges — click to filter the task list down to that category;
          click again (or the same legend entry) to clear it. */}
      <div className="flex min-w-0 items-center gap-3 sm:flex-wrap">
        <label className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2 text-xs sm:text-sm">
          <input type="checkbox" className="h-4 w-4 accent-primary" checked={myTasksFirst} disabled={saveSchedulePreference.isPending || !schedulePreference.data}
            onChange={event => saveSchedulePreference.mutate(event.target.checked)} />
          My tasks first
          {saveSchedulePreference.isPending && <span className="text-xs text-muted-foreground" role="status">Saving…</span>}
        </label>
        <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0" aria-label="Filter schedule by task type">
          {Object.entries(categoryCounts).map(([cat, count]) => {
            const c = colorFor(cat);
            const active = activeCategories.has(cat);
            return (
              <button
                type="button"
                key={cat}
                onClick={() => toggleCategoryFilter(cat)}
                aria-pressed={active}
                className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer sm:min-h-8 sm:py-1 ${
                  active ? `${c.bg} ${c.text} border-transparent` : "border-border bg-card text-muted-foreground hover:bg-muted"
                }`}
                title={active ? `Click to clear the ${cat} filter` : `Click to filter by ${cat}`}
              >
                {!active && <span className={`h-2 w-2 rounded-full ${c.bg}`} />}
                {cat} <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${active ? "bg-white/20" : "bg-muted"}`}>{count}</span>
              </button>
            );
          })}
          {activeCategories.size > 0 && (
            <Button variant="ghost" size="sm" className="h-11 shrink-0 text-xs sm:h-8" onClick={() => setActiveCategories(new Set())}>
              Clear filter
            </Button>
          )}
        </div>
      </div>

      {isLoading && <div className="text-sm text-muted-foreground py-8 text-center">Loading schedule…</div>}
      {error && <div className="text-sm text-destructive py-4">Failed to load schedule.</div>}

      {!isLoading && !error && (
        <>
        {pinMyTasks && myEmployeeKey && <section aria-label="My tasks" className="space-y-2">
          <h3 className="text-sm font-semibold">My tasks</h3>
          <EmployeeSection empKey={myEmployeeKey} emp={empById.get(myEmployeeKey)!} events={myEvents} date={date}
            onAssign={assignTo} onStatusChange={handleStatusChange} onAssignEvent={assignEventTo} onUnassignEvent={unassignEvent}
            onDriverChange={handleDriverChange} onDelete={handleDelete} isAdmin={isAdmin} />
        </section>}
        <div className={`flex gap-4 flex-col ${showAllUnassigned || unassignedFirst ? "" : "lg:flex-row"} items-start`}>

          {/* Main content: grouped by employee, or a flat timeline */}
          <div className="w-full flex-1 min-w-0 space-y-3">
            {events.length === 0 ? (
              <div className="space-y-3 border border-border rounded-xl py-10 px-4 text-center text-sm text-muted-foreground bg-background">
                <p>{activeCategories.size > 0 ? "No events match the selected task types." : "No scheduled events for this day."}</p>
                {activeCategories.size > 0 && <Button variant="outline" className="h-11 sm:h-9" onClick={() => setActiveCategories(new Set())}>Clear filter</Button>}
              </div>
            ) : viewMode === "employee" ? (
              sortedEmployees.filter(([key]) => !pinMyTasks || key !== myEmployeeKey).map(([key, emp]) => (
                <EmployeeSection
                  key={key}
                  empKey={key}
                  emp={emp}
                  events={assignedMap.get(key) ?? []}
                  date={date}
                  onAssign={assignTo}
                  onStatusChange={handleStatusChange}
                  onAssignEvent={assignEventTo}
                  onUnassignEvent={unassignEvent}
                  onDriverChange={handleDriverChange}
                  onDelete={handleDelete}
                  isAdmin={isAdmin}
                />
              ))
            ) : (
              <div className="space-y-3">
                {timelineEvents.map((e) => (
                  <EventCard
                    key={`${e.type}-${e.id}`}
                    event={e}
                    date={date}
                    showAssignee
                    onStatusChange={handleStatusChange}
                    onAssign={assignEventTo}
                    onUnassign={unassignEvent}
                      onDriverChange={handleDriverChange}
                    onDelete={handleDelete}
                    isAdmin={isAdmin}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Employee assignment sidebar; Timeline already includes unassigned work. */}
          {viewMode === "employee" && <div className={unassignedFirst ? "contents" : `order-first w-full min-w-0 space-y-4 flex-shrink-0 ${showAllUnassigned ? "" : "lg:order-last lg:w-72"}`}>

            {/* Needs assignment — drop here to unassign */}
            <div
              role="region" aria-label="Unassigned tasks"
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setUnassignOver(true);
              }}
              onDragLeave={() => setUnassignOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setUnassignOver(false);
                const payload = readDragData(e);
                if (payload) unassign(payload);
              }}
              className={`order-first w-full overflow-hidden rounded-2xl border bg-background transition-colors sm:rounded-lg ${
                unassignOver ? "border-primary ring-2 ring-primary/40 bg-primary/5" : "border-border"
              }`}
            >
              <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-muted/30 px-3 py-2 text-sm font-semibold text-foreground sm:bg-muted sm:text-xs sm:uppercase sm:tracking-wide sm:text-muted-foreground">
                <div className="flex items-center gap-2">
                  <span>Unassigned</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button type="button" variant="outline" className="h-11 px-2 text-xs normal-case tracking-normal" aria-expanded={showAllUnassigned} aria-controls="unassigned-task-list" onClick={() => setShowAllUnassigned((value) => !value)}>
                    {showAllUnassigned ? "Collapse" : "Expand"}
                  </Button>
                  {canBulkCompleteOldTasks && oldNormalUnassignedCount > 0 && (
                    <Badge variant="outline" className="border-emerald-300 bg-emerald-50 px-1.5 py-0 text-[10px] text-emerald-800">
                      {oldNormalUnassignedCount} old
                    </Badge>
                  )}
                  {unassigned.some(e => !e.trip_cancelled) && (
                    <Badge variant="outline" className="border-primary/30 bg-primary/10 px-1.5 py-0 text-xs">{unassigned.filter(e => !e.trip_cancelled).length}</Badge>
                  )}
                  {canBulkCompleteOldTasks && oldNormalUnassignedCount > 0 && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button type="button" variant="ghost" size="icon" aria-label="Unassigned task actions" className="h-11 w-11 sm:h-8 sm:w-8">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem className="min-h-11" disabled={completeOldNormalTasksMutation.isPending} onSelect={handleCompleteOldNormalTasks}>
                          <CheckCircle className="h-4 w-4" /> Complete Old
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              </div>
              {showAllUnassigned && <div className="space-y-2 border-b p-3">
                <label htmlFor="unassigned-search" className="text-sm font-medium">Search unassigned tasks</label>
                <div className="flex gap-2"><input id="unassigned-search" type="search" value={unassignedSearch} onChange={(e) => setUnassignedSearch(e.target.value)} placeholder="Vehicle, plate, reservation, location…" className="h-11 min-w-0 flex-1 rounded-md border bg-background px-3 text-base" />
                  {unassignedSearch && <Button variant="outline" className="h-11" onClick={() => setUnassignedSearch("")}>Clear</Button>}
                </div>
                <p className="text-xs text-muted-foreground">{searchedUnassigned.length} of {unassigned.length} unassigned tasks · Open a task to assign it to an employee.</p>
              </div>}
              <div id="unassigned-task-list" className={showAllUnassigned ? "grid gap-3 p-3 xl:grid-cols-2" : "p-2 space-y-2 lg:max-h-80 lg:overflow-y-auto"}>
                {unassigned.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-3">
                    {unassignOver ? "Drop to unassign" : <><span className="lg:hidden">All events assigned ✓</span><span className="hidden lg:inline">All events assigned ✓ — drag a task here to unassign</span></>}
                  </p>
                ) : (
                  searchedUnassigned.map((e, index) => (
                    <div key={`${e.type}-${e.id}`} className={index >= 3 && !showAllUnassigned && e.bookingKey !== selectedBooking ? "hidden lg:block" : ""}>
                      <div>
                        <EventCard
                          event={e}
                          date={date}
                          quickAssign
                          onStatusChange={handleStatusChange}
                          onAssign={assignEventTo}
                          onUnassign={unassignEvent}
                                  onDriverChange={handleDriverChange}
                          onDelete={handleDelete}
                          isAdmin={isAdmin}
                        />
                      </div>
                    </div>
                  ))
                )}
                {unassigned.length > 0 && searchedUnassigned.length === 0 && <p className="p-3 text-sm text-muted-foreground">No unassigned tasks match your search.</p>}
                {unassigned.length > 3 && !showAllUnassigned && (
                  <Button type="button" variant="ghost" className="h-11 w-full text-sm lg:hidden" aria-expanded={showAllUnassigned} onClick={() => setShowAllUnassigned((show) => !show)}>
                    {showAllUnassigned ? "Show fewer unassigned tasks" : `Show all ${unassigned.length} unassigned tasks`}
                    <ChevronDown className={`h-4 w-4 transition-transform ${showAllUnassigned ? "rotate-180" : ""}`} />
                  </Button>
                )}
              </div>
            </div>

            {/* Legend */}
            <div className="hidden lg:block order-last w-full border border-border rounded-lg overflow-hidden bg-background">
              <div className="px-3 py-2 bg-muted border-b border-border text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Legend
              </div>
              <div className="p-2 space-y-1">
                {Object.entries(CATEGORY_COLORS).map(([cat, c]) => {
                  const active = activeCategories.has(cat);
                  return (
                    <button
                      type="button"
                      key={cat}
                      onClick={() => toggleCategoryFilter(cat)}
                      aria-pressed={active}
                      className={`w-full flex min-h-8 items-center gap-2 text-xs text-foreground rounded px-1 py-0.5 -mx-1 hover:bg-muted transition-opacity ${
                        activeCategories.size > 0 && !active ? "opacity-40" : ""
                      } ${active ? "bg-muted font-semibold" : ""}`}
                      title={active ? `Click to clear the ${cat} filter` : `Click to filter by ${cat}`}
                    >
                      <span className={`w-3 h-3 rounded flex-shrink-0 ${c.bg}`} />
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Shift roster */}
            {shifts.length > 0 && (
              <div className="hidden lg:block order-last w-full border border-border rounded-lg overflow-hidden bg-background">
                <div className="px-3 py-2 bg-muted border-b border-border text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  <User className="w-3 h-3 inline mr-1" />Shift Roster
                </div>
                <div className="p-2 space-y-1">
                  {shifts.map((s, i) => (
                    <div key={`${s.employee_id}-${s.start_time}-${i}`} className="flex items-center justify-between text-xs">
                      <span className="text-foreground font-medium truncate">{s.fullname}</span>
                      <span className="text-muted-foreground flex-shrink-0 ml-1">
                        {fmt12(s.start_time.slice(0, 5))}–{fmt12(s.end_time.slice(0, 5))}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>}
        </div>
        </>
      )}
    </div>
    <DayScheduleDriverRankings />
    </div>
    </ScheduleBookingContext.Provider>
  );
}
