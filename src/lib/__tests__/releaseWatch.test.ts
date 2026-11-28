import { describe, expect, it } from "vitest";
import { releaseFromVersionFile, releaseOfDocument, shouldLoadFreshPage } from "../releaseWatch";

describe("which release a tab is on", () => {
  it("reads it from the entry script", () => {
    expect(releaseOfDocument(["https://goldenluxuryauto.com/assets/index-BHTGepVP.js"])).toBe("index-BHTGepVP.js");
    expect(releaseOfDocument(["https://example.com/analytics.js", "/assets/index-D4_Zu-tV.js?x=1"])).toBe("index-D4_Zu-tV.js");
    expect(releaseOfDocument(["/src/main.tsx"])).toBeNull();
  });

  it("accepts only a release id from the version file", () => {
    expect(releaseFromVersionFile({ release: "index-BHTGepVP.js" })).toBe("index-BHTGepVP.js");
    expect(releaseFromVersionFile({ release: "<!doctype html>" })).toBeNull();
    expect(releaseFromVersionFile(null)).toBeNull();
    expect(releaseFromVersionFile({})).toBeNull();
  });
});

describe("moving to another page after a new release", () => {
  const base = { newerRelease: true, current: "https://goldenluxuryauto.com/admin/operations?tab=day", state: null, now: 10_000_000, lastHardNavigation: 0 };

  it("loads a different page fresh", () => {
    expect(shouldLoadFreshPage({ ...base, target: "/admin/clients" })).toBe("https://goldenluxuryauto.com/admin/clients");
    expect(shouldLoadFreshPage({ ...base, target: "/admin/cars/12?tab=service#due" })).toBe("https://goldenluxuryauto.com/admin/cars/12?tab=service#due");
  });

  it("leaves everything alone while the tab is current", () => {
    expect(shouldLoadFreshPage({ ...base, newerRelease: false, target: "/admin/clients" })).toBeNull();
  });

  it("never interrupts a change within the same page", () => {
    expect(shouldLoadFreshPage({ ...base, target: "/admin/operations?tab=chart" })).toBeNull();
    expect(shouldLoadFreshPage({ ...base, target: "?tab=chart" })).toBeNull();
    expect(shouldLoadFreshPage({ ...base, target: null })).toBeNull();
  });

  it("leaves customer pages alone, where a booking in progress is carried between pages", () => {
    const visitor = { ...base, current: "https://goldenluxuryauto.com/salt-lake-city/fleet" };
    expect(shouldLoadFreshPage({ ...visitor, target: "/salt-lake-city/checkout" })).toBeNull();
    expect(shouldLoadFreshPage({ ...visitor, target: "/admin/clients" })).toBeNull();
    expect(shouldLoadFreshPage({ ...base, target: "/salt-lake-city/fleet" })).toBeNull();
    expect(shouldLoadFreshPage({ ...base, current: "https://goldenluxuryauto.com/staff/time", target: "/staff/tasks" })).toBe("https://goldenluxuryauto.com/staff/tasks");
    expect(shouldLoadFreshPage({ ...base, current: "https://goldenluxuryauto.com/administrator", target: "/admin/clients" })).toBeNull();
  });

  it("keeps in-place moves that hand state along, other sites, and a second load within two minutes", () => {
    expect(shouldLoadFreshPage({ ...base, target: "/admin/clients", state: { from: "list" } })).toBeNull();
    expect(shouldLoadFreshPage({ ...base, target: "https://rent.goldenluxuryauto.com/x" })).toBeNull();
    expect(shouldLoadFreshPage({ ...base, target: "/admin/clients", lastHardNavigation: base.now - 30_000 })).toBeNull();
    expect(shouldLoadFreshPage({ ...base, target: "/admin/clients", lastHardNavigation: base.now - 121_000 })).not.toBeNull();
  });
});
