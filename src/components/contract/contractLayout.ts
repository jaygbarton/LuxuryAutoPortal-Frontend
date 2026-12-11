/**
 * Where each answer, tick and signature goes on the List Your Car contract.
 *
 * The contract is a PDF that staff can replace at any time (Settings →
 * Contracts Template). A new export moves every blank, so fixed page
 * positions go stale the moment a new version is uploaded. This module reads
 * the contract's own words ("First Name:", "Estimated start date:", the
 * "X:" signature line, each "I agree…" line) and returns positions that
 * follow them.
 *
 * Positions are PDF points with the origin at the bottom-left of the page.
 * A field's `y` is the text baseline. A tick's and the signature's `y` is
 * the vertical centre.
 *
 * No DOM, no PDF library: the caller passes in the text runs pdf.js reads.
 */

export interface TextRun {
  str: string;
  x: number;
  /** Baseline. */
  y: number;
  width: number;
  /** Font size as pdf.js reports it; 0 for a bare space. */
  height: number;
}

export interface FieldSlot {
  page: number;
  x: number;
  y: number;
  /** Room available before the next printed word. Text shrinks to fit. */
  maxWidth: number;
  align: "left" | "center";
  /** A date blank printed as ___/___/____ : one slot per piece. */
  parts?: Array<{ x: number; width: number }>;
}

export interface CheckSlot {
  page: number;
  x: number;
  y: number;
}

export interface SignatureSlot {
  page: number;
  /** Left edge of the signing line. */
  x: number;
  y: number;
  /** Length of the signing line. */
  width: number;
}

export interface ContractLayout {
  /** `null`: the contract has no blank for this answer, so it is not written. */
  fields: Record<string, FieldSlot | null>;
  checkboxes: Record<string, CheckSlot | null>;
  signature: SignatureSlot;
  /** True when the positions were read from the contract's own text. */
  fromDocument: boolean;
  /** Answers and ticks the contract has no place for. */
  missing: string[];
}

export interface PlacedText {
  text: string;
  x: number;
  y: number;
  size: number;
}

export const FIELD_FONT_SIZE = 12;
const MIN_FONT_SIZE = 6;
/** Runs within this many points of each other share a printed line. */
const SAME_LINE = 1;

// ---------------------------------------------------------------------------
// The positions of the original V14 contract. Used only when the contract's
// text cannot be read at all (for example a scanned copy).
// ---------------------------------------------------------------------------

const legacyField = (page: number, x: number, y: number, maxWidth: number): FieldSlot => ({
  page,
  x,
  y,
  maxWidth,
  align: "left",
});

export const LEGACY_LAYOUT: ContractLayout = {
  fields: {
    owner: { page: 1, x: 296, y: 618, maxWidth: 159, align: "center" },
    firstName: legacyField(1, 144, 387, 138),
    lastName: legacyField(1, 360, 387, 180),
    phone: legacyField(1, 144, 377, 138),
    email: legacyField(1, 360, 377, 180),
    vehicleMake: legacyField(1, 114, 307, 132),
    vehicleModel: legacyField(1, 300, 307, 90),
    vehicleTrim: legacyField(1, 440, 307, 100),
    exteriorColor: legacyField(1, 150, 280, 96),
    interiorColor: legacyField(1, 330, 280, 60),
    licensePlate: legacyField(1, 470, 280, 70),
    vin: legacyField(1, 105, 256, 141),
    modelYear: legacyField(1, 290, 256, 100),
    fuelType: legacyField(1, 455, 256, 85),
    expectedStartDate: legacyField(2, 170, 496, 61),
    vehicleMileage: legacyField(3, 190, 192, 80),
    contractDate: legacyField(11, 260, 123, 135),
    vehicleOwner: legacyField(12, 345, 670, 195),
  },
  checkboxes: {
    agreeMaintainInsurance: { page: 10, x: 80, y: 230 },
    agreeSplit730: { page: 10, x: 80, y: 194 },
    agreeParkingFee: { page: 10, x: 80, y: 173 },
    agreeCleaningFee: { page: 10, x: 80, y: 151 },
    agreeCarWashFee: { page: 10, x: 80, y: 129 },
    agreeOwnerReimbursesExpenses: { page: 11, x: 80, y: 712 },
    payment_735: { page: 11, x: 80, y: 642 },
    payment_357: { page: 11, x: 80, y: 606 },
    payment_exitFee: { page: 11, x: 80, y: 571 },
    optionalTintRoamy: { page: 11, x: 80, y: 330 },
    optionalGpsMonthly: { page: 11, x: 80, y: 501 },
    optionalGpsInstall: { page: 11, x: 80, y: 479 },
    optionalAirportDelivery: { page: 11, x: 80, y: 457 },
    optionalHomePickup: { page: 11, x: 80, y: 422 },
    authorizeRelocation: { page: 11, x: 80, y: 265 },
    authorizeOtherPlatforms: { page: 11, x: 80, y: 229 },
    authorizeChauffeurUse: { page: 11, x: 80, y: 194 },
  },
  signature: { page: 12, x: 340, y: 431, width: 160 },
  fromDocument: false,
  missing: [],
};

// ---------------------------------------------------------------------------
// Letter widths (thousandths of the font size) for characters 32–126.
// Times is the contract's own typeface: used to work out where a blank sits
// inside a longer run of text. Helvetica is what the answers are written in.
// ---------------------------------------------------------------------------

const TIMES = [
  250, 333, 408, 500, 500, 833, 778, 180, 333, 333, 500, 564, 250, 333, 250, 278, 500, 500, 500, 500, 500, 500, 500,
  500, 500, 500, 278, 278, 564, 564, 564, 444, 921, 722, 667, 667, 722, 611, 556, 722, 722, 333, 389, 722, 611, 889,
  722, 722, 556, 722, 667, 556, 611, 722, 722, 944, 722, 722, 611, 333, 278, 333, 469, 500, 333, 444, 500, 444, 500,
  444, 333, 500, 500, 278, 278, 500, 278, 778, 500, 500, 500, 500, 333, 389, 278, 500, 500, 722, 500, 500, 444, 480,
  200, 480, 541,
];

const HELVETICA = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833,
  722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556,
  556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334,
  260, 334, 584,
];

const TIMES_OTHER: Record<string, number> = { "“": 444, "”": 444, "‘": 333, "’": 333, "–": 500, "—": 1000 };

function timesWidth(ch: string): number {
  const code = ch.charCodeAt(0);
  if (code >= 32 && code < 127) return TIMES[code - 32];
  return TIMES_OTHER[ch] ?? 500;
}

/** Width of text written in Helvetica (the typeface the answers use). */
export function helveticaWidth(text: string, size: number): number {
  let total = 0;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    total += code >= 32 && code < 127 ? HELVETICA[code - 32] : 556;
  }
  return (total * size) / 1000;
}

// ---------------------------------------------------------------------------
// Printed lines, with the position of every character
// ---------------------------------------------------------------------------

interface Line {
  page: number;
  y: number;
  text: string;
  /** Left and right edge of each character of `text`. */
  x0: number[];
  x1: number[];
}

/** Left and right edge of each character in a run. */
function characterEdges(run: TextRun): Array<[number, number]> {
  const chars = Array.from(run.str);
  const size = run.height > 0 ? run.height : 11;
  const natural = chars.map((ch) => (timesWidth(ch) * size) / 1000);
  const naturalTotal = natural.reduce((a, b) => a + b, 0);
  const spaces = chars.filter((ch) => ch === " ").length;
  let widths = natural;
  if (run.width > 0 && naturalTotal > 0) {
    const extra = run.width - naturalTotal;
    if (spaces > 0 && natural.every((w, i) => chars[i] !== " " || w + extra / spaces > 0)) {
      // A justified line: the stretch is in the spaces, not the letters.
      widths = natural.map((w, i) => (chars[i] === " " ? w + extra / spaces : w));
    } else {
      widths = natural.map((w) => (w * run.width) / naturalTotal);
    }
  }
  const edges: Array<[number, number]> = [];
  let x = run.x;
  for (const w of widths) {
    edges.push([x, x + w]);
    x += w;
  }
  return edges;
}

function buildLines(pages: TextRun[][]): Line[] {
  const lines: Line[] = [];
  pages.forEach((runs, pageIndex) => {
    const groups: Array<{ y: number; runs: TextRun[] }> = [];
    for (const run of runs) {
      if (!run.str) continue;
      const group = groups.find((g) => Math.abs(g.y - run.y) <= SAME_LINE);
      if (group) group.runs.push(run);
      else groups.push({ y: run.y, runs: [run] });
    }
    for (const group of groups) {
      const ordered = [...group.runs].sort((a, b) => a.x - b.x);
      const line: Line = { page: pageIndex + 1, y: group.y, text: "", x0: [], x1: [] };
      for (const run of ordered) {
        const lastEnd = line.x1.length ? line.x1[line.x1.length - 1] : run.x;
        // Two columns on one line arrive as separate runs with nothing
        // between them: keep them apart so words do not run together.
        if (line.text && !/\s$/.test(line.text) && !/^\s/.test(run.str) && run.x - lastEnd > 1) {
          line.text += " ";
          line.x0.push(lastEnd);
          line.x1.push(run.x);
        }
        const edges = characterEdges(run);
        Array.from(run.str).forEach((ch, i) => {
          // Keep one entry per UTF-16 unit so regex indexes line up.
          for (let unit = 0; unit < ch.length; unit++) {
            line.text += ch[unit];
            line.x0.push(edges[i][0]);
            line.x1.push(edges[i][1]);
          }
        });
      }
      if (line.text.trim()) lines.push(line);
    }
  });
  return lines;
}

/** Right edge of the printed text on a page (the right margin). */
function rightMargin(lines: Line[], page: number): number {
  let edge = 0;
  for (const line of lines) {
    if (line.page !== page) continue;
    for (let i = 0; i < line.text.length; i++) {
      if (line.text[i].trim() && line.x1[i] > edge) edge = line.x1[i];
    }
  }
  return edge > 0 ? edge : 540;
}

interface Blank {
  start: number;
  end: number;
}

/** Runs of underscores in a line, from character `from` up to the next word. */
function blanksAfter(line: Line, from: number): Blank[] {
  const blanks: Blank[] = [];
  let i = from;
  while (i < line.text.length) {
    const ch = line.text[i];
    if (ch === "_") {
      let j = i;
      while (j < line.text.length && line.text[j] === "_") j++;
      blanks.push({ start: line.x0[i], end: line.x1[j - 1] });
      i = j;
    } else if (/[A-Za-z0-9]/.test(ch)) {
      break;
    } else {
      i++;
    }
  }
  return blanks;
}

/** Where the next printed word starts after character `from`, if any. */
function nextWordStart(line: Line, from: number): number | null {
  for (let i = from; i < line.text.length; i++) {
    if (/[A-Za-z0-9(“"]/.test(line.text[i])) return line.x0[i];
  }
  return null;
}

function firstMatch(
  lines: Line[],
  pattern: RegExp,
  accept: (line: Line, match: RegExpExecArray) => boolean = () => true,
): { line: Line; match: RegExpExecArray } | null {
  for (const line of lines) {
    const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
    const re = new RegExp(pattern.source, flags);
    let match: RegExpExecArray | null;
    while ((match = re.exec(line.text))) {
      if (accept(line, match)) return { line, match };
      if (match[0].length === 0) re.lastIndex++;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// What to look for
// ---------------------------------------------------------------------------

/** Answers that follow a printed label, in the vehicle details block. */
const LABELLED_FIELDS: Array<[string, RegExp]> = [
  ["firstName", /first\s+name\s*:/i],
  ["lastName", /last\s+name\s*:/i],
  ["phone", /(?:cell|mobile)?\s*phone(?:\s+number)?\s*:/i],
  ["email", /e-?mail(?:\s+address)?\s*:/i],
  ["vehicleMake", /\bmake\s*:/i],
  ["vehicleModel", /\bmodel\s*:/i],
  ["vehicleTrim", /\btrim\s*:/i],
  ["exteriorColor", /(?:colou?r\s+exterior|exterior\s+colou?r)\s*:/i],
  ["interiorColor", /(?:colou?r\s+interior|interior\s+colou?r)\s*:/i],
  ["licensePlate", /license\s+plate(?:\s+number)?\s*:/i],
  ["vin", /\bvin(?:\s+number)?\s*:/i],
  ["modelYear", /\byear\s*:/i],
  ["fuelType", /fuel\s+type\s*:/i],
];

/** The lines the signer ticks. Each starts "I agree…", "I elect…" and so on. */
const TICK_LINES: Array<[string, RegExp]> = [
  ["agreeMaintainInsurance", /maintain full coverage insurance/i],
  ["agreeSplit730", /\d+\s*%\s*-\s*\d+\s*%\s*split/i],
  ["agreeParkingFee", /secured parking fee/i],
  ["agreeCleaningFee", /routine cleaning fee/i],
  ["agreeCarWashFee", /ding repair/i],
  ["agreeOwnerReimbursesExpenses", /agree to reimburse/i],
  ["payment_735", /pay the \$\s*735\b/i],
  ["payment_357", /pay the \$\s*357\b/i],
  ["payment_exitFee", /not pay any setup fees/i],
  ["optionalGpsMonthly", /activate GPS tracking/i],
  ["optionalGpsInstall", /GPS Unit Purchase/i],
  ["optionalAirportDelivery", /Airport Delivery/i],
  ["optionalHomePickup", /pick up car from home/i],
  ["optionalTintRoamy", /Roamy Insurance/i],
  ["authorizeRelocation", /transport my vehicle to different cities/i],
  ["authorizeOtherPlatforms", /list and rent my vehicle on other/i],
  ["authorizeChauffeurUse", /chauffeur services/i],
];

const TICK_LINE_START = /\bI\s+(?:agree|enroll|elect|authorize)\b/;
/** Anything already printed in front of a tick line, such as a typed X. */
const PRINTED_MARK = /^[\sXx✓✔☐☑□_]*$/;

function fieldAfterLabel(lines: Line[], line: Line, match: RegExpExecArray): FieldSlot {
  const labelEnd = match.index + match[0].length;
  const x = line.x1[labelEnd - 1] + 5;
  const next = nextWordStart(line, labelEnd);
  const limit = next !== null ? next - 6 : rightMargin(lines, line.page);
  return { page: line.page, x, y: line.y, maxWidth: Math.max(20, limit - x), align: "left" };
}

function locateOwnerBlank(lines: Line[]): FieldSlot | null {
  const found = firstMatch(lines, /\(\s*[“"']?Owner[”"']?\s*\)/i);
  if (!found) return null;
  const { line, match } = found;
  // The blank is whatever sits between the last word before (“Owner”) and it.
  let wordEnd = match.index - 1;
  while (wordEnd >= 0 && !/[A-Za-z0-9.,)]/.test(line.text[wordEnd])) wordEnd--;
  if (wordEnd < 0) return null;
  const start = line.x1[wordEnd];
  const end = line.x0[match.index];
  if (end - start < 30) return null;
  const underlined = line.text.slice(wordEnd + 1, match.index).includes("_");
  return {
    page: line.page,
    x: start + 3,
    y: line.y + (underlined ? 1.5 : 0),
    maxWidth: end - start - 6,
    align: "center",
  };
}

function locateStartDate(lines: Line[]): FieldSlot | null {
  const found = firstMatch(lines, /start\s+date\s*:/i);
  if (!found) return null;
  const { line, match } = found;
  const labelEnd = match.index + match[0].length;
  const blanks = blanksAfter(line, labelEnd);
  if (blanks.length === 0) return fieldAfterLabel(lines, line, match);
  const first = blanks[0];
  const last = blanks[blanks.length - 1];
  const slot: FieldSlot = {
    page: line.page,
    x: first.start,
    y: line.y + 1.5,
    maxWidth: last.end - first.start,
    align: "left",
  };
  // ___/___/____ : month, day and year each get their own blank.
  if (blanks.length === 3) slot.parts = blanks.map((b) => ({ x: b.start, width: b.end - b.start }));
  return slot;
}

/** A blank that follows a phrase: "Mileage of the Vehicle is ______". */
function locateBlankAfter(lines: Line[], phrase: RegExp): FieldSlot | null | undefined {
  const found = firstMatch(lines, phrase);
  if (!found) return undefined;
  const { line, match } = found;
  const blanks = blanksAfter(line, match.index + match[0].length);
  if (blanks.length === 0) return null;
  const blank = blanks[0];
  return {
    page: line.page,
    x: blank.start + 3,
    y: line.y + 1.5,
    maxWidth: Math.max(20, blank.end - blank.start - 6),
    align: "left",
  };
}

function locateTick(lines: Line[], phrase: RegExp): CheckSlot | null {
  for (const line of lines) {
    const start = TICK_LINE_START.exec(line.text);
    if (!start || !PRINTED_MARK.test(line.text.slice(0, start.index))) continue;
    if (!phrase.test(line.text)) continue;
    const textStart = line.x0[start.index];
    // If the contract already has a mark typed in front of the line, the
    // signer's tick goes between that mark and the sentence, not on top.
    let markEnd: number | null = null;
    for (let i = 0; i < start.index; i++) {
      if (line.text[i].trim()) markEnd = line.x1[i];
    }
    const x = markEnd !== null ? (markEnd + textStart) / 2 : textStart - 28;
    return { page: line.page, x, y: line.y + 3 };
  }
  return null;
}

function locateSignature(lines: Line[]): { signature: SignatureSlot; name: FieldSlot | null } | null {
  // The owner signs in the right-hand column; the host's line is on the left.
  const rightColumn = (line: Line, match: RegExpExecArray) => line.x0[match.index + match[0].search(/\S/)] >= 290;
  const found = firstMatch(lines, /(?:^|\s)X\s*:/, rightColumn);
  if (!found) return null;
  const { line, match } = found;
  const labelEnd = match.index + match[0].length;
  const blanks = blanksAfter(line, labelEnd);
  const signature: SignatureSlot = blanks.length
    ? { page: line.page, x: blanks[0].start, y: line.y + 4.4, width: blanks[0].end - blanks[0].start }
    : { page: line.page, x: line.x1[labelEnd - 1] + 14.7, y: line.y + 4.4, width: 160 };

  const above = lines.filter((l) => l.page === line.page && l.y > line.y);
  const nameLabel = firstMatch(above, /(?:^|\s)Name\s*:/i, rightColumn);
  let name: FieldSlot | null = null;
  if (nameLabel) {
    const end = nameLabel.match.index + nameLabel.match[0].length;
    const x = nameLabel.line.x1[end - 1] + 7;
    name = {
      page: line.page,
      x,
      y: nameLabel.line.y,
      maxWidth: Math.max(20, rightMargin(lines, line.page) - x),
      align: "left",
    };
  }
  return { signature, name };
}

/**
 * Reads the positions from the contract's text. `pages[0]` is page 1.
 * When nothing at all can be read, returns the original V14 positions.
 */
export function locateContractLayout(pages: TextRun[][]): ContractLayout {
  const lines = buildLines(pages);
  const fields: Record<string, FieldSlot | null> = {};
  const checkboxes: Record<string, CheckSlot | null> = {};

  fields.owner = locateOwnerBlank(lines);

  // The labelled answers sit together; look for them on the page that has
  // "First Name:" so a later "Email:" (the host's own) is not picked up.
  const firstName = firstMatch(lines, LABELLED_FIELDS[0][1]);
  const detailLines = firstName ? lines.filter((l) => l.page === firstName.line.page) : lines;
  for (const [name, label] of LABELLED_FIELDS) {
    const found = firstMatch(detailLines, label);
    fields[name] = found ? fieldAfterLabel(lines, found.line, found.match) : null;
  }

  fields.expectedStartDate = locateStartDate(lines);
  fields.vehicleMileage = locateBlankAfter(lines, /mileage of the vehicle is/i) ?? null;
  // No blank after "dated this" means the date is already printed: leave it.
  fields.contractDate = locateBlankAfter(lines, /dated\s+this/i) ?? null;

  for (const [name, phrase] of TICK_LINES) checkboxes[name] = locateTick(lines, phrase);
  // If the setup amounts change, the two "I agree to pay the $… setup" lines
  // are still the first and second payment choices, in that order.
  if (!checkboxes.payment_735 || !checkboxes.payment_357) {
    const setupLines = lines.filter(
      (l) => TICK_LINE_START.test(l.text) && /pay the \$\s*[\d,.]+\s*setup/i.test(l.text),
    );
    const slots = setupLines.map((l) => locateTick([l], /setup/i));
    if (!checkboxes.payment_735 && slots[0]) checkboxes.payment_735 = slots[0];
    if (!checkboxes.payment_357 && slots[1]) checkboxes.payment_357 = slots[1];
  }

  const signing = locateSignature(lines);
  fields.vehicleOwner = signing?.name ?? null;

  const located =
    Object.values(fields).filter(Boolean).length + Object.values(checkboxes).filter(Boolean).length + (signing ? 1 : 0);
  if (located === 0) return LEGACY_LAYOUT;

  const missing = [
    ...Object.keys(fields).filter((name) => !fields[name]),
    ...Object.keys(checkboxes).filter((name) => !checkboxes[name]),
  ];
  return {
    fields,
    checkboxes,
    // A contract is never left unsigned for want of a line: fall back to the
    // bottom-right of the last page.
    signature: signing?.signature ?? { page: Math.max(1, pages.length), x: 340, y: 110, width: 160 },
    fromDocument: true,
    missing,
  };
}

/**
 * Lays an answer out in its slot: shrinks it to fit the room there is, and
 * splits a date across a ___/___/____ blank.
 */
export function placeFieldText(
  value: string,
  slot: FieldSlot,
  measure: (text: string, size: number) => number = helveticaWidth,
): PlacedText[] {
  const text = value.trim();
  if (!text) return [];

  const fit = (piece: string, room: number) => {
    const width = measure(piece, FIELD_FONT_SIZE);
    if (width <= room || width === 0) return FIELD_FONT_SIZE;
    return Math.max(MIN_FONT_SIZE, (FIELD_FONT_SIZE * room) / width);
  };

  if (slot.parts) {
    const pieces = text.split("/");
    if (pieces.length === slot.parts.length && pieces.every((p) => p.trim())) {
      const size = Math.min(...pieces.map((piece, i) => fit(piece.trim(), slot.parts![i].width)));
      return pieces.map((piece, i) => {
        const part = slot.parts![i];
        const width = measure(piece.trim(), size);
        return { text: piece.trim(), x: part.x + Math.max(0, (part.width - width) / 2), y: slot.y, size };
      });
    }
  }

  const size = fit(text, slot.maxWidth);
  const width = measure(text, size);
  const x = slot.align === "center" ? slot.x + Math.max(0, (slot.maxWidth - width) / 2) : slot.x;
  return [{ text, x, y: slot.y, size }];
}

/** The slice of pdf.js this module needs. */
interface PdfDocumentLike {
  numPages: number;
  getPage(pageNumber: number): Promise<{
    getTextContent(): Promise<{ items: unknown[] }>;
  }>;
}

/** Reads every page's text runs from a pdf.js document. */
export async function readTextRuns(pdf: PdfDocumentLike): Promise<TextRun[][]> {
  const pages: TextRun[][] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const runs: TextRun[] = [];
    for (const item of content.items as Array<Record<string, unknown>>) {
      const transform = item.transform as number[] | undefined;
      if (typeof item.str !== "string" || !item.str || !transform) continue;
      runs.push({
        str: item.str,
        x: transform[4],
        y: transform[5],
        width: Number(item.width) || 0,
        height: Number(item.height) || 0,
      });
    }
    pages.push(runs);
  }
  return pages;
}
