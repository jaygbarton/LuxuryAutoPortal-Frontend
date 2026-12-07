import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { isOwnerRentalTask, OWNER_RENTAL_VIEWS, refreshOwnerRentalViews } from "./ownerRentalViews";

describe("screens that show an owner rental", () => {
  it("are all read again after an owner rental changes, whatever day or filter they were opened with", () => {
    const client = new QueryClient();
    const keys: unknown[][] = [
      ["/api/car-block-off/submissions", "slc", "", "all", 1],
      ["/api/car-block-off/submissions", "dashboard"],
      ["/api/car-block-off/availability", 101, "2026-12-01", "2026-12-31"],
      ["/api/me/car-block-off"],
      ["/api/operations/day-schedule", "2026-12-10"],
      ["/api/operations/day-schedule", "2026-12-12"],
      ["/api/operations/day-schedule/driver-rankings", "2026-12-10"],
      ["/api/turo-trips/calendar", "2026-12-01", "2026-12-31"],
      ["/api/internal-calendar/events", "2026-12-01", "2026-12-31", "America/Denver", "all"],
      ["/api/internal-calendar/bookings", "owner_rental:12", "America/Denver"],
    ];
    const unrelated = ["/api/employees"];
    for (const key of [...keys, unrelated]) client.setQueryData(key, { loaded: true });

    refreshOwnerRentalViews(client);

    for (const key of keys) expect(client.getQueryState(key)?.isInvalidated, String(key[0])).toBe(true);
    expect(client.getQueryState(unrelated)?.isInvalidated).toBe(false);
    expect(new Set(keys.map((key) => key[0]))).toEqual(new Set(OWNER_RENTAL_VIEWS));
  });

  it("knows which Day Schedule tasks belong to an owner rental or block-off", () => {
    expect(["owner_pickup", "owner_dropoff", "owner_cleaning", "block_off"].every(isOwnerRentalTask)).toBe(true);
    expect(["pickup", "cleaning", "trip_end", "maintenance"].some(isOwnerRentalTask)).toBe(false);
  });
});
