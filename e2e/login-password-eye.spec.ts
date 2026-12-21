import { expect, test } from "@playwright/test";

test("the login eye shows and hides the password without submitting or losing it", async ({ page }) => {
  let sent: unknown = null;
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/login") {
      sent = route.request().postDataJSON();
      return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "Invalid credentials" }) });
    }
    return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "Unauthorized" }) });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/login");

  const password = page.getByTestId("input-password");
  await page.getByTestId("input-email").fill("owner@example.test");
  await password.fill("Sample#Pass1");
  await expect(password).toHaveAttribute("type", "password");

  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toHaveValue("Sample#Pass1");

  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(password).toHaveAttribute("type", "password");
  expect(sent).toBeNull();

  await page.getByRole("button", { name: "Show password" }).click();
  await password.press("Enter");
  await expect.poll(() => sent).toEqual({ email: "owner@example.test", password: "Sample#Pass1" });
});
