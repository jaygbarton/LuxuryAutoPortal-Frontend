import { describe, expect, it } from "vitest";
import { extraChoices, renterChanges, renterForm, tripForm, tripRequest, type TripOptions } from "./tripEdit";

const booking = { start: "2026-12-10 10:00", end: "2026-12-17 10:00" };
const options = (current: Partial<TripOptions["current"]> = {}): TripOptions => ({
  locations: [{ id: 21, name: "GLA lot", feeCents: 0, custom: false, isHome: true }, { id: 22, name: "SLC Airport", feeCents: 5000, custom: false, isHome: false }, { id: 23, name: "Custom Delivery (up to 15 miles)", feeCents: 7500, custom: true, isHome: false }],
  extras: [{ id: 3, label: "Car Seat", unitCents: 3500, perDay: true, maxQuantity: 3 }, { id: 9, label: "Prepaid Fuel", unitCents: 15000, perDay: false, maxQuantity: 1 }],
  current: { locationId: 21, locationName: "GLA lot", deliveryCents: 0, customDelivery: false, deliveryAddress: "", extras: [], ...current }, customDeliveryMiles: 15 });

describe("the request Edit trip sends", () => {
  it("starts as the booking stands and changes nothing", () => {
    const o = options({ extras: [{ id: 3, label: "Car Seat", unitCents: 2000, perDay: true, quantity: 2 }] }), form = tripForm(booking, o);
    expect(form).toEqual({ start: "2026-12-10T10:00", end: "2026-12-17T10:00", locationId: 21, deliveryAddress: "", extras: { 3: 2 } });
    expect(tripRequest(booking, o, form)).toEqual({ body: { start: "2026-12-10T10:00", end: "2026-12-17T10:00" }, changed: false, problem: null });
    // Before the locations and extras are known, only the dates count.
    expect(tripRequest(booking, undefined, tripForm(booking))).toMatchObject({ changed: false, problem: null });
  });

  it("sends only what differs: the dates always, the location and extras when they changed", () => {
    const o = options(), form = tripForm(booking, o);
    expect(tripRequest(booking, o, { ...form, end: "2026-12-15T10:00" })).toEqual({ body: { start: "2026-12-10T10:00", end: "2026-12-15T10:00" }, changed: true, problem: null });
    expect(tripRequest(booking, o, { ...form, locationId: 22 }).body).toEqual({ start: "2026-12-10T10:00", end: "2026-12-17T10:00", locationId: 22 });
    expect(tripRequest(booking, o, { ...form, extras: { 9: 1, 3: 2 } }).body).toEqual({ start: "2026-12-10T10:00", end: "2026-12-17T10:00", extras: [{ id: 3, quantity: 2 }, { id: 9, quantity: 1 }] });
    // Ticking an extra and unticking it again is no change.
    expect(tripRequest(booking, o, { ...form, extras: { 3: 0 } })).toMatchObject({ changed: false, body: { start: "2026-12-10T10:00", end: "2026-12-17T10:00" } });
    // Taking every extra off a booking that has some is one.
    const had = options({ extras: [{ id: 3, label: "Car Seat", unitCents: 2000, perDay: true, quantity: 1 }] });
    expect(tripRequest(booking, had, { ...tripForm(booking, had), extras: { 3: 0 } })).toMatchObject({ changed: true, body: { extras: [] } });
  });

  it("asks for the delivery address, and knows the same address is no change", () => {
    const o = options(), form = { ...tripForm(booking, o), locationId: 23 };
    expect(tripRequest(booking, o, form)).toMatchObject({ changed: true, problem: "Type the full address where the car should be delivered." });
    expect(tripRequest(booking, o, { ...form, deliveryAddress: " 455 S 300 E,  Salt Lake City, UT " })).toEqual({ body: { start: "2026-12-10T10:00", end: "2026-12-17T10:00", locationId: 23, deliveryAddress: "455 S 300 E, Salt Lake City, UT" }, changed: true, problem: null });
    const delivered = options({ locationId: 23, locationName: "455 S 300 E, Salt Lake City, UT - Custom Delivery (up to 15 miles)", customDelivery: true, deliveryAddress: "455 S 300 E, Salt Lake City, UT", deliveryCents: 7500 });
    expect(tripRequest(booking, delivered, tripForm(booking, delivered))).toMatchObject({ changed: false });
    expect(tripRequest(booking, delivered, { ...tripForm(booking, delivered), deliveryAddress: "200 E 400 S, Salt Lake City, UT" }).body).toMatchObject({ locationId: 23, deliveryAddress: "200 E 400 S, Salt Lake City, UT" });
    expect(tripRequest(booking, delivered, { ...tripForm(booking, delivered), locationId: 21 }).body).toMatchObject({ locationId: 21 });
  });

  it("moves the booking to another car, and always says where that car is picked up", () => {
    const booked = { ...booking, car: { id: 5 } }, o = options();
    // The booked car picked again is no move.
    expect(tripRequest(booked, o, { ...tripForm(booked, o), carId: 5 })).toMatchObject({ changed: false, body: { start: "2026-12-10T10:00", end: "2026-12-17T10:00" } });
    expect(tripRequest(booked, o, { ...tripForm(booked, o), carId: null })).toMatchObject({ changed: false });
    // Another car: its own locations are on offer, and the one chosen is sent even when it has the booking's id.
    const other: TripOptions = { ...options(), carId: 6, canChangeCar: true, cars: [{ id: 6, label: "2024 Cadillac Escalade", plate: "ESC2024" }],
      locations: [{ id: 31, name: "GLA lot", feeCents: 0, custom: false, isHome: true }], current: { ...options().current, locationId: 31 } };
    expect(tripRequest(booked, other, { ...tripForm(booked, other), carId: 6 })).toEqual({ body: { start: "2026-12-10T10:00", end: "2026-12-17T10:00", carId: 6, locationId: 31 }, changed: true, problem: null });
    // A location that is not one of the new car's, or none at all, stops it.
    expect(tripRequest(booked, other, { ...tripForm(booked, o), carId: 6 })).toMatchObject({ changed: true, problem: "Choose where the new vehicle is picked up and returned." });
    expect(tripRequest(booked, undefined, { ...tripForm(booked), carId: 6 })).toMatchObject({ changed: true, problem: "Choose where the new vehicle is picked up and returned." });
    // A booking read without its car (the renter's own page) never sends one.
    expect(tripRequest(booking, o, { ...tripForm(booking, o), carId: 6 }).body).not.toHaveProperty("carId");
  });

  it("refuses a return before the pick-up", () => {
    const o = options();
    expect(tripRequest(booking, o, { ...tripForm(booking, o), end: "2026-12-09T10:00" }).problem).toBe("The return must be after the pick-up.");
    expect(tripRequest(booking, o, { ...tripForm(booking, o), end: "T10:00" }).problem).toBe("The return must be after the pick-up.");
  });

  it("lists a booked extra at the price it was booked at, and keeps one that is no longer offered", () => {
    const o = options({ extras: [{ id: 3, label: "Car Seat", unitCents: 2000, perDay: true, quantity: 4 }, { id: 40, label: "Roof Box", unitCents: 2500, perDay: true, quantity: 1 }] });
    expect(extraChoices(o)).toEqual([
      { id: 3, label: "Car Seat", unitCents: 2000, perDay: true, max: 4, booked: 4 },
      { id: 9, label: "Prepaid Fuel", unitCents: 15000, perDay: false, max: 1, booked: 0 },
      { id: 40, label: "Roof Box", unitCents: 2500, perDay: true, max: 1, booked: 1 },
    ]);
  });
});

describe("the renter's details staff correct", () => {
  const customer = { firstName: "Kelsey", lastName: "Reid", email: "kelsey@example.test", phone: "801-555-0100", dateOfBirth: "1995-04-09", address: "1 Main St", city: "Provo", state: "UT", zip: "84601", licenseNumber: "D1234567", licenseState: "UT", licenseExpiry: "2029-04-09", insuranceCompany: "State Farm" };
  it("sends only the fields that differ", () => {
    const form = renterForm(customer);
    expect(form).not.toHaveProperty("insuranceCompany");
    expect(renterChanges(customer, form)).toEqual({ changes: {}, problem: null });
    expect(renterChanges(customer, { ...form, email: " Kelsey@Example.test " })).toEqual({ changes: {}, problem: null }); // the same address
    expect(renterChanges(customer, { ...form, email: "kelsey.reid@example.test", phone: " 801-555-0199 " })).toEqual({ changes: { email: "kelsey.reid@example.test", phone: "801-555-0199" }, problem: null });
  });
  it("stops an emptied field and a broken email", () => {
    const form = renterForm(customer);
    expect(renterChanges(customer, { ...form, lastName: "  " })).toEqual({ changes: {}, problem: "Last name cannot be left empty." });
    expect(renterChanges(customer, { ...form, email: "kelsey.reid" }).problem).toBe("Type a full email address, like name@example.com.");
    // A booking that never had the detail can be given it.
    expect(renterChanges({ firstName: "Kelsey" }, { ...renterForm({ firstName: "Kelsey" }), phone: "801-555-0100" })).toEqual({ changes: { phone: "801-555-0100" }, problem: null });
  });
});
