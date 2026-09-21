import { test, expect } from "@playwright/test";
async function create(page: import("@playwright/test").Page) {
  await page.goto("/solo");
  await page.getByRole("button", { name: "Begin a solo chronicle" }).click();
  await page.getByRole("button", { name: "Load an example character" }).click();
  await expect(
    page.getByRole("button", { name: "6. Memories" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Begin this life" }).click();
  await expect(
    page.getByRole("heading", { name: "Mara Voss", exact: true }),
  ).toBeVisible();
}
test("solo creation, trait effect, draft reload, resolution, export and import", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await create(page);
  const original = page.url();
  await page.getByRole("button", { name: "Prompt" }).click();
  await page.getByRole("button", { name: "Find next prompt" }).click();
  await expect(
    page.getByRole("heading", { name: /Prompt \d+ · Entry 1/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "2. Write" }).click();
  await page
    .getByLabel("Experience")
    .fill("I returned to the sea; the harbor had forgotten my name.");
  await page.getByLabel("Journal entry — optional").fill("My private account.");
  await page.getByRole("button", { name: "3. Remember" }).click();
  await page
    .getByLabel("Related Memory", { exact: true })
    .selectOption({ index: 1 });
  await page.getByRole("button", { name: "1. Trait changes" }).click();
  await page.getByRole("button", { name: "Add a trait change" }).click();
  await page.getByLabel("Description / changed text").fill("Reading the stars");
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const request = indexedDB.open("tyov-v1");
        return new Promise((resolve) => {
          request.onsuccess = () => {
            const r = request.result
              .transaction("drafts")
              .objectStore("drafts")
              .getAll();
            r.onsuccess = () =>
              resolve(JSON.stringify(r.result).includes("Reading the stars"));
          };
        });
      }),
    )
    .toBe(true);
  await page.reload();
  await page.getByRole("button", { name: "Prompt" }).click();
  await page.getByRole("button", { name: "2. Write" }).click();
  await expect(page.getByLabel("Experience")).toHaveValue(
    "I returned to the sea; the harbor had forgotten my name.",
  );
  await page.getByRole("button", { name: "3. Remember" }).click();
  await page
    .getByLabel(
      "I have accounted for every trait change required by this prompt.",
    )
    .check();
  await page
    .getByRole("button", { name: "Resolve prompt", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Find next prompt" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Find next prompt" }),
  ).toBeEnabled();
  await expect(
    page.getByText("Your vampire cannot act right now."),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await page.getByRole("button", { name: /Skills & Marks/ }).click();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Reading the stars" }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /Skills & Marks/ }).click();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Reading the stars" }),
  ).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export save" }).click();
  const file = await (await download).path();
  await page.goto("/solo");
  await page.getByLabel("Import a solo save").setInputFiles(file!);
  await expect(
    page.getByRole("heading", { name: "Mara Voss", exact: true }),
  ).toBeVisible();
  expect(page.url()).not.toBe(original);
  await page.getByRole("button", { name: /Skills & Marks/ }).click();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Reading the stars" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
test("new slot effect is offered for placement and phone layout fits", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await create(page);
  await page.getByRole("button", { name: "Prompt" }).click();
  await page.getByRole("button", { name: "Find next prompt" }).click();
  await page.getByRole("button", { name: "1. Trait changes" }).click();
  await page.getByRole("button", { name: "Add a trait change" }).click();
  await page.getByLabel("Change 1").selectOption("addSlot");
  await page.getByRole("button", { name: "2. Write" }).click();
  await page.getByLabel("Experience").fill("The road led beyond all my maps.");
  await page.getByRole("button", { name: "3. Remember" }).click();
  await page.getByLabel("Begin a new Memory").check();
  await page.getByLabel("New Memory theme").fill("Beyond the map");
  await page
    .getByLabel("Memory slot", { exact: true })
    .selectOption({ label: "Slot 6 — Empty" });
  await page.getByRole("button", { name: "3. Remember" }).click();
  await page
    .getByLabel(
      "I have accounted for every trait change required by this prompt.",
    )
    .check();
  await page
    .getByRole("button", { name: "Resolve prompt", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Find next prompt" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Find next prompt" }),
  ).toBeEnabled();
  await expect(
    page.getByText("Your vampire cannot act right now."),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Beyond the map" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: "artifacts/phase4-phone.png", fullPage: true });
});
test("multiplayer configuration and unauthenticated API boundary", async ({
  page,
  request,
}) => {
  await page.goto("/rooms");
  await expect(
    page.getByText(
      "Multiplayer needs Supabase configuration. Solo mode works without it.",
    ),
  ).toBeVisible();
  const r = await request.get("/api/rooms");
  expect(r.status()).toBe(401);
});

test("home navigation, browser icon and narrow account layout", async ({
  page,
}) => {
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await expect(
      page.getByRole("link", { name: "Open solo chronicles" }),
    ).toHaveAttribute("href", "/solo");
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute(
      "href",
      /icon.svg/,
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.goto("/login");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
});
