import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";

// Signing the List Your Car contract: every answer, tick and the signature has to land on its own
// blank in whatever contract version staff have uploaded. The contract built here deliberately
// has its blanks somewhere the original V14 never had them, with the signature block on page 2.
//
// To look at a real contract file instead: CONTRACT_PDF=/path/to.pdf CONTRACT_SHOTS=/some/dir
// (saves the signed PDF and pictures of the preview; the position checks that need the made-up
// contract's own numbers are skipped).

const require = createRequire(import.meta.url);
const REAL_PDF = process.env.CONTRACT_PDF;
const SHOTS = process.env.CONTRACT_SHOTS;
const PAGE_HEIGHT = 792;

const TICK_LINES: Array<[string, string, string]> = [
  // [tick name, checkbox id on the form, sentence in the contract]
  ["agreeMaintainInsurance", "agree-maintain-insurance", "I agree to maintain full coverage insurance on my vehicle."],
  ["agreeSplit730", "agree-split-730", "I agree with the 70%-30% split as explained in the previous pages above."],
  ["agreeParkingFee", "agree-parking-fee", "I agree to pay a $100/month secured parking fee."],
  ["agreeCleaningFee", "agree-cleaning-fee", "I agree to pay a $25/month routine cleaning fee"],
  ["agreeCarWashFee", "agree-carwash-fee", "I agree to pay a $499/a year for ding repair and car detailing fee"],
  ["agreeOwnerReimbursesExpenses", "agree-owner-expenses", "I agree to reimburse GLA for any expenses paid on behalf of the vehicle."],
  ["payment_735", "payment-735", "I agree to pay the $735. setup and will not need to pay the early exit fee."],
  ["payment_357", "payment-357", "I agree to pay the $357. setup and will not need to pay the early exit fee."],
  ["payment_exitFee", "payment-exit-fee", "I agree to not pay any setup fees and consent to pay $1,000. early exit fee."],
  ["optionalGpsMonthly", "optional-gps", "I enroll to activate GPS tracking service for $8.99/month."],
  ["optionalGpsInstall", "optional-gps-install", "I elect to pay a one-time GPS Unit Purchase & Installation fee of $199."],
  ["optionalAirportDelivery", "optional-airport", "I elect to use Airport Delivery and Pick-Up services at $25/ each way."],
  ["optionalHomePickup", "optional-home-pickup", "I elect to use pick up car from home or dealership or for oil changes."],
  ["optionalTintRoamy", "optional-rome-insurance", "I elect to enroll in the Roamy Insurance plan at $140 a month."],
  ["authorizeRelocation", "optional-relocation", "I authorize GLA to transport my vehicle to different cities within the U.S."],
  ["authorizeOtherPlatforms", "optional-other-platforms", "I authorize GLA to list and rent my vehicle on other websites or apps."],
  ["authorizeChauffeurUse", "optional-chauffeur", "I authorize GLA to use my vehicle for transportation and chauffeur services."],
];
const TICK_TEXT_X = 108;
const tickBaseline = (index: number) => 430 - index * 16;
/** Lines that already have an X typed in front of them, as the December 2026 contract does. */
const PRE_MARKED = new Set(["optionalGpsMonthly", "authorizeChauffeurUse"]);
const SIGN_LINE = { page: 2, labelX: 314, baseline: 560 };

async function madeUpContract(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const body = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const first = doc.addPage([612, PAGE_HEIGHT]);
  const put = (page: typeof first, text: string, x: number, y: number, font = body) => page.drawText(text, { x, y, size: 11, font });

  put(first, "This Agreement is between Golden Luxury Auto (“Host”) and", 72, 700);
  put(first, "(“Owner”). Owner and Host", 420, 700);
  const labels: Array<[string, number, number]> = [
    ["First Name:", 72, 640], ["Last Name:", 300, 640], ["Cell Phone:", 72, 622], ["Email:", 300, 622],
    ["Make:", 72, 590], ["Model:", 250, 590], ["Trim:", 400, 590],
    ["Color Exterior:", 72, 570], ["Color Interior:", 250, 570], ["License Plate:", 400, 570],
    ["Vin:", 72, 550], ["Year:", 250, 550], ["Fuel Type:", 400, 550],
  ];
  for (const [text, x, y] of labels) put(first, text, x, y, bold);
  put(first, "Estimated start date: ___/___/____ Estimated end date: Twenty Four Months from Start Date.", 72, 500);
  put(first, "Mileage of the Vehicle is _____________ at the time of commencement of this Agreement.", 72, 470);
  TICK_LINES.forEach(([name, , sentence], index) => {
    if (PRE_MARKED.has(name)) put(first, "X", 72, tickBaseline(index));
    put(first, sentence, TICK_TEXT_X, tickBaseline(index));
  });

  const second = doc.addPage([612, PAGE_HEIGHT]);
  put(second, "This Agreement is dated this ___________________________.", 110, 700);
  put(second, "Golden Luxury Auto Host", 100, 650, bold);
  put(second, "Vehicle Owner", 314, 650, bold);
  put(second, "Name :A Host", 78, 630);
  put(second, "Email: host@example.com", 78, 616);
  put(second, "Name:", 314, 630);
  put(second, "X:_________________________________", 78, SIGN_LINE.baseline, bold);
  put(second, "X:______________________________", SIGN_LINE.labelX, SIGN_LINE.baseline, bold);
  return Buffer.from(await doc.save());
}

const applicant = {
  id: 7, firstNameOwner: "Jordan", lastNameOwner: "Rivera", emailOwner: "jordan.rivera@example.com", phoneOwner: "801-555-0142",
  contractStatus: "sent", vehicleMake: "Tesla", vehicleModel: "Model Y", vehicleTrim: "Long Range", vehicleYear: "2024",
  vinNumber: "5YJYGDEE1MF123456", licensePlate: "UT 4X9 22B", exteriorColor: "Pearl White", interiorColor: "Black", fuelType: "Electric",
  expectedStartDate: "2027-01-15", vehicleMiles: "12,480",
};

interface Run { str: string; page: number; x: number; y: number; width: number }

async function textRuns(pdf: Buffer): Promise<Run[]> {
  const pdfjs = await import(pathToFileURL(require.resolve("pdfjs-dist/legacy/build/pdf.mjs")).href);
  const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf), useSystemFonts: true, verbosity: 0 }).promise;
  const runs: Run[] = [];
  for (let page = 1; page <= doc.numPages; page++) {
    const content = await (await doc.getPage(page)).getTextContent();
    for (const item of content.items as Array<{ str?: string; transform: number[]; width: number }>) {
      if (item.str && item.str.trim()) runs.push({ str: item.str, page, x: item.transform[4], y: item.transform[5], width: item.width });
    }
  }
  return runs;
}

async function openContract(page: Page, contract: Buffer) {
  const errors: string[] = [];
  const signed: { pdf: Buffer | null } = { pdf: null };
  page.on("pageerror", (error) => errors.push(error.message));
  // The PDF reader's worker comes from a CDN in production; serve the installed copy here.
  await page.route((url) => url.hostname === "unpkg.com", (route) =>
    route.fulfill({ contentType: "text/javascript", body: readFileSync(new URL("../node_modules/react-pdf/node_modules/pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url)) }));
  await page.route((url) => url.pathname.startsWith("/api/"), (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/contract/validate/sample-token") return route.fulfill({ json: { success: true, data: applicant } });
    if (url.pathname === "/api/agreement-templates/client/current") return route.fulfill({ contentType: "application/pdf", body: contract });
    if (url.pathname === "/api/contract/sign/sample-token") {
      const body = route.request().postDataBuffer()!;
      signed.pdf = body.subarray(body.indexOf("%PDF-"), body.lastIndexOf("%%EOF") + 5);
      return route.fulfill({ json: { success: true } });
    }
    if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: {} });
    return route.fulfill({ json: [] });
  });
  await page.goto("/sign-contract/sample-token");
  await expect(page.locator('[data-contract-field="firstName"]')).toHaveText("Jordan", { timeout: 30_000 });
  return { errors, signed };
}

/** Where an element's centre (or a point inside it) sits on its contract page, in PDF points. */
async function onPage(page: Page, selector: string, anchor: "centre" | "left-baseline" = "centre") {
  return page.locator(selector).first().evaluate((element, anchorAt) => {
    // The sheet is the drawn page itself: on a phone its wrapper is narrower than the page and scrolls.
    const sheet = element.parentElement!.querySelector("canvas")!.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    const scale = sheet.width / 612;
    const x = anchorAt === "centre" ? box.left + box.width / 2 : box.left;
    // Preview text is shifted up by 85% of its height so its baseline is on the target.
    const y = anchorAt === "centre" ? box.top + box.height / 2 : box.top + box.height * 0.85;
    return { x: (x - sheet.left) / scale, y: 792 - (y - sheet.top) / scale, pageWidth: sheet.width };
  }, anchor);
}

async function fillAndSign(page: Page) {
  for (const id of ["agree-maintain-insurance", "agree-split-730", "agree-parking-fee", "agree-cleaning-fee", "agree-carwash-fee", "agree-owner-expenses",
    "optional-gps", "optional-rome-insurance", "optional-chauffeur"]) await page.locator(`#${id}`).click();
  await page.locator("#payment-357").click();
  await page.getByPlaceholder("Type your full name").fill("Jordan Rivera");
}

for (const width of [390, 1280]) test.describe(`signing the contract at ${width}px`, () => {
  test.use({ viewport: { width, height: 900 }, timezoneId: "America/Denver" });

  test("answers, ticks and the signature land on this contract's own blanks, in the preview and in the saved PDF", async ({ page }) => {
    const contract = REAL_PDF ? readFileSync(REAL_PDF) : await madeUpContract();
    const { errors, signed } = await openContract(page, contract);
    await fillAndSign(page);

    // The date the signer picked is the date shown: the 15th, not the day before.
    await expect(page.getByText("Will appear as: 01/15/2027")).toBeVisible();
    await expect(page.locator('[data-contract-field="expectedStartDate"]')).toHaveText(["01", "15", "2027"]);

    if (!REAL_PDF) {
      // Preview: each answer starts just after its label, on the label's line.
      const first = await onPage(page, '[data-contract-field="firstName"]', "left-baseline");
      expect(first.x).toBeGreaterThan(72 + 50);
      expect(first.x).toBeLessThan(72 + 75);
      expect(Math.abs(first.y - 640)).toBeLessThan(1.5);
      const plate = await onPage(page, '[data-contract-field="licensePlate"]', "left-baseline");
      expect(plate.x).toBeGreaterThan(400 + 60);
      expect(Math.abs(plate.y - 570)).toBeLessThan(1.5);
      // The owner's name sits in the gap before (“Owner”).
      const owner = await onPage(page, '[data-contract-field="owner"]');
      expect(owner.x).toBeGreaterThan(340);
      expect(owner.x).toBeLessThan(420);
      expect(Math.abs(owner.y - 703)).toBeLessThan(3);

      // Preview: each tick is beside its own sentence; one already marked with an X gets the tick after the X.
      for (const [name] of TICK_LINES) {
        const index = TICK_LINES.findIndex(([n]) => n === name);
        const shown = await page.locator(`[data-contract-tick="${name}"]`).count();
        const wanted = ["agreeMaintainInsurance", "agreeSplit730", "agreeParkingFee", "agreeCleaningFee", "agreeCarWashFee", "agreeOwnerReimbursesExpenses",
          "payment_357", "optionalGpsMonthly", "optionalTintRoamy", "authorizeChauffeurUse"].includes(name);
        expect(shown, name).toBe(wanted ? 1 : 0);
        if (!wanted) continue;
        const tick = await onPage(page, `[data-contract-tick="${name}"]`);
        expect(Math.abs(tick.y - (tickBaseline(index) + 3)), `${name} line`).toBeLessThan(1.5);
        if (PRE_MARKED.has(name)) { expect(tick.x, name).toBeGreaterThan(84); expect(tick.x, name).toBeLessThan(102); }
        else expect(Math.abs(tick.x - (TICK_TEXT_X - 28)), name).toBeLessThan(1.5);
      }

      // Preview: the typed signature is centred on the owner's line on page 2 (underline from about 326 to 491).
      const signature = await onPage(page, '[data-contract-signature="typed"]');
      expect(Math.abs(signature.x - 408)).toBeLessThan(4);
      expect(Math.abs(signature.y - (SIGN_LINE.baseline + 4.4))).toBeLessThan(2);
    }
    if (SHOTS) {
      await page.evaluate(() => document.fonts.ready);
      const sheets = page.locator(".react-pdf__Page");
      for (let i = 0; i < (await sheets.count()); i++) await sheets.nth(i).locator("xpath=..").screenshot({ path: `${SHOTS}/preview-${width}-page-${String(i + 1).padStart(2, "0")}.png` });
    }

    await page.getByRole("button", { name: "Submit" }).click();
    await expect(page.getByRole("heading", { name: "Contract signed" })).toBeVisible({ timeout: 30_000 });
    expect(signed.pdf, "the signed contract was sent").not.toBeNull();
    if (SHOTS) writeFileSync(`${SHOTS}/signed-${width}.pdf`, signed.pdf!);

    // Saved PDF: each answer is written just after its label, on the label's baseline.
    const runs = await textRuns(signed.pdf!);
    const after = (label: string, answer: string) => {
      const labelRun = runs.find((run) => run.str.trim() === label && run.x < 500);
      const answerRun = runs.find((run) => run.str === answer && labelRun && run.page === labelRun.page && Math.abs(run.y - labelRun.y) < 2);
      expect(labelRun, `label ${label}`).toBeTruthy();
      expect(answerRun, `${answer} on the ${label} line`).toBeTruthy();
      const gap = answerRun!.x - (labelRun!.x + labelRun!.width);
      expect(gap, `${answer} after ${label}`).toBeGreaterThan(2);
      expect(gap, `${answer} after ${label}`).toBeLessThan(12);
    };
    after("First Name:", "Jordan");
    after("Last Name:", "Rivera");
    after("Cell Phone:", "801-555-0142");
    after("Email:", "jordan.rivera@example.com");
    after("Make:", "Tesla");
    after("Model:", "Model Y");
    after("Trim:", "Long Range");
    after("Color Exterior:", "Pearl White");
    after("Color Interior:", "Black");
    after("License Plate:", "UT 4X9 22B");
    after("Vin:", "5YJYGDEE1MF123456");
    after("Year:", "2024");
    after("Fuel Type:", "Electric");
    // The owner's printed name is beside the owner's "Name:" in the signature block (right-hand column).
    const ownerLabel = runs.filter((run) => run.str.trim() === "Name:" && run.x > 290)[0];
    const printedName = runs.find((run) => run.str === "Jordan Rivera" && run.page === ownerLabel.page && Math.abs(run.y - ownerLabel.y) < 2);
    expect(printedName, "owner's name beside Name:").toBeTruthy();
    // Month, day and year each sit in their own blank on the start-date line.
    const dateLine = runs.find((run) => /Estimated start date/.test(run.str))!;
    for (const piece of ["01", "15", "2027"]) {
      expect(runs.some((run) => run.str === piece && run.page === dateLine.page && Math.abs(run.y - dateLine.y) < 3 && run.x > 160 && run.x < 230), `date piece ${piece}`).toBe(true);
    }
    const mileageLine = runs.find((run) => /Mileage of the Vehicle is/.test(run.str))!;
    expect(runs.some((run) => run.str === "12,480" && run.page === mileageLine.page && Math.abs(run.y - mileageLine.y) < 3)).toBe(true);
    expect(errors).toEqual([]);
  });
});

test.describe("a signature drawn on a phone", () => {
  // A phone's drawing pad has three times the pixels of a laptop's; the signature must still fit the line.
  test.use({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 3, timezoneId: "America/Denver" });

  test("is fitted to the owner's signing line instead of spilling across the page", async ({ page }) => {
    const contract = REAL_PDF ? readFileSync(REAL_PDF) : await madeUpContract();
    const { errors, signed } = await openContract(page, contract);
    await fillAndSign(page);
    await page.getByRole("tab", { name: "Draw" }).click();
    const pad = page.locator("canvas.h-32");
    await pad.scrollIntoViewIfNeeded();
    const box = (await pad.boundingBox())!;
    await page.mouse.move(box.x + 30, box.y + 90);
    await page.mouse.down();
    for (const [dx, dy] of [[80, 30], [130, 100], [180, 25], [230, 95], [box.width - 30, 40]]) await page.mouse.move(box.x + dx, box.y + dy, { steps: 6 });
    await page.mouse.up();

    const drawn = page.locator('[data-contract-signature="drawn"]');
    await expect(drawn).toHaveCount(1);
    const placed = await drawn.evaluate((element) => {
      const sheet = element.parentElement!.querySelector("canvas")!.getBoundingClientRect();
      const image = element.getBoundingClientRect();
      const scale = sheet.width / 612;
      return { left: (image.left - sheet.left) / scale, right: (image.right - sheet.left) / scale, height: image.height / scale,
        middle: 792 - (image.top + image.height / 2 - sheet.top) / scale };
    });
    expect(placed.height).toBeLessThanOrEqual(45.5);
    expect(placed.right - placed.left).toBeLessThanOrEqual(180);
    if (!REAL_PDF) {
      expect(placed.left).toBeGreaterThan(SIGN_LINE.labelX);
      expect(placed.right).toBeLessThan(500);
      expect(Math.abs(placed.middle - (SIGN_LINE.baseline + 4.4))).toBeLessThan(2);
    }
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(page.getByRole("heading", { name: "Contract signed" })).toBeVisible({ timeout: 30_000 });
    if (SHOTS) writeFileSync(`${SHOTS}/signed-drawn.pdf`, signed.pdf!);

    // The saved contract opens and still has every page at its own size.
    const saved = await PDFDocument.load(signed.pdf!);
    const sizes = saved.getPages().map((sheet) => sheet.getSize());
    expect(sizes.every((size) => size.width === 612 && size.height === PAGE_HEIGHT)).toBe(true);
    expect(errors).toEqual([]);
  });
});
