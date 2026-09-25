import { test, expect } from "@playwright/test";
const id = "11111111-1111-4111-8111-111111111111";
test("profile edits, avatar uploads, dropdown navigation and reload", async ({
  page,
}) => {
  await page.addInitScript(
    ({ id }) =>
      localStorage.setItem(
        "sb-tyov-test-auth-token",
        JSON.stringify({
          access_token: "test-token",
          refresh_token: "test-refresh",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          token_type: "bearer",
          user: {
            id,
            email: "private@example.com",
            aud: "authenticated",
            app_metadata: {},
            user_metadata: {},
            created_at: "2026-01-01T00:00:00Z",
          },
        }),
      ),
    { id },
  );
  let profile = {
    id,
    username: "Player",
    avatarUrl:
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    pronouns: "",
    bio: "",
    createdAt: "2026-01-01T00:00:00Z",
  };
  let failSave = false;
  await page.route("**/api/account", (route) => {
    if (route.request().method() === "POST") {
      if (failSave)
        return route.fulfill({
          status: 500,
          json: { error: "Unable to save. Try again." },
        });
      profile = { ...profile, ...route.request().postDataJSON() };
    }
    return route.fulfill({ json: profile });
  });
  await page.goto("/");
  await expect(page.locator(".account-menu-trigger img")).toHaveAttribute(
    "src",
    profile.avatarUrl,
  );
  await page.getByRole("button", { name: "Account options" }).click();
  await page.getByRole("link", { name: "Account", exact: true }).click();
  await expect(page.getByLabel("Username")).toHaveValue("Player");
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Upload avatar" }),
  ).toBeVisible();
  await page.getByLabel("Username").fill("Night scribe");
  await page.getByLabel("Pronouns").fill("they/them");
  await page.getByLabel("About you").fill("Stories of forgotten cities.");
  const avatar = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    canvas.getContext("2d")!.fillRect(0, 0, 32, 32);
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  await page.getByLabel("Avatar", { exact: true }).setInputFiles({
    name: "avatar.png",
    mimeType: "image/png",
    buffer: Buffer.from(avatar, "base64"),
  });
  await expect(
    page.getByRole("button", { name: "Remove avatar" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status")).toHaveText("Profile saved.");
  expect(profile.avatarUrl).toMatch(/^data:image\/jpeg;base64,/);
  await expect(page.locator(".account-menu-trigger img")).toHaveAttribute(
    "src",
    profile.avatarUrl,
  );
  await page.getByRole("button", { name: "Account options" }).click();
  await expect(page.locator(".account-menu-panel")).toContainText(
    "Night scribe",
  );
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toHaveClass(/button-primary/);
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Account options" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Account options" }).click();
  await page
    .getByRole("heading", { name: "Your account", exact: true })
    .click();
  await expect(page.locator(".account-menu-panel")).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Username")).toHaveValue("Night scribe");
  await expect(page.getByLabel("About you")).toHaveValue(
    "Stories of forgotten cities.",
  );
  failSave = true;
  await page.getByLabel("Username").fill("Unsaved scribe");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Unable to save",
  );
  await expect(page.getByLabel("Username")).toHaveValue("Unsaved scribe");
  await page.getByRole("button", { name: "Reset changes" }).click();
  await expect(page.getByLabel("Username")).toHaveValue("Night scribe");
  failSave = false;
  await page.getByRole("button", { name: "Remove avatar" }).click();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status")).toHaveText("Profile saved.");
  await expect(page.locator(".account-menu-trigger img")).toHaveCount(0);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.getByRole("button", { name: "Account options" }).click();
    await expect(
      page.getByRole("link", { name: "Account", exact: true }),
    ).toBeVisible();
    if (width === 390) {
      const headerHeight = await page
        .locator(".site-header")
        .evaluate((header) => header.getBoundingClientRect().height);
      expect(headerHeight).toBeLessThan(150);
      const navLinks = await page
        .locator(".site-links > a")
        .evaluateAll((links) =>
          links.map((link) => link.getBoundingClientRect().y),
        );
      expect(Math.max(...navLinks) - Math.min(...navLinks)).toBeLessThan(1);
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `artifacts/profile-${width}.png`,
      fullPage: true,
    });
    await page.getByRole("link", { name: "Account", exact: true }).click();
    await expect(page.locator(".account-menu-panel")).toHaveCount(0);
  }
});
test("signed-out account does not show private fields", async ({ page }) => {
  await page.goto("/account");
  await expect(
    page.getByRole("link", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Username")).toHaveCount(0);
});
