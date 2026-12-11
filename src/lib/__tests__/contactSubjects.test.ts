import { describe, expect, it } from "vitest";
import { contactSubjects, subjectFromLink } from "../contactSubjects";

const slc = { locationId: "slc", carsForSale: true, coHostLive: true, cybercabLive: true, oneWayRentalsLive: true };

describe("contact form subjects", () => {
  it("offers every service Salt Lake City has, keeping the subjects the form already had", () => {
    expect(contactSubjects(slc).map(s => s.label)).toEqual([
      "Select", "Rent A Car", "Listing Your Car", "Co-Host Program", "Cybercab", "Cars for Sale", "One-Way Rentals",
      "Chauffeur Service", "Detail Shop", "EV Charging", "Careers", "Something Else",
    ]);
    // The values staff already see in their inbox for the old subjects are unchanged.
    const values = contactSubjects(slc).map(s => s.value);
    for (const kept of ["select", "chauffeur service", "detail shop", "careers", "listing your car", "rent a car", "custom"]) expect(values).toContain(kept);
  });

  it("leaves out a service where its page is not offered", () => {
    const wilmington = contactSubjects({ ...slc, locationId: "wilmington", carsForSale: false }).map(s => s.label);
    expect(wilmington).not.toContain("Cybercab");
    expect(wilmington).not.toContain("Cars for Sale");
    expect(wilmington).toContain("Co-Host Program");
    const off = contactSubjects({ ...slc, coHostLive: false, cybercabLive: false, oneWayRentalsLive: false }).map(s => s.label);
    expect(off).toEqual(["Select", "Rent A Car", "Listing Your Car", "Cars for Sale", "Chauffeur Service", "Detail Shop", "EV Charging", "Careers", "Something Else"]);
  });

  it("picks the subject a link asks for, and ignores anything not on the list", () => {
    const subjects = contactSubjects(slc);
    expect(subjectFromLink("?subject=cybercab", subjects)).toBe("cybercab");
    expect(subjectFromLink("?subject=cars-for-sale", subjects)).toBe("cars for sale");
    expect(subjectFromLink("?subject=Co-Host%20Program", subjects)).toBe("co-host program");
    expect(subjectFromLink("?subject=One-Way+Rentals&x=1", subjects)).toBe("one-way rentals");
    expect(subjectFromLink("", subjects)).toBe("select");
    expect(subjectFromLink("?subject=free-money", subjects)).toBe("select");
    expect(subjectFromLink("?subject=custom", subjects)).toBe("select");
    // Not offered in this city: the visitor chooses for themselves.
    expect(subjectFromLink("?subject=cybercab", contactSubjects({ ...slc, locationId: "wilmington" }))).toBe("select");
  });
});
