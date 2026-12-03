import { expect, test, type Page } from "@playwright/test";

// While the Bonzah API is not answering, renters buy Bonzah trip insurance on bonzah.com in
// Golden Luxury Auto's name, upload proof, and keep going; staff check the proof before pick-up.
const TOKEN = "tok_bonzah_proof";
const quote = { days: 3, rentalCents: 30000, discountCents: 0, lines: [{ code: "rental", label: "3 days", amountCents: 30000 }], feeCents: 0, tripTotalCents: 30000,
  depositCents: 100000, dueNowCents: 130000, includedMiles: 600, dayRates: [], additionalMileCents: 48 };
const customer = { firstName: "Kelsey", lastName: "Reid", email: "kelsey@example.test", phone: "801-555-0100", dateOfBirth: "1995-04-09", address: "1 Main St", city: "Provo", state: "UT", zip: "84601",
  licenseNumber: "D1234567", licenseState: "UT", licenseExpiry: "2029-04-09", employer: "", employerCity: "", employerState: "", employerPhone: "" };
const booking = (insurance: Record<string, unknown> = {}, next = "insurance") => ({
  token: TOKEN, reference: "GLA-TEST", status: "pending", holdExpiresAt: "2099-01-01T00:00:00Z", version: 3,
  car: { id: 5, name: "2023 GMC Yukon XL", year: 2023 }, start: "2026-12-10T10:00", end: "2026-12-13T10:00", timezone: "America/Denver", locationName: "GLA lot",
  extras: [], quote, customer, license: { status: "needs_review", online: false, reason: null },
  insurance: { choice: null, status: "not_started", company: "", policyNumber: "", agent: "", agentPhone: "", reasons: [], protectionLabel: null, protectionCents: 0, policyNumberIssued: null, proofUploaded: false, proofFileName: "", ...insurance },
  agreement: { signed: false, signedAt: null, signedName: null, changedSinceSigning: false }, payment: { status: "unpaid", paidCents: 0 },
  providers: { payment: true, licence: false, insurance: false, rentalInsurance: false, testMode: true },
  rentalInsuranceOptions: [], rentalInsuranceSite: "https://bonzah.com",
  steps: { details: true, license: true, insurance: next !== "insurance", agreement: false, payment: false, next },
});

async function site(page: Page) {
  const uploads: any[] = [], errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route(url => url.pathname.startsWith("/api/"), route => {
    const url = new URL(route.request().url());
    if (url.pathname === `/api/direct-rentals/bookings/${TOKEN}`) return route.fulfill({ json: { booking: booking() } });
    if (url.pathname === `/api/direct-rentals/bookings/${TOKEN}/insurance/bonzah-proof`) {
      uploads.push(route.request().postDataJSON());
      return route.fulfill({ json: { booking: booking({ choice: "bonzah", status: "needs_review", policyNumber: "BZ-77", protectionLabel: "Bonzah rental insurance (bought by renter on bonzah.com)", proofUploaded: true, proofFileName: "bonzah.png" }, "agreement") } });
    }
    if (url.pathname.endsWith("/agreement")) return route.fulfill({ status: 503, json: { success: false, error: "Not in this test" } });
    if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: {} });
    return route.fulfill({ json: {} });
  });
  return { uploads, errors };
}

for (const width of [390, 1280]) test(`renter uploads Bonzah proof and continues at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const state = await site(page);
  await page.goto(`/book/checkout/${TOKEN}`);

  await page.getByRole("radio", { name: /Buy trip insurance from Bonzah/ }).click();
  await expect(page.getByRole("link", { name: "bonzah.com" })).toHaveAttribute("href", "https://bonzah.com");
  await expect(page.getByRole("link", { name: "bonzah.com" })).toHaveAttribute("target", "_blank");
  await expect(page.getByText("enter Golden Luxury Auto")).toBeVisible();

  const upload = page.getByRole("button", { name: "Upload proof and continue" });
  await expect(upload).toBeDisabled();
  // Too large a file is refused on the page, before anything is sent.
  await page.getByTestId("input-bonzah-proof").setInputFiles({ name: "huge.png", mimeType: "image/png", buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
  await expect(page.getByText("That file is larger than 10 MB")).toBeVisible();

  await page.getByTestId("input-bonzah-proof").setInputFiles({ name: "bonzah.png", mimeType: "image/png", buffer: Buffer.from("png bytes") });
  await page.getByLabel("Bonzah policy number (optional)").fill("BZ-77");
  await expect(upload).toBeDisabled(); // still needs the Golden Luxury Auto confirmation
  await page.getByRole("checkbox").click();
  await upload.click();

  await expect.poll(() => state.uploads.length).toBe(1);
  expect(state.uploads[0]).toEqual({ file: `data:image/png;base64,${Buffer.from("png bytes").toString("base64")}`, fileName: "bonzah.png", policyNumber: "BZ-77", boughtInGlaName: true });
  await expect(page.getByText("Bonzah trip insurance · proof uploaded, to be checked")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(state.errors).toEqual([]);
});

test("an iPhone HEIC photo with no file type is still sent as HEIC", async ({ page }) => {
  const state = await site(page);
  await page.goto(`/book/checkout/${TOKEN}`);
  await page.getByRole("radio", { name: /Buy trip insurance from Bonzah/ }).click();
  await page.getByTestId("input-bonzah-proof").setInputFiles({ name: "IMG_0001.HEIC", mimeType: "", buffer: Buffer.from("heic bytes") });
  await page.getByRole("checkbox").click();
  await page.getByRole("button", { name: "Upload proof and continue" }).click();
  await expect.poll(() => state.uploads.length).toBe(1);
  expect(state.uploads[0].file).toBe(`data:image/heic;base64,${Buffer.from("heic bytes").toString("base64")}`);
});
