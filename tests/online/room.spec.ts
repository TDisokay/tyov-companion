import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { emptyGame, addVampire } from "../../src/application/create";
import { executeGame } from "../../src/application/commands";
import { example } from "../../src/client/CreationForm";

for (const width of [320, 390, 768, 1440]) {
  test(`shared attribution, navigation, first dice roll, and sign out at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const owner = randomUUID(),
      guest = randomUUID(),
      id = randomUUID();
    const runtime = {
      id: randomUUID,
      now: () => new Date().toISOString(),
      integer: (_min: number, max: number) => (max === 10 ? 5 : 2),
    };
    let state = addVampire(
      emptyGame(id, "Letters from the lagoon", "epistolary"),
      example(),
      owner,
      runtime,
    );
    state = addVampire(
      state,
      { ...example(), name: "Eric Voss" },
      guest,
      runtime,
    );
    state.game.status = "playing";
    // The same NPC has different relationships to the two vampires.
    state.relationships.push({
      gameId: id,
      characterId: state.characters[0]!.id,
      vampireId: state.vampires[1]!.id,
      description: "She taught me medicine.",
    });
    await page.addInitScript(
      ({ owner }) => {
        if (sessionStorage.getItem("tyov-test-seeded")) return;
        sessionStorage.setItem("tyov-test-seeded", "yes");
        localStorage.setItem(
          "sb-tyov-test-auth-token",
          JSON.stringify({
            access_token: "test-session-token",
            refresh_token: "test-refresh",
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            expires_in: 3600,
            token_type: "bearer",
            user: {
              id: owner,
              aud: "authenticated",
              role: "authenticated",
              email: "test@example.invalid",
              app_metadata: {},
              user_metadata: {},
              created_at: new Date().toISOString(),
            },
          }),
        );
      },
      { owner },
    );
    await page.route("https://tyov-test.supabase.co/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "{}",
      }),
    );
    await page.route("**/api/account", (route) =>
      route.fulfill({
        json: {
          id: owner,
          username: "Player",
          avatarUrl: "",
          pronouns: "",
          bio: "",
          createdAt: "2026-01-01T00:00:00Z",
        },
      }),
    );
    await page.route(`**/api/rooms/${id}`, async (route) => {
      if (route.request().method() === "POST") {
        state = executeGame(
          state,
          route.request().postDataJSON().command,
          {
            userId: owner,
            vampireId: state.vampires[0]!.id,
            owner: true,
            memberCount: 2,
            turnOrder: state.vampires.map((v) => v.id),
          },
          runtime,
        ).state;
      }
      await route.fulfill({
        json: {
          state,
          ownerId: owner,
          members: [
            { userId: owner, seat: 0 },
            { userId: guest, seat: 1 },
          ],
        },
      });
    });
    await page.goto(`/rooms/${id}`);
    await expect(
      page.getByRole("heading", { name: "Mara Voss", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Account options" }).click();
    await expect(
      page.getByRole("button", { name: "Sign out", exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Elena Bellini", { exact: true })).toHaveCount(
      0,
    );
    await page.getByRole("button", { name: "Shared", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Shared Characters & Resources" }),
    ).toBeVisible();
    await page.getByLabel("Search shared records").fill("Elena");
    const first = page.locator(".shared-card").first();
    await expect(first.getByText("Relationship to Mara Voss")).toBeVisible();
    await expect(first.getByText("Relationship to Eric Voss")).toBeVisible();
    await expect(first.getByText("She taught me medicine.")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `artifacts/shared-${width}.png`,
      fullPage: true,
    });
    await page.getByLabel("Search shared records").fill("");
    await page.getByRole("button", { name: /^Resources ·/ }).click();
    await page
      .getByRole("combobox", { name: "Held by", exact: true })
      .selectOption(state.vampires[1]!.id);
    await expect(page.locator(".shared-card")).toHaveCount(3);
    await expect(page.locator(".holder").first()).toHaveText(
      "Held by Eric Voss",
    );
    await page.getByRole("button", { name: "Room", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Shared Resources", exact: true }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Prompt" }).click();
    await page.getByRole("button", { name: "Find next prompt" }).click();
    await expect(
      page.getByRole("heading", { name: "Prompt 4 · Entry 1" }),
    ).toBeVisible();
    await expect(page.getByText("d10 5 − d6 2", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "2. Write" }).click();
    await page
      .getByLabel("Experience")
      .fill("I crossed the lagoon; she waited on the shore.");
    await page.screenshot({
      path: `artifacts/prompt-${width}.png`,
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.getByRole("button", { name: "Account options" }).click();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("button", { name: "Sign out", exact: true }),
    ).toHaveCount(0);
  });
}
