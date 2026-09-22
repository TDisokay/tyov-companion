import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { emptyGame, addVampire } from "../../src/application/create";
import { executeGame } from "../../src/application/commands";
import { example } from "../../src/client/CreationForm";
const owner = "11111111-1111-4111-8111-111111111111",
  guest = "22222222-2222-4222-8222-222222222222";
const runtime = {
  id: randomUUID,
  now: () => new Date().toISOString(),
  integer: () => 1,
};

async function session(page: import("@playwright/test").Page) {
  await page.addInitScript(
    ({ owner }) => {
      if (localStorage.getItem("skip-test-session")) return;
      localStorage.setItem(
        "sb-tyov-test-auth-token",
        JSON.stringify({
          access_token: "test-token",
          refresh_token: "test-refresh",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          token_type: "bearer",
          user: {
            id: owner,
            email: "test@example.com",
            aud: "authenticated",
            app_metadata: {},
            user_metadata: {},
            created_at: "2026-01-01T00:00:00Z",
          },
        }),
      );
    },
    { owner },
  );
}

test("multiplayer updates without changing tabs, rejects missing letters and ignores stale reads", async ({
  page,
}) => {
  await session(page);
  let state = addVampire(
    emptyGame(randomUUID(), "The long night", "epistolary"),
    example(),
    owner,
    runtime,
  );
  state = addVampire(state, { ...example(), name: "Ada" }, guest, runtime);
  const actor = {
    userId: owner,
    vampireId: state.vampires[0]!.id,
    owner: true,
    memberCount: 2,
    turnOrder: state.vampires.map((v) => v.id),
  };
  state = executeGame(state, { kind: "start" }, actor, runtime).state;
  state.game.revision = "1";
  const view = () => ({
    state: structuredClone(state),
    ownerId: owner,
    members: [
      { userId: owner, seat: 0 },
      { userId: guest, seat: 1 },
    ],
  });
  let reads = 0;
  let holdRead = false;
  let releaseRead: (() => void) | undefined;
  await page.route("**/api/rooms/*", async (route) => {
    if (route.request().method() === "GET") {
      reads++;
      const old = view();
      if (holdRead)
        await new Promise<void>((resolve) => {
          releaseRead = resolve;
        });
      await route.fulfill({ json: old });
    } else {
      const { command } = route.request().postDataJSON();
      state = executeGame(state, command, actor, runtime).state;
      state.game.revision = String(Number(state.game.revision) + 1);
      await route.fulfill({
        json: { ...view(), revision: state.game.revision },
      });
    }
  });
  await page.goto(`/rooms/${state.game.id}`);
  await expect(
    page.getByRole("link", { name: "Account", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("group", { name: "Chronicle panels" }).getByRole("button"),
  ).toHaveText(["Prompt", "Record", "Shared", "Journal", "Activity", "Room"]);
  await page.getByRole("button", { name: "Prompt", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Find next prompt" }),
  ).toBeVisible();
  const initialReads = reads;
  holdRead = true;
  await page.getByRole("button", { name: "Reload record" }).click();
  await expect.poll(() => reads).toBe(initialReads + 1);
  await page.getByRole("button", { name: "Find next prompt" }).click();
  await expect(
    page.getByRole("heading", { name: /Prompt 1 · Entry 1/ }),
  ).toBeVisible();
  holdRead = false;
  releaseRead!();
  await page.getByRole("button", { name: "2. Write" }).click();
  await page
    .getByLabel("Experience", { exact: true })
    .fill("I returned to the city; nobody remembered me.");
  await page.getByRole("button", { name: "3. Remember" }).click();
  await page
    .getByLabel("Related Memory", { exact: true })
    .selectOption({ index: 1 });
  await page
    .getByLabel(
      "I have accounted for every trait change required by this prompt.",
    )
    .check();
  await page
    .getByRole("button", { name: "Resolve prompt", exact: true })
    .click();
  await expect(
    page.getByText(
      "Write a letter to the other vampires before resolving this prompt.",
    ),
  ).toBeVisible();
  await page
    .getByLabel("Letter to the other vampires", { exact: true })
    .fill("Friends, the city has forgotten us.");
  await page.getByRole("button", { name: "3. Remember" }).click();
  await page
    .getByRole("button", { name: "Resolve prompt", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Find next prompt" }),
  ).toBeEnabled();
  await expect(
    page.getByText("Your vampire cannot act right now."),
  ).toHaveCount(0);
  expect(reads).toBe(initialReads + 1); // Mutations carry their own authorized snapshot.
});

test("single-player start is disabled; room cards, settings and account fit phones", async ({
  page,
}) => {
  await session(page);
  const state = addVampire(
    emptyGame(randomUUID(), "Letters from the long night", "live"),
    example(),
    owner,
    runtime,
  );
  state.logs.push({
    id: randomUUID(),
    gameId: state.game.id,
    revision: "1",
    eventIndex: 0,
    actorId: owner,
    kind: "activity",
    payload: { summary: "Rotated the invitation." },
    createdAt: runtime.now(),
  });
  await page.route("**/api/rooms", (route) =>
    route.fulfill({
      json: [
        {
          id: state.game.id,
          title: state.game.title,
          mode: "live",
          status: "creation",
        },
      ],
    }),
  );
  await page.route("**/api/rooms/*", (route) =>
    route.fulfill({
      json: { state, ownerId: owner, members: [{ userId: owner, seat: 0 }] },
    }),
  );
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/rooms");
    await expect(
      page.getByRole("link", { name: /Letters from the long night/ }),
    ).toBeVisible();
    const heading = await page
      .getByRole("heading", { name: "The correspondence room." })
      .boundingBox();
    const setting = await page
      .getByLabel("Enable optional Resource theft")
      .boundingBox();
    expect(setting!.y).toBeGreaterThan(heading!.y + heading!.height);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `artifacts/rooms-${width}.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/rooms/${state.game.id}`);
  await page.getByRole("button", { name: "Room", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Start chronicle" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Activity", exact: true }).click();
  await expect(page.getByText("Rotated the invitation.")).toHaveCount(0);
  await page.goto("/login");
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("skip-test-session", "1");
  });
  await page.goto("/login");
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: "artifacts/login-phone.png", fullPage: true });
});
