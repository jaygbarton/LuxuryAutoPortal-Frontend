import { describe, expect, it } from "vitest";
import { addDays, latestPickup, money, quote, shortDate, todayInDenver, validBookingDates } from "./pricing";
import { cityGroups, matchesCity, alertCities, swapCities } from "./citySearch";
import { citySuggestions } from "./cityAutocomplete";
import { POLICY_SECTIONS, RELOCATION_POLICY, TRIP_CARE, cancellationRefundEligible, cancellationRule, minimumDriverAge } from "./policies";
import { FAQS } from "./faqs";
import { OWR, signInHref, signUpHref } from "./api";
import { lycNext } from "../lyc";

const trip = { daysAllowed: 3, pricePerDay: 1, extraDayPrice: 45, extraDaysAvailable: 2, deposit: 250, earliestPickup: "2027-01-10", latestDropoff: "2027-01-20" };
const routes = [
  { originCity: "Salt Lake City", originState: "UT", destCity: "Denver", destState: "CO", status: "open" },
  { originCity: "Salt Lake City", originState: "ut", destCity: "Las Vegas", destState: "NV", status: "open" },
  { originCity: "Boise", originState: "ID", destCity: "Denver", destState: "CO", status: "booked" },
];

describe("One-Way Rentals pricing shown to drivers", () => {
  it("fee = daily price × included days + extra days × extra-day price; total = fee + holding deposit", () => {
    expect(quote(trip, 0)).toEqual({ extraDays: 0, totalDays: 3, relocationFee: 3, deposit: 250, totalDue: 253 });
    expect(quote(trip, 2)).toEqual({ extraDays: 2, totalDays: 5, relocationFee: 93, deposit: 250, totalDue: 343 });
    expect(quote(trip, 9).extraDays).toBe(2);
    expect(quote(trip, -1).extraDays).toBe(0);
    expect(quote({ ...trip, pricePerDay: 0.1, extraDayPrice: 0.2, deposit: 0.3 }, 2)).toMatchObject({ relocationFee: 0.7, totalDue: 1 });
  });
  it("offers pick-up dates from the earliest to the last that still ends on time", () => {
    expect(latestPickup(trip.latestDropoff, trip.daysAllowed)).toBe("2027-01-17");
    expect(validBookingDates(trip, "2027-01-10", 0)).toBe(true);
    expect(validBookingDates(trip, "2027-01-17", 2)).toBe(true);
    expect(validBookingDates(trip, "2027-01-09", 0)).toBe(false);
    expect(validBookingDates(trip, "2027-01-18", 0)).toBe(false);
    expect(validBookingDates(trip, "2027-01-12", 3)).toBe(false);
    expect(validBookingDates(trip, "soon", 0)).toBe(false);
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });
  it("formats money and dates", () => {
    expect([money(1), money(253), money(0.5), money("45")]).toEqual(["$1", "$253", "$0.50", "$45"]);
    expect(shortDate("2027-01-10")).toBe("Jan 10");
    expect(todayInDenver(new Date("2027-01-01T05:00:00Z"))).toBe("2026-12-31");
  });
});

describe("One-Way Rentals city search", () => {
  it("matches a city by name, or exactly by city and state", () => {
    expect(matchesCity(routes[0], "from", "salt lake city")).toBe(true);
    expect(matchesCity(routes[0], "from", "Salt Lake City, UT")).toBe(true);
    expect(matchesCity(routes[0], "from", "Salt Lake City, NV")).toBe(false);
    expect(matchesCity(routes[0], "to", "")).toBe(true);
  });
  it("groups the cities of open trips by state and counts them", () => {
    expect(cityGroups(routes, "from")).toEqual([{ state: "UT", cities: [{ label: "Salt Lake City, UT", state: "UT", count: 2 }] }]);
    expect(cityGroups(routes, "to", "Salt Lake City").map(g => g.state)).toEqual(["CO", "NV"]);
  });
  it("suggests cities with open trips first, then the largest", () => {
    const found = citySuggestions(routes, "to", "", "den");
    expect(found[0]).toMatchObject({ label: "Denver, CO", count: 1 });
    expect(citySuggestions(routes, "to", "", "d")).toEqual([]);
    expect(citySuggestions(routes, "from", "", "salt lake").length).toBeGreaterThan(0);
  });
  it("swaps cities and fills a deal alert from what was typed", () => {
    expect(swapCities("A", "B")).toEqual({ from: "B", to: "A" });
    expect(alertCities("to", " Reno ", "Salt Lake City, UT")).toEqual({ alertFrom: "Salt Lake City, UT", alertTo: "Reno" });
  });
});

describe("One-Way Rentals policy text", () => {
  it("keeps the rules the business set", () => {
    expect(RELOCATION_POLICY).toEqual({ depositRefundDays: 14, minimumDriverAge: 21, minimumRvAge: 25 });
    expect(minimumDriverAge("rv", 21)).toBe(25);
    expect(minimumDriverAge("car", 18)).toBe(21);
    expect(POLICY_SECTIONS).toHaveLength(8);
    expect(TRIP_CARE).toHaveLength(7);
    const all = JSON.stringify([POLICY_SECTIONS, TRIP_CARE, FAQS]);
    for (const phrase of ["14", "Bonzah", "premium", "Diamond Parking", "50 South Redwood Road", "G-4", "Sprinter", "smok", "photos"]) expect(all, phrase).toContain(phrase);
  });
  it("explains cancelling the same way everywhere", () => {
    expect(cancellationRefundEligible("pending")).toBe(true);
    expect(cancellationRefundEligible("approved")).toBe(false);
    expect(cancellationRule("pending")).toBe("Before the owner confirms, everything paid is refundable.");
    expect(cancellationRule("approved")).toBe("The owner has confirmed: the relocation fee, holding deposit and extra days are non-refundable.");
    expect(cancellationRule("pending", true)).toBe("This special/promo trip is non-refundable.");
  });
  it("never names another company's marketplace", () => {
    const all = JSON.stringify([POLICY_SECTIONS, TRIP_CARE, FAQS]).toLowerCase();
    expect(all).not.toContain(["imo", "ova"].join(""));
  });
});

describe("signing in from One-Way Rentals", () => {
  it("comes back to the page the person was on", () => {
    for (const path of [OWR.home, OWR.trips, OWR.trip(12), OWR.book(12), OWR.myTrips, OWR.account, OWR.supplier, OWR.listYourVehicle, `${OWR.trips}?from=Salt+Lake+City`]) expect(lycNext(path), path).toBe(path);
    expect(signInHref(OWR.book(12))).toBe("/admin/login?next=%2Fone-way-rentals%2Fbook%2F12");
    expect(signUpHref(OWR.myTrips)).toBe("/signup?next=%2Fone-way-rentals%2Fmy-trips");
  });
  it("still refuses anywhere else", () => {
    for (const path of ["https://evil.example/one-way-rentals", "//evil.example", "/one-way-rentals/../admin", "/one-way-rentalsX", "/one-way-rentals/a/b/c/d", "/admin/clients", "/one-way-rentals#x"]) expect(lycNext(path), path).toBe("/lyc/status");
  });
});
