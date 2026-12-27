import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FriendFamilyRides } from "../FriendFamilyRides";
import { hasTaskDriver, isUnnamedTaskDriver } from "@/lib/dayScheduleDriver";

/** The page as plain text, so the tests read what a person would see. */
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

describe("Friend/Family as a task driver", () => {
  it("settles the driver question without naming an employee", () => {
    expect(isUnnamedTaskDriver("friend_family")).toBe(true);
    expect(hasTaskDriver({ type: "airport", driver_assignment_type: "friend_family", driver_assigned_to_id: null })).toBe(true);
    expect(hasTaskDriver({ type: "airport", driver_assignment_type: "employee", driver_assigned_to_id: null })).toBe(false);
    expect(isUnnamedTaskDriver("taxi")).toBe(false);
  });
});

describe("Friend/Family rides in Chart Management", () => {
  const data = {
    payPerRide: 10,
    people: [
      { employeeId: 41, name: "Ana Ride", rides: 2, amount: 20, items: [
        { taskId: 1, date: "2026-12-10", taskType: "pickup", carName: "2022 Chevrolet Tahoe ABC123", completed: true },
        { taskId: 2, date: "2026-12-11", taskType: "airport", carName: null, completed: false },
      ] },
      { employeeId: null, name: "No one assigned", rides: 1, amount: 10, items: [
        { taskId: 3, date: "2026-12-12", taskType: "custom", carName: "Tahoe", completed: true },
      ] },
    ],
  };

  it("shows each person's ride count, what is owed, and the month's total", () => {
    const page = text(renderToStaticMarkup(<FriendFamilyRides data={data} monthLabel="December 2026" />));
    expect(page).toContain("3 rides · $30.00");
    expect(page).toContain("Ana Ride 2 rides · $20.00 (1 not completed yet)");
    expect(page).toContain("No one assigned 1 ride · $10.00");
    expect(page).toContain("Dec 10 · Pick up · 2022 Chevrolet Tahoe ABC123");
    expect(page).toContain("Dec 11 · Airport run · not completed yet");
  });

  it("says so when the month has none, and stays out of the way until the month has loaded", () => {
    const empty = text(renderToStaticMarkup(<FriendFamilyRides data={{ payPerRide: 10, people: [] }} monthLabel="January 2027" />));
    expect(empty).toContain("0 rides · $0.00");
    expect(empty).toContain("No Friend/Family rides in January 2027.");
    expect(renderToStaticMarkup(<FriendFamilyRides data={undefined} monthLabel="January 2027" />)).toBe("");
  });
});
