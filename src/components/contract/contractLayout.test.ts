import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  FIELD_FONT_SIZE,
  LEGACY_LAYOUT,
  helveticaWidth,
  locateContractLayout,
  placeFieldText,
  type FieldSlot,
  type TextRun,
} from "./contractLayout";

/**
 * The fixtures are the text runs pdf.js reads from two real contract files:
 * the original V14 and the V14.5 staff uploaded in December 2026, whose
 * blanks all moved (and whose signature block is on page 11, not 12).
 */
function load(name: string): TextRun[][] {
  const raw = JSON.parse(readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8")) as Array<
    Array<[string, number, number, number, number]>
  >;
  return raw.map((page) => page.map(([str, x, y, width, height]) => ({ str, x, y, width, height })));
}

const v14 = locateContractLayout(load("contract-v14-runs.json"));
const v145 = locateContractLayout(load("contract-v14-5-runs.json"));

const FIELD_NAMES = Object.keys(LEGACY_LAYOUT.fields);
const TICK_NAMES = Object.keys(LEGACY_LAYOUT.checkboxes);

describe("contract positions follow the document", () => {
  it("finds every answer, tick and the signing line on the original V14", () => {
    expect(v14.fromDocument).toBe(true);
    expect(v14.missing).toEqual([]);
    expect(Object.keys(v14.fields).sort()).toEqual([...FIELD_NAMES].sort());
    expect(Object.keys(v14.checkboxes).sort()).toEqual([...TICK_NAMES].sort());
  });

  it("lands on V14 where the hand-measured positions were", () => {
    for (const name of FIELD_NAMES) {
      const found = v14.fields[name]!;
      const old = LEGACY_LAYOUT.fields[name]!;
      expect(found.page, name).toBe(old.page);
      // Same line of the page; the old numbers sat up to 3.5pt above the baseline.
      expect(Math.abs(found.y - old.y), `${name} y`).toBeLessThanOrEqual(3.6);
    }
    for (const name of TICK_NAMES) {
      const found = v14.checkboxes[name]!;
      const old = LEGACY_LAYOUT.checkboxes[name]!;
      expect(found.page, name).toBe(old.page);
      expect(Math.abs(found.x - old.x), `${name} x`).toBeLessThanOrEqual(3);
      expect(Math.abs(found.y - old.y), `${name} y`).toBeLessThanOrEqual(1);
    }
    expect(v14.signature.page).toBe(12);
    expect(v14.signature.x).toBeCloseTo(340, 0);
    expect(v14.signature.y).toBeCloseTo(431, 0);
  });

  it("moves with the blanks on V14.5", () => {
    expect(v145.fromDocument).toBe(true);
    // Each answer sits just after its own label, on the label's line.
    const labels: Record<string, [number, number]> = {
      firstName: [128.5, 406.8],
      lastName: [342.6, 406.8],
      phone: [126.7, 393.1],
      email: [319.8, 393.1],
      vehicleMake: [102.5, 344.2],
      vehicleModel: [285.6, 344.2],
      vehicleTrim: [423.3, 344.2],
      exteriorColor: [144.9, 316.9],
      interiorColor: [322.5, 316.9],
      licensePlate: [461.6, 316.9],
      vin: [92.4, 289.6],
      modelYear: [277.6, 289.6],
      fuelType: [446.2, 289.6],
    };
    for (const [name, [labelEnd, baseline]] of Object.entries(labels)) {
      const slot = v145.fields[name]!;
      expect(slot.page, name).toBe(1);
      expect(slot.y, `${name} y`).toBeCloseTo(baseline, 1);
      expect(slot.x - labelEnd, `${name} gap after label`).toBeGreaterThan(3);
      expect(slot.x - labelEnd, `${name} gap after label`).toBeLessThan(7);
    }
    // An answer stops short of the next label on its line.
    expect(v145.fields.firstName!.x + v145.fields.firstName!.maxWidth).toBeLessThan(288);
    expect(v145.fields.vehicleMake!.x + v145.fields.vehicleMake!.maxWidth).toBeLessThan(252);
    expect(v145.fields.vehicleModel!.x + v145.fields.vehicleModel!.maxWidth).toBeLessThan(396);
  });

  it("puts the owner's name in the gap before (“Owner”), with or without an underline", () => {
    // V14: an underline from about 296 to 439.
    const old = v14.fields.owner!;
    expect(old.align).toBe("center");
    expect(old.x).toBeGreaterThan(293);
    expect(old.x + old.maxWidth).toBeLessThan(440);
    expect(old.maxWidth).toBeGreaterThan(130);
    // V14.5: no underline, just a gap from 309.5 to 386.
    const now = v145.fields.owner!;
    expect(now.page).toBe(1);
    expect(now.y).toBeCloseTo(616.2, 1);
    expect(now.x).toBeGreaterThan(309.5);
    expect(now.x + now.maxWidth).toBeLessThan(386);
  });

  it("splits the start date across the ___/___/____ blank", () => {
    for (const [layout, baseline] of [
      [v14, 494.6],
      [v145, 521.9],
    ] as const) {
      const slot = layout.fields.expectedStartDate!;
      expect(slot.page).toBe(2);
      expect(Math.abs(slot.y - baseline - 1.5)).toBeLessThan(0.2);
      expect(slot.parts).toHaveLength(3);
      const [month, day, year] = slot.parts!;
      expect(month.x).toBeCloseTo(164.5, 0);
      expect(day.x).toBeGreaterThan(month.x + month.width);
      expect(year.x).toBeGreaterThan(day.x + day.width);
      expect(year.x + year.width).toBeLessThan(227);
    }
  });

  it("writes the mileage inside its blank", () => {
    for (const layout of [v14, v145]) {
      const slot = layout.fields.vehicleMileage!;
      expect(slot.page).toBe(3);
      expect(slot.x).toBeGreaterThan(198);
      expect(slot.x + slot.maxWidth).toBeLessThan(272);
    }
  });

  it("leaves the contract date alone when the contract already prints one", () => {
    // V14 has "dated this ________."; V14.5 has "dated this August 20th 2024."
    expect(v14.fields.contractDate).toMatchObject({ page: 11 });
    expect(v14.fields.contractDate!.x).toBeGreaterThan(250);
    expect(v145.fields.contractDate).toBeNull();
    expect(v145.missing).toEqual(["contractDate"]);
  });

  it("finds the owner's signing line on page 11 of V14.5, not the empty page 12", () => {
    expect(v145.signature.page).toBe(11);
    // The underline after "X:" runs from about 325 to 490 at baseline 106.9.
    expect(v145.signature.x).toBeGreaterThan(322);
    expect(v145.signature.x).toBeLessThan(328);
    expect(v145.signature.x + v145.signature.width).toBeCloseTo(490, 0);
    expect(v145.signature.y - 106.9).toBeCloseTo(4.4, 1);
    // The printed name goes after the owner's "Name:", not the host's.
    expect(v145.fields.vehicleOwner).toMatchObject({ page: 11 });
    expect(v145.fields.vehicleOwner!.x).toBeGreaterThan(337.5);
    expect(v145.fields.vehicleOwner!.y).toBeCloseTo(226, 1);
  });

  it("puts each tick on its own sentence in V14.5", () => {
    const lines: Record<string, [number, number]> = {
      agreeMaintainInsurance: [10, 377.8],
      agreeSplit730: [10, 342.5],
      agreeParkingFee: [10, 320.9],
      agreeCleaningFee: [10, 299.2],
      agreeCarWashFee: [10, 277.5],
      agreeOwnerReimbursesExpenses: [10, 242.2],
      payment_735: [10, 171.6],
      payment_357: [10, 136.3],
      payment_exitFee: [11, 709.7],
      optionalGpsMonthly: [11, 639.1],
      optionalGpsInstall: [11, 617.5],
      optionalAirportDelivery: [11, 595.8],
      optionalHomePickup: [11, 560.5],
      optionalTintRoamy: [11, 489.9],
      authorizeRelocation: [11, 446.6],
      authorizeOtherPlatforms: [11, 411.3],
      authorizeChauffeurUse: [11, 376.0],
    };
    expect(Object.keys(lines).sort()).toEqual([...TICK_NAMES].sort());
    for (const [name, [page, baseline]] of Object.entries(lines)) {
      const tick = v145.checkboxes[name]!;
      expect(tick.page, name).toBe(page);
      expect(tick.y - baseline, `${name} y`).toBeCloseTo(3, 1);
      // Left of the sentence (which starts at 108–111), inside the margin.
      expect(tick.x, `${name} x`).toBeGreaterThan(76);
      expect(tick.x, `${name} x`).toBeLessThan(100);
    }
  });

  it("keeps a tick clear of an X that is already typed on the line", () => {
    // V14.5 has an X typed at 72–79.9 in front of eight lines.
    for (const name of ["optionalGpsMonthly", "optionalTintRoamy", "authorizeChauffeurUse"]) {
      expect(v145.checkboxes[name]!.x - 79.9, name).toBeGreaterThan(8);
      expect(108 - v145.checkboxes[name]!.x, name).toBeGreaterThan(8);
    }
    // Lines without one keep the usual place.
    expect(v145.checkboxes.payment_exitFee!.x).toBeCloseTo(80, 0);
  });

  it("still finds the two setup-fee choices when the amounts change", () => {
    const pages = load("contract-v14-5-runs.json").map((page) =>
      page.map((run) => ({ ...run, str: run.str.replace("$735.", "$799.").replace("$357.", "$399.") })),
    );
    const layout = locateContractLayout(pages);
    expect(layout.checkboxes.payment_735).toEqual(v145.checkboxes.payment_735);
    expect(layout.checkboxes.payment_357).toEqual(v145.checkboxes.payment_357);
  });

  it("finds the blanks when a whole line arrives as one run", () => {
    const run = (str: string, x: number, y: number, width: number): TextRun => ({ str, x, y, width, height: 11 });
    const layout = locateContractLayout([
      [
        run("First Name: ____________ Last Name: ____________", 72, 500, 300),
        run("This Agreement is dated this ______________.", 72, 300, 230),
        run("Golden Luxury Auto Host", 72, 200, 120),
        run("Vehicle Owner", 320, 200, 70),
        run("Name:", 320, 180, 28),
        run("X:____________________", 72, 100, 150),
        run("X:____________________", 320, 100, 150),
      ],
    ]);
    const first = layout.fields.firstName!;
    const last = layout.fields.lastName!;
    expect(first.y).toBe(500);
    expect(first.x).toBeGreaterThan(120);
    expect(first.x + first.maxWidth).toBeLessThan(last.x - 40);
    expect(layout.fields.contractDate).toMatchObject({ page: 1 });
    expect(layout.signature).toMatchObject({ page: 1 });
    expect(layout.signature.x).toBeGreaterThan(325);
    expect(layout.fields.vehicleOwner!.x).toBeGreaterThan(348);
    // Nothing else on this page: those answers have no place and are not written.
    expect(layout.fields.vin).toBeNull();
    expect(layout.missing).toContain("vin");
  });

  it("falls back to the V14 positions when the contract has no readable text", () => {
    expect(locateContractLayout([[], []])).toBe(LEGACY_LAYOUT);
    expect(locateContractLayout([])).toBe(LEGACY_LAYOUT);
  });
});

describe("laying an answer out in its slot", () => {
  const slot = (maxWidth: number, align: FieldSlot["align"] = "left"): FieldSlot => ({
    page: 1,
    x: 100,
    y: 500,
    maxWidth,
    align,
  });

  it("writes at full size when there is room", () => {
    expect(placeFieldText("  Tesla ", slot(150))).toEqual([{ text: "Tesla", x: 100, y: 500, size: FIELD_FONT_SIZE }]);
    expect(placeFieldText("   ", slot(150))).toEqual([]);
  });

  it("shrinks a long answer to fit instead of running over the next words", () => {
    const [piece] = placeFieldText("Christopher Montgomery", slot(70.5, "center"));
    expect(piece.size).toBeLessThan(FIELD_FONT_SIZE);
    expect(piece.size).toBeGreaterThanOrEqual(6);
    expect(helveticaWidth(piece.text, piece.size)).toBeLessThanOrEqual(70.5 + 0.01);
    expect(piece.x).toBeCloseTo(100, 1);
  });

  it("centres a short answer in a centred blank", () => {
    const [piece] = placeFieldText("Ann Lee", slot(140, "center"));
    const width = helveticaWidth("Ann Lee", FIELD_FONT_SIZE);
    expect(piece.size).toBe(FIELD_FONT_SIZE);
    expect(piece.x).toBeCloseTo(100 + (140 - width) / 2, 3);
  });

  it("puts month, day and year in their own blanks at one size", () => {
    const date = v145.fields.expectedStartDate!;
    const pieces = placeFieldText("12/25/2026", date);
    expect(pieces.map((p) => p.text)).toEqual(["12", "25", "2026"]);
    expect(new Set(pieces.map((p) => p.size)).size).toBe(1);
    pieces.forEach((piece, i) => {
      const part = date.parts![i];
      expect(piece.x).toBeGreaterThanOrEqual(part.x - 0.01);
      expect(piece.x + helveticaWidth(piece.text, piece.size)).toBeLessThanOrEqual(part.x + part.width + 0.01);
    });
    // Anything that is not month/day/year is written whole, shrunk to the blank.
    const [whole] = placeFieldText("Early January", date);
    expect(whole.text).toBe("Early January");
    expect(helveticaWidth(whole.text, whole.size)).toBeLessThanOrEqual(date.maxWidth + 0.01);
  });
});
