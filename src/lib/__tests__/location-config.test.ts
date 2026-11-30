import { describe, expect, it } from "vitest";
import { PUBLIC_LOCATIONS, fleetCarBelongsToLocation } from "@/lib/location-config";

const slcLink = "https://turo.com/us/en/car-rental/united-states/salt-lake-city-ut/toyota/corolla/3995775";
const wilmingtonLink = "https://turo.com/us/en/car-rental/united-states/wilmington-nc/kia/rio/3698004";

describe("which city's pages a car appears on", () => {
  it("goes by the car's own location, even when its Turo link names another city", () => {
    expect(fleetCarBelongsToLocation(slcLink, PUBLIC_LOCATIONS.wilmington, "wilmington")).toBe(true);
    expect(fleetCarBelongsToLocation(slcLink, PUBLIC_LOCATIONS.slc, "wilmington")).toBe(false);
    expect(fleetCarBelongsToLocation(wilmingtonLink, PUBLIC_LOCATIONS.slc, "SLC")).toBe(true);
  });

  it("uses the city in the Turo link only for a car with no location", () => {
    expect(fleetCarBelongsToLocation(slcLink, PUBLIC_LOCATIONS.slc, null)).toBe(true);
    expect(fleetCarBelongsToLocation(slcLink, PUBLIC_LOCATIONS.wilmington, "  ")).toBe(false);
    expect(fleetCarBelongsToLocation(null, PUBLIC_LOCATIONS.slc, undefined)).toBe(false);
  });

  it("shows every car when no city is chosen", () => {
    expect(fleetCarBelongsToLocation(slcLink, null, "wilmington")).toBe(true);
  });
});
