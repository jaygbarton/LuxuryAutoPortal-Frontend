import { expect, test, type Page } from "@playwright/test";

/** The site with every service page switched on (or the listed ones switched off) and a contact inbox that records what it is sent. */
async function site(page: Page, off: string[] = []) {
  const sent: any[] = [];
  await page.route(url => url.pathname.startsWith("/api/"), route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/public-page-status") {
      const path = url.searchParams.get("path") ?? "";
      return route.fulfill({ json: { path, isPublic: !off.includes(path), canPreview: false } });
    }
    if (url.pathname === "/api/contact") { sent.push(route.request().postDataJSON()); return route.fulfill({ status: 201, json: { success: true } }); }
    if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ status: 401, json: {} });
    return route.fulfill({ json: [] });
  });
  return sent;
}

async function subjects(page: Page) {
  await page.getByTestId("select-contact-subject").click();
  const labels = await page.getByRole("option").allTextContents();
  await page.keyboard.press("Escape");
  return labels.map(label => label.trim());
}

test("the contact form lists every service people write in about, and sends the chosen subject", async ({ page }) => {
  const sent = await site(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/salt-lake-city/contact");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Rental and vehicle management help", { timeout: 15000 });
  // The site's dropdowns list their choices in alphabetical order.
  await expect.poll(() => subjects(page)).toEqual([
    "Careers", "Cars for Sale", "Chauffeur Service", "Co-Host Program", "Cybercab", "Detail Shop", "EV Charging",
    "Listing Your Car", "One-Way Rentals", "Rent A Car", "Select", "Something Else",
  ]);

  await page.getByTestId("input-contact-name").fill("Test Visitor");
  await page.getByTestId("input-contact-email").fill("visitor@example.test");
  await page.getByTestId("textarea-contact-message").fill("I would like to know more about co-hosting in my city.");
  // Nothing is sent until a subject is chosen.
  await page.getByTestId("button-send-message").click();
  await expect(page.getByText("Subject is required")).toBeVisible();
  expect(sent).toEqual([]);

  await page.getByTestId("select-contact-subject").click();
  await page.getByRole("option", { name: "Co-Host Program" }).click();
  await page.getByTestId("button-send-message").click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ name: "Test Visitor", email: "visitor@example.test", subject: "co-host program", message: "I would like to know more about co-hosting in my city." });

  // "Something Else" still lets the visitor write their own subject.
  await page.getByTestId("input-contact-name").fill("Test Visitor");
  await page.getByTestId("input-contact-email").fill("visitor@example.test");
  await page.getByTestId("textarea-contact-message").fill("A question about something not on the list.");
  await page.getByTestId("select-contact-subject").click();
  await page.getByRole("option", { name: "Something Else" }).click();
  await page.getByTestId("input-contact-custom-subject").fill("Film shoot");
  await page.getByTestId("button-send-message").click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1].subject).toBe("Film shoot");
});

test("a link can open the form with its subject chosen; a subject is not offered where its page is not", async ({ page }) => {
  const sent = await site(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/salt-lake-city/contact?subject=cybercab");
  await expect(page.getByTestId("select-contact-subject")).toContainText("Cybercab", { timeout: 15000 });
  await page.getByTestId("input-contact-name").fill("Test Visitor");
  await page.getByTestId("input-contact-email").fill("visitor@example.test");
  await page.getByTestId("textarea-contact-message").fill("When will the program start in Salt Lake City?");
  await page.getByTestId("button-send-message").click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].subject).toBe("cybercab");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // Wilmington has no Cybercab or Cars for Sale page, so neither is offered there and the link is ignored.
  await page.goto("/wilmington-nc/contact?subject=cybercab");
  await expect(page.getByTestId("select-contact-subject")).toContainText("Select", { timeout: 15000 });
  const offered = await subjects(page);
  expect(offered).toContain("Co-Host Program");
  expect(offered).not.toContain("Cybercab");
  expect(offered).not.toContain("Cars for Sale");
});

test("a service that is switched off is not offered as a subject", async ({ page }) => {
  await site(page, ["/salt-lake-city/cybercab", "/salt-lake-city/co-hosting-partnership", "/one-way-rentals"]);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/salt-lake-city/contact");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15000 });
  expect(await subjects(page)).toEqual(["Careers", "Cars for Sale", "Chauffeur Service", "Detail Shop", "EV Charging", "Listing Your Car", "Rent A Car", "Select", "Something Else"]);
});
