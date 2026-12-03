/** Shared by the Direct Bookings screens under Operations. */
export const ROOT = "/api/admin/direct-rentals";
export const SELECT = "h-10 rounded-md border border-input bg-background px-3 text-sm";

export interface TuroJob {
  id: number; bookingId: number; carId: number; action: "block" | "unblock"; start: string; end: string; status: "pending" | "working" | "done" | "failed" | "cancelled";
  attempts: number; note: string; doneBy: string | null; doneAt: string | null; createdAt: string; minutesWaiting: number; reference: string; renter: string; bookingStatus: string;
  car: { name: string; year: number | null; plate: string | null; turoUrl: string | null; turoListingId: string | null }; instruction: string;
}
export interface TuroConflict {
  bookingId: number; reference: string; renter: string; car: string; plate: string | null; bookingStart: string; bookingEnd: string;
  reservationId: string; guest: string | null; tripStart: string; tripEnd: string; kind: "overlap" | "turnaround"; firstSeenAt: string | null; handledAt: string | null; handledBy: string | null; note: string;
}
export interface AgentRun { id: number; jobId: number; runner: string; status: string; steps: number; summary: string; model: string; inputTokens: number; outputTokens: number; log: { at: string; text: string }[]; startedAt: string; updatedAt: string }
export interface AgentStatus {
  enabled: boolean; notes: string; startUrl: string; defaultStartUrl: string; configured: boolean; model: string; maxSteps: number;
  runners: { name: string; lastSeenAt: string; online: boolean; signedInAs: string }[]; runs: AgentRun[];
}
export interface TuroOverview { jobs: TuroJob[]; conflicts: TuroConflict[]; open: number; unhandledConflicts: number; overdueMinutes: number; turnaroundHours: number; agent: AgentStatus }
export const turoKey = [ROOT, "turo-sync"];

/** A stored moment, in the reader's own time zone: "Dec 3, 6:01 PM". */
export const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
/** "12 min", "3 h 5 min", "2 days". */
export function waited(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  return `${Math.floor(minutes / 1440)} days`;
}
