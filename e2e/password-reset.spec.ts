import { expect, test } from "@playwright/test";

const adminEmail = "cattery@royalpuffypurrs.com";
const adminPassword = process.env.ADMIN_PASSWORD;

test.describe("Password reset", () => {
  test("sign-in page links to forgot password", async ({ page }) => {
    await page.goto("/admin/login");

    await page.getByRole("link", { name: /Forgot your password/i }).click();

    await expect(page).toHaveURL(/\/admin\/forgot-password/);
    await expect(
      page.getByRole("heading", { name: /Forgot your password/i }),
    ).toBeVisible();
  });

  test("reset pages are reachable without a session", async ({ request }) => {
    for (const path of ["/admin/forgot-password", "/admin/reset-password"]) {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status()).toBe(200);
    }
  });

  test("shows a neutral confirmation after requesting a link", async ({
    page,
  }) => {
    test.skip(!adminPassword, "ADMIN_PASSWORD is not set for e2e tests");

    await page.goto("/admin/forgot-password");
    await page.getByLabel("Email").fill("someone-else@example.com");
    await page.getByRole("button", { name: /Email me a reset link/i }).click();

    await expect(page.getByRole("status")).toContainText(
      /If that email address belongs to the seller account/i,
    );
  });

  test("rejects an invalid reset link", async ({ page }) => {
    await page.goto("/admin/reset-password?token=not-a-real-token");

    await expect(
      page.getByRole("heading", { name: /Link not valid/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Request a new link/i }),
    ).toBeVisible();
  });

  test("rejects a missing reset link", async ({ page }) => {
    await page.goto("/admin/reset-password");

    await expect(
      page.getByRole("heading", { name: /Link not valid/i }),
    ).toBeVisible();
  });

  test("still rejects a wrong password on the sign-in page", async ({
    page,
  }) => {
    await page.goto("/admin/login");
    await page.getByLabel("Email").fill(adminEmail);
    await page.getByLabel("Password").fill("definitely-wrong-password");
    await page.getByRole("button", { name: /^Sign in$/i }).click();

    await expect(page.getByText(/Invalid email or password/i)).toBeVisible();
  });
});
