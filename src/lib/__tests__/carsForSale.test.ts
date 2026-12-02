import { describe, expect, it } from "vitest";
import { priceToCents, saleCarTitle, saleInquiryMessage, saleMiles, salePrice, wholeNumber, type SaleCar } from "../carsForSale";
import { vehicleTypesFromLink } from "../fleetFilters";

const car: SaleCar = { id: 12, year: 2021, make: "Cadillac", model: "Escalade", trim: "Premium Luxury", color: "Black", mileage: 48210, priceCents: 6_250_000,
  vin: "1GYS4BKL5MR123456", fuelType: "Gas", seats: 7, description: "", photos: [], status: "available" };

describe("cars for sale wording", () => {
  it("names a car and shows its price and miles the way a buyer reads them", () => {
    expect(saleCarTitle(car)).toBe("2021 Cadillac Escalade");
    expect(saleCarTitle({ year: null, make: "GMC", model: "Yukon" })).toBe("GMC Yukon");
    expect(salePrice(6_250_000)).toBe("$62,500");
    expect(salePrice(6_249_950)).toBe("$62,499.50");
    expect(salePrice(null)).toBe("Call for price");
    expect(saleMiles(48210)).toBe("48,210 miles");
    expect(saleMiles(null)).toBe("");
  });

  it("reads what staff type, and tells an empty box from a mistake", () => {
    expect(priceToCents("$62,500")).toBe(6_250_000);
    expect(priceToCents("62499.5")).toBe(6_249_950);
    expect(priceToCents("  ")).toBeNull();
    expect(priceToCents("ask")).toBeUndefined();
    expect(priceToCents("62,500.123")).toBeUndefined();
    expect(wholeNumber("48,210")).toBe(48210);
    expect(wholeNumber("")).toBeNull();
    expect(wholeNumber("48k")).toBeUndefined();
  });

  it("tells the team which car a question is about", () => {
    expect(saleInquiryMessage(car, " Is it still available? ")).toBe(
      "Asking about: 2021 Cadillac Escalade Premium Luxury (listing #12)\nVIN: 1GYS4BKL5MR123456\nListed price: $62,500\n\nIs it still available?");
    expect(saleInquiryMessage({ ...car, vin: "", priceCents: null, trim: "" }, "")).toBe("Asking about: 2021 Cadillac Escalade (listing #12)\nListed price: Call for price");
    expect(saleInquiryMessage(null, "").length).toBeGreaterThanOrEqual(10);
  });
});

describe("vehicle types in a booking link", () => {
  it("reads the types an agent puts in the link, whatever the case or plural", () => {
    expect(vehicleTypesFromLink("suv")).toEqual(["SUV"]);
    expect(vehicleTypesFromLink("SUVs, Trucks")).toEqual(["SUV", "Truck"]);
    expect(vehicleTypesFromLink("minivan,van,pickup")).toEqual(["Van", "Truck"]);
    expect(vehicleTypesFromLink("sedan")).toEqual(["Sedan"]);
  });
  it("ignores anything it does not recognise, so a mistyped link shows every vehicle", () => {
    expect(vehicleTypesFromLink("spaceship")).toEqual([]);
    expect(vehicleTypesFromLink("")).toEqual([]);
    expect(vehicleTypesFromLink(null)).toEqual([]);
  });
});
