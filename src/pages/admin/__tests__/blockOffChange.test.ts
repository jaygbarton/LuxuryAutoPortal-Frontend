import { describe, expect, it } from "vitest";
import { draftChanges, draftOf, draftProblem } from "../BlockOffChange";
import { canChange, type CarBlockOff } from "../carBlockOffShared";

const blockOff = (over: Partial<CarBlockOff> = {}): CarBlockOff => ({
  id: 12, car_id: 101, car_name: "Tesla Model Y (2023)", plate_number: "OWN123", owner_name: "Dana Owner", owner_user_id: 7,
  reason: "personal_use", reason_other: null, pickup_date: "2026-07-01 10:00:00", pickup_location: "GLA Garage",
  pickup_submitted_at: "2026-06-20 08:00:00", block_off_end_date: "2026-07-05 10:00:00", dropoff_date: null,
  dropoff_location: "GLA Garage", dropoff_submitted_at: null, assigned_to: null, status: "car_blocked_off", notes: null,
  created_at: "2026-06-20 08:00:00", ...over,
});

describe("block-off change form", () => {
  it("opens filled in with the block-off as it stands, and that alone is not a change", () => {
    const record = blockOff();
    const draft = draftOf(record);
    expect(draft).toEqual({
      carId: "101", carName: "Tesla Model Y (2023)", plateNumber: "OWN123", ownerName: "Dana Owner", reason: "personal_use",
      reasonOther: "", pickupDate: "2026-07-01T10:00", blockOffEndDate: "2026-07-05T10:00", pickupLocation: "GLA Garage",
      dropoffLocation: "GLA Garage",
    });
    expect(draftChanges(record, draft)).toEqual([]);
    expect(draftProblem(record, draft)).toBeNull();
  });

  it("lists every changed detail with its old and new value, in the order of the form", () => {
    const record = blockOff();
    const changes = draftChanges(record, {
      ...draftOf(record), carId: "202", carName: "Rivian R1S (2024)", plateNumber: "NEW999", reason: "others",
      reasonOther: "Family trip", pickupDate: "2026-07-02T09:00", blockOffEndDate: "2026-07-06T18:00",
      pickupLocation: "Owner's home", dropoffLocation: "",
    });
    expect(changes.map((c) => c.label)).toEqual(["Car", "Plate #", "Reason", "Pick Up Date", "Block Off End", "Pick Up Location", "Drop Off Location"]);
    expect(changes.find((c) => c.field === "reason")).toMatchObject({ from: "Personal Use", to: "Others: Family trip" });
    expect(changes.find((c) => c.field === "pickup_date")).toMatchObject({ from: "2026-07-01T10:00", to: "2026-07-02T09:00", date: true });
    expect(changes.find((c) => c.field === "dropoff_location")).toMatchObject({ from: "GLA Garage", to: null });
  });

  it("ignores stray spaces, so retyping the same value is not a change", () => {
    const record = blockOff();
    expect(draftChanges(record, { ...draftOf(record), ownerName: " Dana Owner ", pickupLocation: "GLA Garage  " })).toEqual([]);
  });

  it("counts a different car as a change even when its name and plate read the same", () => {
    const record = blockOff();
    expect(draftChanges(record, { ...draftOf(record), carId: "202" })).toEqual([
      { field: "car_name", label: "Car", from: "Tesla Model Y (2023)", to: "Tesla Model Y (2023)" },
    ]);
  });

  it("says what is missing before the change can be sent", () => {
    const record = blockOff();
    const draft = draftOf(record);
    expect(draftProblem(record, { ...draft, carName: " " })).toBe("Choose a car.");
    expect(draftProblem(record, { ...draft, ownerName: "" })).toBe("Car Owner Name is required.");
    expect(draftProblem(record, { ...draft, pickupDate: "" })).toBe("Choose the Pick Up date.");
    expect(draftProblem(record, { ...draft, blockOffEndDate: "" })).toBe("Choose the Drop Off date.");
    expect(draftProblem(record, { ...draft, blockOffEndDate: "2026-07-01T09:00" })).toBe("Block Off End must be after the Pick Up date/time.");
    expect(draftProblem(record, { ...draft, pickupLocation: "" })).toBe("Pick Up Location is required.");
    expect(draftProblem(record, { ...draft, reason: "others", reasonOther: "" })).toBe("Describe the reason.");
    // An older block-off filed without an end date may stay without one.
    const openEnded = blockOff({ block_off_end_date: null });
    expect(draftProblem(openEnded, draftOf(openEnded))).toBeNull();
  });

  it("lets approved, new, declined and already-changed block-offs be changed, but not cancelled or returned ones", () => {
    const can = (over: Partial<CarBlockOff>) => canChange(blockOff(over));
    expect(can({ status: "car_blocked_off" })).toBe(true);
    expect(can({ status: "new" })).toBe(true);
    expect(can({ status: "update_requested" })).toBe(true);
    expect(can({ status: "car_not_available" })).toBe(true);
    expect(can({ status: "cancellation_approved" })).toBe(false);
    expect(can({ status: "cancellation_requested" })).toBe(false);
    expect(can({ status: "car_blocked_off", dropoff_date: "2026-07-05 10:00:00" })).toBe(false);
  });
});
