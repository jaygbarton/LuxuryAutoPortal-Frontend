import type { QueryClient } from "@tanstack/react-query";

/**
 * Every screen that shows an owner rental (a car block-off) or something built from it: the block-off lists, the car's
 * free dates, the Day Schedule tasks (pick-up, return and cleaning) with the driver rankings beside them, and the
 * calendars. The server builds all of these from the block-off itself, so after one is added, edited, approved or
 * deleted they only need to be read again.
 */
export const OWNER_RENTAL_VIEWS = [
  "/api/car-block-off/submissions",
  "/api/car-block-off/availability",
  "/api/me/car-block-off",
  "/api/operations/day-schedule",
  "/api/operations/day-schedule/driver-rankings",
  "/api/turo-trips/calendar",
  "/api/internal-calendar/events",
  "/api/internal-calendar/bookings",
] as const;

/** Re-read those screens: the ones on screen now, and the rest the next time they are opened. */
export function refreshOwnerRentalViews(queryClient: QueryClient): void {
  for (const view of OWNER_RENTAL_VIEWS) void queryClient.invalidateQueries({ queryKey: [view] });
}

/** Day Schedule tasks that belong to a block-off: deleting one deletes the block-off and its other tasks. */
export const isOwnerRentalTask = (type: string): boolean =>
  type === "block_off" || type === "owner_pickup" || type === "owner_cleaning" || type === "owner_dropoff";
