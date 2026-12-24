import { expect, test } from "@playwright/test";

test.describe("public pages", () => {
  test("landing page renders the hero and primary call to action", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(page.locator("h1")).toContainText("Fin E-Scale Business");
    await expect(
      page.getByRole("button", { name: "Get Started" }).first()
    ).toBeVisible();
  });

  test("Get Started opens the authentication page", async ({ page }) => {
    await page.goto("/");
    // Wait for the client bundle so the navigation handler is attached.
    await page.waitForLoadState("networkidle");

    await page.getByRole("button", { name: "Get Started" }).first().click();

    await expect(page).toHaveURL(/\/auth$/);
    await expect(
      page.getByRole("heading", { name: "Welcome back" })
    ).toBeVisible();
  });

  test("explore page lists the analytics modules", async ({ page }) => {
    await page.goto("/explore");

    await expect(page.locator("h1")).toContainText("Explore the Intelligence");
    await expect(page.getByText("Customer Segmentation").first()).toBeVisible();
    await expect(page.getByText("Churn Prediction").first()).toBeVisible();
  });

  test("auth page renders the login form", async ({ page }) => {
    await page.goto("/auth");

    await expect(
      page.getByRole("heading", { name: "Welcome back" })
    ).toBeVisible();
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
  });
});

test.describe("security headers", () => {
  test("serves CSP and hardening headers", async ({ request }) => {
    const response = await request.get("/");
    const headers = response.headers();

    expect(response.status()).toBe(200);
    expect(headers["content-security-policy"]).toContain(
      "default-src 'self'"
    );
    expect(headers["content-security-policy"]).toContain(
      "frame-ancestors 'none'"
    );
    expect(headers["content-security-policy"]).toContain("object-src 'none'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"]).toContain("camera=()");
    expect(headers["x-permitted-cross-domain-policies"]).toBe("none");
    expect(headers["x-powered-by"]).toBeUndefined();
    expect(headers["x-release"]).toBeTruthy();
  });

  test("exposes the release identifier in page metadata", async ({ page }) => {
    await page.goto("/");

    await expect(page.locator('meta[name="app-release"]')).toHaveAttribute(
      "content",
      /.+/
    );
  });
});

test.describe("theme persistence", () => {
  test("defaults to the dark theme", async ({ page }) => {
    await page.goto("/");

    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.classList.contains("dark")
        )
      )
      .toBe(true);
  });

  test("applies a stored light preference before paint", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => localStorage.setItem("theme", "light"));
    await page.reload();

    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.classList.contains("dark")
        )
      )
      .toBe(false);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.colorScheme))
      .toBe("light");
  });

  test("applies a stored dark preference after a light session", async ({
    page,
  }) => {
    await page.goto("/");
    await page.evaluate(() => localStorage.setItem("theme", "light"));
    await page.reload();
    await page.evaluate(() => localStorage.setItem("theme", "dark"));
    await page.reload();

    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.classList.contains("dark")
        )
      )
      .toBe(true);
  });

  test("prefers the account theme cookie over a stale local preference", async ({
    context,
    page,
  }) => {
    await page.goto("/");
    await page.evaluate(() => localStorage.setItem("theme", "dark"));
    await context.addCookies([
      {
        name: "theme_preference",
        value: "light",
        url: page.url(),
      },
    ]);
    await page.reload();

    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.classList.contains("dark")
        )
      )
      .toBe(false);
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.style.colorScheme)
      )
      .toBe("light");
  });

  test("follows the system color scheme for a stored system preference", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.addInitScript(() => {
      window.localStorage.setItem("theme", "system");
    });
    await page.goto("/");

    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.classList.contains("dark")
        )
      )
      .toBe(false);
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.style.colorScheme)
      )
      .toBe("light");

    await page.emulateMedia({ colorScheme: "dark" });

    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.classList.contains("dark")
        )
      )
      .toBe(true);
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.style.colorScheme)
      )
      .toBe("dark");
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("theme")))
      .toBe("system");
  });
});
