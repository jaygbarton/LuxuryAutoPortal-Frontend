import { expect, test, type Page } from "@playwright/test";

// Every renter sends two insurance proofs before signing: Bonzah trip insurance bought in their own name
// on Golden Luxury Auto's Bonzah page, and their own insurance card or policy. Staff check both before pick-up.
const TOKEN = "tok_bonzah_proof";
const quote = { days: 3, rentalCents: 30000, discountCents: 0, lines: [{ code: "rental", label: "3 days", amountCents: 30000 }], feeCents: 0, tripTotalCents: 30000,
  depositCents: 100000, dueNowCents: 130000, includedMiles: 600, dayRates: [], additionalMileCents: 48 };
const customer = { firstName: "Kelsey", lastName: "Reid", email: "kelsey@example.test", phone: "801-555-0100", dateOfBirth: "1995-04-09", address: "1 Main St", city: "Provo", state: "UT", zip: "84601",
  licenseNumber: "D1234567", licenseState: "UT", licenseExpiry: "2029-04-09", employer: "", employerCity: "", employerState: "", employerPhone: "" };
const booking = (insurance: Record<string, unknown> = {}, next = "insurance") => ({
  token: TOKEN, reference: "GLA-TEST", status: "pending", holdExpiresAt: "2099-01-01T00:00:00Z", version: 3,
  car: { id: 5, name: "2023 GMC Yukon XL", year: 2023 }, start: "2026-12-10T10:00", end: "2026-12-13T10:00", timezone: "America/Denver", locationName: "GLA lot",
  extras: [], quote, customer, license: { status: "needs_review", online: false, reason: null },
  insurance: { choice: null, status: "not_started", company: "", policyNumber: "", agent: "", agentPhone: "", reasons: [], protectionLabel: null, protectionCents: 0, policyNumberIssued: null, proofUploaded: false, proofFileName: "", bonzahPolicyNumber: "", ownProofUploaded: false, ownProofFileName: "", covered: false, needsBoth: true, ...insurance },
  agreement: { signed: false, signedAt: null, signedName: null, changedSinceSigning: false }, payment: { status: "unpaid", paidCents: 0 },
  providers: { payment: true, licence: false, insurance: false, rentalInsurance: false, testMode: true },
  rentalInsuranceOptions: [], rentalInsuranceSite: "https://goldenluxuryauto.bonzah.com/",
  steps: { details: true, license: true, insurance: next !== "insurance", agreement: false, payment: false, next },
});

const BONZAH_IN = { choice: "bonzah", protectionLabel: "Bonzah rental insurance (bought by renter on Golden Luxury Auto's Bonzah page)", proofUploaded: true, proofFileName: "bonzah.png", bonzahPolicyNumber: "BZ-77", covered: true };
const OWN_IN = { company: "State Farm", policyNumber: "P-123", ownProofUploaded: true, ownProofFileName: "card.jpg" };

async function site(page: Page) {
  const uploads: any[] = [], cards: any[] = [], errors: string[] = [];
  let bonzah = false, own = false;
  // As the server does: the step is complete, and waits for staff, only once both proofs are in.
  const current = () => booking({ ...(bonzah ? BONZAH_IN : own ? { choice: "own" } : {}), ...(own ? OWN_IN : {}), status: bonzah && own ? "needs_review" : bonzah || own ? "pending" : "not_started" }, bonzah && own ? "agreement" : "insurance");
  page.on("pageerror", e => errors.push(e.message));
  await page.route(url => url.pathname.startsWith("/api/"), route => {
    const url = new URL(route.request().url());
    if (url.pathname === `/api/direct-rentals/bookings/${TOKEN}`) return route.fulfill({ json: { booking: current() } });
    if (url.pathname === `/api/direct-rentals/bookings/${TOKEN}/insurance/bonzah-proof`) { uploads.push(route.request().postDataJSON()); bonzah = true; return route.fulfill({ json: { booking: current() } }); }
    if (url.pathname === `/api/direct-rentals/bookings/${TOKEN}/insurance/manual`) { cards.push(route.request().postDataJSON()); own = true; return route.fulfill({ json: { booking: current() } }); }
    if (url.pathname.endsWith("/agreement")) return route.fulfill({ status: 503, json: { success: false, error: "Not in this test" } });
    if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: {} });
    return route.fulfill({ json: {} });
  });
  return { uploads, cards, errors };
}

for (const width of [390, 1280]) test(`renter sends both insurance proofs and continues at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const state = await site(page);
  await page.goto(`/book/checkout/${TOKEN}`);

  const bonzah = page.locator("[data-insurance-part=bonzah]"), own = page.locator("[data-insurance-part=own]");
  await expect(page.getByText("Every rental needs two things")).toBeVisible();
  // The renter is sent to Golden Luxury Auto's own Bonzah page, to buy in their own name.
  const link = bonzah.getByRole("link", { name: "goldenluxuryauto.bonzah.com" });
  await expect(link).toHaveAttribute("href", "https://goldenluxuryauto.bonzah.com/");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(bonzah.getByText("Buy it in your own name, the name on your driver's license.")).toBeVisible();
  await expect(bonzah.getByText("Use this page, not Bonzah's main website, so your order reaches us.")).toBeVisible();
  await expect(bonzah.getByText("I bought this insurance on Golden Luxury Auto's Bonzah page, in my own name, for the dates of this trip.")).toBeVisible();
  await expect(bonzah.getByText("as the rental company")).toHaveCount(0);
  await expect(bonzah.getByText("choose Golden Luxury Auto")).toHaveCount(0);
  // Nothing on the page runs off the side of the screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  if (process.env.BONZAH_SCREENSHOT_DIR) await bonzah.screenshot({ path: `${process.env.BONZAH_SCREENSHOT_DIR}/bonzah-step-${width}.png` });

  const upload = bonzah.getByRole("button", { name: "Upload Bonzah proof" });
  await expect(upload).toBeDisabled();
  // Too large a file is refused on the page, before anything is sent.
  await page.getByTestId("input-bonzah-proof").setInputFiles({ name: "huge.png", mimeType: "image/png", buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
  await expect(bonzah.getByText("That file is larger than 10 MB")).toBeVisible();

  await page.getByTestId("input-bonzah-proof").setInputFiles({ name: "bonzah.png", mimeType: "image/png", buffer: Buffer.from("png bytes") });
  await bonzah.getByLabel("Bonzah policy number (optional)").fill("BZ-77");
  await expect(upload).toBeDisabled(); // still needs the renter to confirm where and how they bought it
  await bonzah.getByRole("checkbox").click();
  await upload.click();

  await expect.poll(() => state.uploads.length).toBe(1);
  expect(state.uploads[0]).toEqual({ file: `data:image/png;base64,${Buffer.from("png bytes").toString("base64")}`, fileName: "bonzah.png", policyNumber: "BZ-77", boughtOnGlaPage: true });
  // The Bonzah proof alone does not finish the step: the renter's own insurance is still needed.
  await expect(bonzah).toHaveAttribute("data-received", "yes");
  await expect(bonzah.getByText("Proof received (bonzah.png)")).toBeVisible();
  await expect(own).toHaveAttribute("data-received", "no");
  await expect(page.getByText("One more to go: your own auto insurance.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  const send = own.getByRole("button", { name: "Upload insurance card" });
  await own.getByLabel("Insurance company").fill("State Farm");
  await own.getByLabel("Policy number").fill("P-123");
  await expect(send).toBeDisabled(); // the card or policy itself is required
  await page.getByTestId("input-own-insurance-proof").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("no") });
  await expect(own.getByText("Choose a photo (JPG, PNG, HEIC) or a PDF.")).toBeVisible();
  await page.getByTestId("input-own-insurance-proof").setInputFiles({ name: "card.jpg", mimeType: "image/jpeg", buffer: Buffer.from("jpeg bytes") });
  await send.click();

  await expect.poll(() => state.cards.length).toBe(1);
  expect(state.cards[0]).toEqual({ insuranceCompany: "State Farm", insurancePolicyNumber: "P-123", insuranceAgent: "", insuranceAgentPhone: "", file: `data:image/jpeg;base64,${Buffer.from("jpeg bytes").toString("base64")}`, fileName: "card.jpg" });
  // Both are in: the insurance step closes and the agreement is next.
  await expect(page.getByText("Own insurance (State Farm) and Bonzah trip insurance · to be checked")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(state.errors).toEqual([]);
});

test("the two proofs can be sent in either order", async ({ page }) => {
  const state = await site(page);
  await page.goto(`/book/checkout/${TOKEN}`);
  const bonzah = page.locator("[data-insurance-part=bonzah]"), own = page.locator("[data-insurance-part=own]");
  await own.getByLabel("Insurance company").fill("State Farm");
  await own.getByLabel("Policy number").fill("P-123");
  await page.getByTestId("input-own-insurance-proof").setInputFiles({ name: "policy.pdf", mimeType: "application/pdf", buffer: Buffer.from("pdf bytes") });
  await own.getByRole("button", { name: "Upload insurance card" }).click();
  await expect(own).toHaveAttribute("data-received", "yes");
  await expect(own.getByText("Insurance card received (card.jpg): State Farm, policy P-123.")).toBeVisible();
  await expect(page.getByText("One more to go: your Bonzah trip insurance.")).toBeVisible();
  await page.getByTestId("input-bonzah-proof").setInputFiles({ name: "bonzah.png", mimeType: "image/png", buffer: Buffer.from("png bytes") });
  await bonzah.getByRole("checkbox").click();
  await bonzah.getByRole("button", { name: "Upload Bonzah proof" }).click();
  await expect(page.getByText("Own insurance (State Farm) and Bonzah trip insurance · to be checked")).toBeVisible();
  expect(state.cards).toHaveLength(1); expect(state.uploads).toHaveLength(1);
  expect(state.errors).toEqual([]);
});

test("an iPhone HEIC photo with no file type is still sent as HEIC", async ({ page }) => {
  const state = await site(page);
  await page.goto(`/book/checkout/${TOKEN}`);
  const bonzah = page.locator("[data-insurance-part=bonzah]");
  await page.getByTestId("input-bonzah-proof").setInputFiles({ name: "IMG_0001.HEIC", mimeType: "", buffer: Buffer.from("heic bytes") });
  await bonzah.getByRole("checkbox").click();
  await bonzah.getByRole("button", { name: "Upload Bonzah proof" }).click();
  await expect.poll(() => state.uploads.length).toBe(1);
  expect(state.uploads[0].file).toBe(`data:image/heic;base64,${Buffer.from("heic bytes").toString("base64")}`);
});
