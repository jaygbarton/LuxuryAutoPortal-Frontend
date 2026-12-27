import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CHECK, dayLabel, openItems, providerLabel, TestBadge, tripEvents, type Row } from "../model";
import { carFirst } from "../Trips";
import { MENU, viewOf } from "../../direct-rentals";

const row = (patch: Partial<Row>): Row => ({ id: 1, reference: "GLA-1", status: "confirmed", car: "2023 GMC Yukon XL", start: "2026-12-10T10:00", end: "2026-12-13T11:30", customer: "Kelsey Reid", email: "", phone: "",
  licenseStatus: "verified", insuranceStatus: "verified", insuranceChoice: "own", paymentStatus: "paid", dueNowCents: 130000, paidCents: 130000, signed: true, needsAttention: false, depositCents: 0, depositRefundedCents: 0, ...patch });
const TODAY = "2026-12-09";
const lines = (rows: Row[]) => tripEvents(rows, TODAY).map(e => `${e.day} ${e.line}${e.sub ? ` (${e.sub})` : ""}`);

describe("the sub-menu", () => {
  it("has Turo's groups in Turo's order", () => {
    expect(MENU.map(group => [group.group, ...group.items.map(item => item.label)])).toEqual([
      ["", "Calendar"], ["Trips", "Booked", "History"], ["Inbox", "Messages", "Notifications"], ["Vehicles", "Listings", "Locations", "Extras"],
      ["Business", "Earnings", "Transaction history"], ["Settings", "Agreement terms", "Booking page", "Turo sync"]]);
  });
  it("opens Booked by default, and keeps links saved before the new layout working", () => {
    expect(viewOf(null)).toBe("booked");
    expect(viewOf("todo")).toBe("notifications");
    expect(viewOf("turo")).toBe("turo");
    expect(viewOf("calendar")).toBe("calendar");
    expect(viewOf("nonsense")).toBe("booked");
  });
});

describe("the Booked page's cards", () => {
  it("puts a trip not yet collected on its pick-up day, with its start time", () => {
    expect(lines([row({})])).toEqual(["2026-12-10 Starts at 10:00 AM"]);
  });
  it("says there are checks to do before anything else", () => {
    expect(lines([row({ licenseStatus: "needs_review" })])).toEqual(["2026-12-10 Checks to do (Starts at 10:00 AM)"]);
    expect(lines([row({ signed: false })])).toEqual(["2026-12-10 Checks to do (Starts at 10:00 AM)"]);
  });
  it("says a request still needs payment", () => {
    expect(lines([row({ status: "requested", paymentStatus: "unpaid", paidCents: 0 })])).toEqual(["2026-12-10 Needs payment (Starts at 10:00 AM)"]);
  });
  it("shows a trip under way today and again on the day it ends", () => {
    expect(lines([row({ status: "active", start: "2026-12-08T10:00", end: "2026-12-11T11:30" })])).toEqual(["2026-12-09 In progress (Ends Fri, Dec 11 at 11:30 AM)", "2026-12-11 Ends at 11:30 AM"]);
    expect(lines([row({ status: "active", start: "2026-12-07T10:00", end: "2026-12-09T11:30" })])).toEqual(["2026-12-09 Ends at 11:30 AM"]);
  });
  it("keeps anything overdue under Today until staff deal with it", () => {
    expect(lines([row({ start: "2026-12-07T10:00" })])).toEqual(["2026-12-09 Not marked picked up (Was due to start Mon, Dec 7)"]);
    expect(lines([row({ status: "active", start: "2026-12-01T10:00", end: "2026-12-08T10:00" })])).toEqual(["2026-12-09 Not marked returned (Was due back Tue, Dec 8)"]);
  });
  it("leaves out trips that are over, and sorts by day then start time", () => {
    const events = tripEvents([row({ id: 3, start: "2026-12-12T09:00" }), row({ id: 2, status: "completed" }), row({ id: 1, start: "2026-12-10T15:00" }), row({ id: 4, start: "2026-12-10T08:00" })], TODAY);
    expect(events.map(e => e.row.id)).toEqual([4, 1, 3]);
  });
  it("names the day the way a host reads it", () => {
    expect(dayLabel("2026-12-09", TODAY)).toBe("Today");
    expect(dayLabel("2026-12-10", TODAY)).toBe("Tomorrow");
    expect(dayLabel("2026-12-11", TODAY)).toBe("Fri, Dec 11");
    expect(dayLabel("2027-01-01", "2026-12-31")).toBe("Tomorrow");
    expect(carFirst("2023 GMC Yukon XL")).toBe("GMC Yukon XL 2023");
    expect(carFirst("GMC Yukon XL")).toBe("GMC Yukon XL");
  });
});

describe("what staff still have to do", () => {
  it("lists open checks, payment and signature on a booked rental, and the deposit after return", () => {
    expect(openItems(row({}))).toEqual([]);
    expect(openItems(row({ status: "requested", insuranceStatus: "needs_review", licenseStatus: "failed", paymentStatus: "unpaid", signed: false }))).toEqual(["Check insurance proofs", "License rejected", "Take payment $1,300.00", "Agreement not signed"]);
    expect(openItems(row({ status: "completed", depositCents: 100000 }))).toEqual(["Refund deposit $1,000.00"]);
    expect(openItems(row({ status: "cancelled", licenseStatus: "needs_review" }))).toEqual([]);
    // A change the renter asked for comes first, also during the trip.
    expect(openItems(row({ status: "active", changeRequested: true }))).toEqual(["Renter asked for a change"]);
    expect(openItems(row({ changeRequested: true, signed: false }))).toEqual(["Renter asked for a change", "Agreement not signed"]);
  });
});

describe("wording", () => {
  it("never shows staff a stored code", () => {
    expect(Object.values(CHECK)).toEqual(["Not started", "In progress", "Verified", "To be checked", "Rejected"]);
    for (const text of [...Object.values(CHECK), providerLabel("bonzah_proof"), providerLabel("stripe_identity"), providerLabel("some_new_provider")]) expect(text).not.toMatch(/_/);
    expect(providerLabel(null)).toBe("");
  });
  it("marks a test booking with the word Test", () => {
    const html = renderToStaticMarkup(<TestBadge />);
    expect(html).toContain("data-test-booking");
    expect(html).toContain(">Test<");
  });
});
