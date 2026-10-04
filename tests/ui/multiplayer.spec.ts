import { test, expect, type Locator } from "@playwright/test";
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

async function expectActionsAtBottomRight(card: Locator) {
  const cardBox = await card.boundingBox();
  const actionsBox = await card.locator(".card-actions").boundingBox();
  expect(cardBox).not.toBeNull();
  expect(actionsBox).not.toBeNull();
  expect(
    cardBox!.x + cardBox!.width - (actionsBox!.x + actionsBox!.width),
  ).toBeLessThanOrEqual(24);
  expect(
    cardBox!.y + cardBox!.height - (actionsBox!.y + actionsBox!.height),
  ).toBeLessThanOrEqual(24);
}

async function session(page: import("@playwright/test").Page) {
  await page.route("**/api/account", (route) =>
    route.fulfill({
      json: {
        id: owner,
        username: "Night scribe",
        avatarUrl: "",
        pronouns: "",
        bio: "",
        createdAt: "2026-01-01T00:00:00Z",
      },
    }),
  );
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
    profiles: [
      {
        id: owner,
        username: "Night scribe",
        avatarUrl: "",
        pronouns: "they/them",
      },
      { id: guest, username: "Moon reader", avatarUrl: "", pronouns: "" },
    ],
    members: [
      {
        userId: owner,
        seat: 0,
        profile: {
          id: owner,
          username: "Night scribe",
          avatarUrl: "",
          pronouns: "they/them",
        },
      },
      {
        userId: guest,
        seat: 1,
        profile: {
          id: guest,
          username: "Moon reader",
          avatarUrl: "",
          pronouns: "",
        },
      },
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
  await page.getByRole("button", { name: "Account options" }).click();
  await expect(
    page.getByRole("link", { name: "Account", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Room", exact: true }).click();
  await expect(page.locator(".member-list")).toContainText(
    "Night scribe (you)",
  );
  await expect(page.locator(".member-list")).toContainText("Moon reader");
  await expect(page.locator(".member-list")).not.toContainText(
    "test@example.com",
  );
  await expect(
    page.getByRole("group", { name: "Chronicle panels" }).getByRole("button"),
  ).toHaveText(["Prompt", "Record", "Shared", "Journal", "Activity", "Room"]);
  await page.getByRole("button", { name: "Prompt", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Find next prompt" }),
  ).toBeVisible();
  const initialReads = reads;
  expect(initialReads).toBe(1);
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
  let failRoomRead = false;
  let roomReads = 0;
  await page.route("**/api/rooms/*", (route) => {
    roomReads += 1;
    if (failRoomRead) return route.abort("failed");
    return route.fulfill({
      json: {
        state,
        ownerId: owner,
        joinCode: "ABCDEF0123456789ABCD",
        profiles: [],
        members: [{ userId: owner, seat: 0 }],
      },
    });
  });
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/rooms");
    await expect(
      page.getByRole("link", { name: /Letters from the long night/ }),
    ).toBeVisible();
    const heading = await page
      .getByRole("heading", { name: "Multiplayer", exact: true })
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
  const campaignHeading = await page
    .getByRole("heading", { name: state.game.title, exact: true })
    .boundingBox();
  const campaignActions = await page
    .getByRole("button", { name: "Export chronicle" })
    .locator("..")
    .boundingBox();
  expect(campaignActions!.x).toBeGreaterThan(
    campaignHeading!.x + campaignHeading!.width,
  );
  expect(
    Math.abs(
      campaignActions!.y +
        campaignActions!.height / 2 -
        (campaignHeading!.y + campaignHeading!.height / 2),
    ),
  ).toBeLessThan(8);
  failRoomRead = true;
  const readsBeforeFailure = roomReads;
  await page.getByRole("button", { name: "Reload record" }).click();
  await expect.poll(() => roomReads).toBe(readsBeforeFailure + 1);
  await expect(page.locator(".error-notice")).toHaveCount(0);
  failRoomRead = false;
  await page.getByRole("button", { name: "Room", exact: true }).click();
  await expect(page.getByText(/Invitation code:/)).toContainText(
    "ABCDEF0123456789ABCD",
  );
  await page.goto("/rooms");
  await page.getByRole("link", { name: /Letters from the long night/ }).click();
  await page.getByRole("button", { name: "Room", exact: true }).click();
  await expect(page.getByText(/Invitation code:/)).toContainText(
    "ABCDEF0123456789ABCD",
  );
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
  const signInButton = await page
    .getByRole("button", { name: "Sign in", exact: true })
    .boundingBox();
  const createAccountButton = await page
    .getByRole("button", { name: "Create an account", exact: true })
    .boundingBox();
  expect(
    createAccountButton!.y - (signInButton!.y + signInButton!.height),
  ).toBe(10);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: "artifacts/login-phone.png", fullPage: true });
});

test("record dialogs, journal search and detail, timeline, and expired sessions", async ({
  page,
}) => {
  await session(page);
  let state = addVampire(
    emptyGame(randomUUID(), "Editable chronicle", "epistolary"),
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
  let expired = false;
  await page.route("**/api/rooms/*", async (route) => {
    if (expired)
      return route.fulfill({
        status: 401,
        json: { error: "Session expired." },
      });
    if (route.request().method() === "POST") {
      state = executeGame(
        state,
        route.request().postDataJSON().command,
        actor,
        runtime,
      ).state;
      state.game.revision = String(Number(state.game.revision) + 1);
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
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/rooms/${state.game.id}`);
  await page.getByRole("button", { name: "Update story time" }).click();
  await expect(page.getByLabel("Current place")).toHaveCount(0);
  await page.getByLabel("Current date or era").fill("1500");
  await page.getByRole("button", { name: "Save story time" }).click();
  await expect(page.getByLabel("Story timeline")).toContainText("1500");
  await expect(page.getByText("Chronicle began: Venice, 1428")).toBeVisible();
  await expectActionsAtBottomRight(page.locator(".memory-card").first());
  await expect(
    page
      .locator(".memory-card")
      .first()
      .getByRole("button", { name: "Delete Memory", exact: true }),
  ).toHaveClass(/button-primary/);
  await page
    .getByRole("button", { name: "Edit Memory", exact: true })
    .first()
    .click();
  await page.getByLabel("Theme", { exact: true }).fill("My revised history");
  await page
    .getByLabel("Experience 1", { exact: true })
    .fill("I remembered the coast.");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "My revised history" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Shared", exact: true }).click();
  await expectActionsAtBottomRight(page.locator(".shared-card").first());
  await page.getByRole("button", { name: /^Resources/ }).click();
  await expectActionsAtBottomRight(page.locator(".shared-card").first());
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await page
    .getByRole("button", { name: "Skills & Marks", exact: true })
    .click();
  for (const label of ["Skill", "Mark"]) {
    await page
      .getByRole("button", { name: `Add ${label}`, exact: true })
      .click();
    await page
      .getByLabel("Description", { exact: true })
      .fill(`A new ${label}`);
    await page
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    const row = page
      .getByRole("listitem")
      .filter({ hasText: `A new ${label}` });
    await expect(row).toBeVisible();
    await row
      .getByRole("button", { name: `Edit ${label}`, exact: true })
      .click();
    await page
      .getByLabel("Description", { exact: true })
      .fill(`A revised ${label}`);
    await page
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    const revisedRow = page
      .getByRole("listitem")
      .filter({ hasText: `A revised ${label}` });
    await revisedRow
      .getByRole("button", { name: `Delete ${label}`, exact: true })
      .click();
    await expect(
      page.getByRole("dialog", {
        name: `Confirm deletion of ${label}`,
        exact: true,
      }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(revisedRow).toBeVisible();
    await revisedRow
      .getByRole("button", { name: `Delete ${label}`, exact: true })
      .click();
    await page.getByRole("button", { name: "Delete permanently" }).click();
    await expect(
      page.getByText(`A revised ${label}`, { exact: true }),
    ).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Journal", exact: true }).click();
  await expect(page.getByLabel("Add a letter or an account")).toHaveCount(0);
  await page.getByRole("button", { name: "Add account", exact: true }).click();
  await page
    .getByLabel("Add a letter or an account")
    .fill("Dear Ada, the city remembers us.");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "artifacts/account-dialog-phone.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Save account", exact: true }).click();
  await page.getByLabel("Search accounts").fill("no match");
  await expect(
    page.getByText("No matching accounts. Try another search or filter."),
  ).toBeVisible();
  await page.getByLabel("Search accounts").fill("remembers");
  await page.getByRole("button", { name: "Read account by Mara Voss" }).click();
  await expect(
    page.getByRole("button", { name: "Back to journal" }),
  ).toBeVisible();
  const detailActionCenters = await page
    .locator(".journal-detail-actions button")
    .evaluateAll((buttons) =>
      buttons.map((button) => {
        const box = button.getBoundingClientRect();
        return box.y + box.height / 2;
      }),
    );
  expect(detailActionCenters).toHaveLength(3);
  expect(
    Math.max(...detailActionCenters) - Math.min(...detailActionCenters),
  ).toBeLessThan(1);
  const detailActionsBox = await page
    .locator(".journal-detail-actions")
    .boundingBox();
  const detailTitleBox = await page
    .locator(".journal-detail .panel-heading > div:first-child")
    .boundingBox();
  expect(detailTitleBox!.y).toBeGreaterThan(
    detailActionsBox!.y + detailActionsBox!.height,
  );
  const detailMetaBox = await page
    .locator(".journal-detail-meta")
    .boundingBox();
  const readingBox = await page.locator(".journal-reading").boundingBox();
  expect(
    readingBox!.y - (detailMetaBox!.y + detailMetaBox!.height),
  ).toBeGreaterThanOrEqual(20);
  const readingBackground = await page
    .locator(".journal-reading")
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(readingBackground).not.toBe("rgba(0, 0, 0, 0)");
  await expect(page.locator(".journal-body")).toHaveText(
    "Dear Ada, the city remembers us.",
  );
  await page.getByRole("button", { name: "Edit account", exact: true }).click();
  await page
    .getByLabel("Add a letter or an account")
    .fill("Dear Ada, a corrected account.");
  await page.getByRole("button", { name: "Save account", exact: true }).click();
  await expect(page.locator(".journal-body")).toHaveText(
    "Dear Ada, a corrected account.",
  );
  await page.screenshot({
    path: "artifacts/account-detail-phone.png",
    fullPage: true,
  });
  expired = true;
  await page.getByRole("button", { name: "Reload record" }).click();
  await expect(
    page.getByText(/Your session expired. Your record and drafts/),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Sign in again", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".journal-body")).toHaveText(
    "Dear Ada, a corrected account.",
  );
  await page.getByRole("button", { name: "Account options" }).click();
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Edit account", exact: true }),
  ).toHaveCount(0);
  const reauth = await page.context().newPage();
  await reauth.goto("/login?reauth=1");
  await expect(reauth.getByLabel("Email", { exact: true })).toBeVisible();
  await reauth.close();
  await page.route("**/auth/v1/logout*", (route) =>
    route.fulfill({ status: 204 }),
  );
  await page.evaluate(() => localStorage.setItem("skip-test-session", "1"));
  await page.getByRole("button", { name: "Account options" }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("waiting rooms gate time and notes, shared mortals are selectable, guests cannot delete", async ({
  page,
}) => {
  await session(page);
  let state = addVampire(
    emptyGame(randomUUID(), "Waiting room", "epistolary"),
    example(),
    guest,
    runtime,
  );
  const view = () => ({
    state,
    ownerId: guest,
    members: [
      { userId: owner, seat: 0 },
      { userId: guest, seat: 1 },
    ],
  });
  await page.route("**/api/rooms/*", (route) =>
    route.fulfill({ json: view() }),
  );
  await page.goto(`/rooms/${state.game.id}`);
  await expect(
    page.getByRole("button", { name: "Update story time" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "4. Mortals", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Add another mortal", exact: true }),
  ).toHaveCount(0);
  const mortalChoice = page.getByLabel("Mortal 1: use a shared character");
  await expect(
    mortalChoice
      .locator("option")
      .filter({ hasText: state.characters[0]!.description }),
  ).toHaveCount(0);
  await expect(
    mortalChoice.locator("option").filter({ hasText: "introduced by" }),
  ).toHaveCount(0);
  await mortalChoice.selectOption(state.vampires[0]!.id);
  await expect(page.getByLabel("Mortal 1: name", { exact: true })).toHaveValue(
    state.vampires[0]!.name,
  );
  await mortalChoice.selectOption(state.characters[0]!.id);
  await page
    .getByRole("button", { name: "5. Transformation", exact: true })
    .click();
  const makerChoice = page.getByLabel("Use a shared immortal or vampire");
  await expect(
    makerChoice.locator("option").filter({ hasText: "introduced by" }),
  ).toHaveCount(0);
  await makerChoice.selectOption(state.vampires[0]!.id);
  await expect(page.getByLabel(/Immortal.*name/)).toHaveValue(
    state.vampires[0]!.name,
  );
  await makerChoice.selectOption(
    state.characters.find((c) => c.mortality === "immortal")!.id,
  );
  await expect(page.getByLabel(/Immortal.*name/)).toHaveValue("The Pale Abbot");
  await page.getByRole("button", { name: "4. Mortals", exact: true }).click();
  await expect(page.getByLabel("Mortal 1: name", { exact: true })).toHaveValue(
    state.characters[0]!.name,
  );
  await expect(
    page.getByLabel("Mortal 1: name", { exact: true }),
  ).toHaveAttribute("readonly", "");
  state = addVampire(state, example(), owner, runtime);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Edit Memory", exact: true }).first(),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Delete Memory", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Journal", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Add account", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Search accounts")).toBeVisible();
});

test("signed-out multiplayer page has a sign-in hint without an error banner", async ({
  page,
}) => {
  await page.goto("/rooms");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator("header .note").filter({
      hasText: "Sign in to create or join a room.",
    }),
  ).toBeVisible();
  const create = page.getByRole("group", { name: "Create room", exact: true });
  await expect(
    create.getByLabel("Enable optional Resource theft"),
  ).toBeVisible();
  await expect(create.getByLabel(/Use accelerated/)).toBeVisible();
});

test("identity editing, theft visibility, attributed notifications and chronicle export", async ({
  page,
}) => {
  await session(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let state = addVampire(
    emptyGame(randomUUID(), "Updated chronicle", "epistolary"),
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
  const lost = state.resources.find(
    (r) => r.holderId === state.vampires[1]!.id,
  )!;
  lost.state = "lost";
  const view = () => ({
    state,
    ownerId: owner,
    members: [
      { userId: owner, seat: 0 },
      { userId: guest, seat: 1 },
    ],
    profiles: [
      { id: owner, username: "Night scribe", avatarUrl: "", pronouns: "" },
    ],
  });
  await page.route("**/api/rooms/*", async (route) => {
    if (route.request().method() === "POST") {
      const { command } = route.request().postDataJSON();
      const result = executeGame(state, command, actor, runtime);
      state = result.state;
      state.game.revision = String(Number(state.game.revision) + 1);
      state.logs.push({
        id: randomUUID(),
        gameId: state.game.id,
        revision: state.game.revision,
        eventIndex: 0,
        actorId: owner,
        kind: command.kind,
        payload: { summary: result.summary },
        createdAt: runtime.now(),
      });
    }
    await route.fulfill({ json: view() });
  });
  await page.goto(`/rooms/${state.game.id}`);
  const introBox = await page.locator(".character-intro").boundingBox();
  const editBox = await page
    .getByRole("button", { name: "Edit character record", exact: true })
    .boundingBox();
  expect(editBox!.x + editBox!.width).toBeGreaterThan(
    introBox!.x + introBox!.width - 24,
  );
  expect(editBox!.y).toBeLessThan(
    (await page.locator(".character-intro .lede").boundingBox())!.y,
  );
  await page
    .getByRole("button", { name: "Edit character record", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("Mara renamed");
  await page
    .getByLabel("Mortal background", { exact: true })
    .fill("A revised mortal life.");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Mara renamed", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Activity notifications")).toContainText(
    "Night scribe: Updated a vampire.",
  );
  await page.getByRole("button", { name: "Shared", exact: true }).click();
  await expect(page.locator(".shared-card").first()).not.toContainText(
    "Introduced by",
  );
  await expect(page.locator(".shared-card").first()).toContainText(
    "Relationship to Mara renamed",
  );
  await page.getByRole("button", { name: "Prompt", exact: true }).click();
  await page.getByRole("button", { name: "Find next prompt" }).click();
  await page.getByRole("button", { name: "Add a trait change" }).click();
  const change = page.getByRole("combobox", { name: "Change 1", exact: true });
  await expect(change.locator('option[value="stealResource"]')).toHaveCount(0);
  await change.selectOption("takeResource");
  await expect(page.getByText(/transfers to you immediately/)).toBeVisible();
  await change.selectOption("updateVampire");
  await expect(page.getByLabel("Vampire name", { exact: true })).toHaveValue(
    "Mara renamed",
  );
  await page
    .getByLabel("Vampire name", { exact: true })
    .fill("Mara of the night");
  await page.getByLabel(/This prompt explicitly omits/).check();
  await page
    .getByLabel("Explain the exemption or ending")
    .fill("The prompt changes my identity.");
  await page.getByRole("button", { name: "2. Write" }).click();
  await page
    .getByLabel("Letter to the other vampires", { exact: true })
    .fill("Friends, I have a new name.");
  await page.getByRole("button", { name: "3. Remember" }).click();
  await page
    .getByLabel(
      "I have accounted for every trait change required by this prompt.",
    )
    .check();
  await page
    .getByRole("button", { name: "Resolve prompt", exact: true })
    .click();
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Mara of the night", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Journal", exact: true }).click();
  await expect(page.locator(".shared-card .badge")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText("Place not recorded");
  await page
    .getByRole("button", { name: "Read account by Mara of the night" })
    .click();
  await expect(page.locator(".journal-detail")).not.toContainText(
    "Place not recorded",
  );
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export chronicle" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("tyov-chronicle.md");
  const stream = await download.createReadStream();
  let exported = "";
  for await (const chunk of stream!) exported += chunk.toString();
  expect(exported).toContain("### Mara of the night");
  expect(exported).toContain("Friends, I have a new name.");
  expect(exported).toContain("### Ada");
  state.game.rules.allowTheft = true;
  await page.reload();
  await page.getByRole("button", { name: "Prompt", exact: true }).click();
  await page.getByRole("button", { name: "Find next prompt" }).click();
  await page.getByRole("button", { name: "Add a trait change" }).click();
  await change.selectOption("stealResource");
  await expect(page.getByText(/roll 1–3 to take/)).toBeVisible();
  await expect(
    page
      .getByRole("combobox", { name: "Target", exact: true })
      .locator(`option[value="${lost.id}"]`),
  ).toContainText("(lost)");
  await page.screenshot({
    path: "artifacts/updated-theft-options.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
