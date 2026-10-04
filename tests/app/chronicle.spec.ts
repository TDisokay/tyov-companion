import { test, expect } from "@playwright/test";
import { example } from "../fixtures/creation";

async function create(page: import("@playwright/test").Page) {
  const character = example();
  await page.goto("/solo");
  await page.getByRole("button", { name: "Start a chronicle" }).click();
  await expect(
    page.getByRole("button", { name: "Load an example character" }),
  ).toHaveCount(0);
  await page.getByLabel("Name", { exact: true }).fill(character.name);
  await page
    .getByLabel("Chronicle starting date and place")
    .fill(character.chronology);
  await page.getByLabel("Mortal background").fill(character.origin);
  await page.getByRole("button", { name: "2. Skills" }).click();
  for (const [index, skill] of character.skills.entries())
    await page.getByLabel(`Skill ${index + 1}`, { exact: true }).fill(skill);
  await page.getByRole("button", { name: "3. Resources" }).click();
  for (const [index, resource] of character.resources.entries()) {
    await page
      .getByLabel(`Resource ${index + 1}`, { exact: true })
      .fill(resource.description);
    if (resource.stationary)
      await page.getByLabel("Stationary", { exact: true }).nth(index).check();
  }
  await page.getByRole("button", { name: "4. Mortals" }).click();
  for (const [index, mortal] of character.mortals.entries()) {
    await page
      .getByLabel(`Mortal ${index + 1}: name`, { exact: true })
      .fill(mortal.name);
    await page
      .getByLabel("Relationship and Description", { exact: true })
      .nth(index)
      .fill(mortal.description);
  }
  await page.getByRole("button", { name: "5. Transformation" }).click();
  await page.getByLabel(/Immortal.*name/).fill(character.immortal.name);
  await page
    .getByLabel("Description", { exact: true })
    .fill(character.immortal.description);
  await page.getByLabel("Your Mark").fill(character.mark);
  await page.getByLabel("How you conceal it").fill(character.concealment);
  await page.getByRole("button", { name: "6. Memories" }).click();
  for (const [index, memory] of character.memories.entries()) {
    await page
      .getByLabel(`Memory ${index + 1}: theme`, { exact: true })
      .fill(memory.theme);
    await page
      .getByLabel(`Experience ${index + 1}`, { exact: true })
      .fill(memory.experience);
  }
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
  const change = page.getByRole("combobox", { name: "Change 1", exact: true });
  await change.selectOption("gainCharacter");
  const characterFields = page.locator(".effect-character-fields");
  const widths = await characterFields
    .locator("input, select")
    .evaluateAll((controls) =>
      controls.map((control) => control.getBoundingClientRect().width),
    );
  expect(widths).toHaveLength(3);
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);
  const changeBox = await change.boundingBox();
  const descriptionBox = await page
    .getByLabel("Description / changed text")
    .boundingBox();
  expect(Math.abs(changeBox!.height - descriptionBox!.height)).toBeLessThan(1);
  await expect(
    page.getByRole("button", { name: "Remove change 1", exact: true }),
  ).toHaveClass(/button-primary/);
  await change.selectOption("gainResource");
  const stationary = page.getByLabel("Stationary", { exact: true });
  const toggleLayout = await stationary.locator("..").evaluate((label) => {
    const style = getComputedStyle(label);
    const input = label.querySelector("input")!;
    return {
      display: style.display,
      gap: Number.parseFloat(style.gap),
      minHeight: label.getBoundingClientRect().height,
      inputMargin: getComputedStyle(input).margin,
    };
  });
  expect(["flex", "inline-flex"]).toContain(toggleLayout.display);
  expect(toggleLayout.gap).toBeGreaterThanOrEqual(10);
  expect(toggleLayout.minHeight).toBeGreaterThanOrEqual(44);
  expect(toggleLayout.inputMargin).toBe("0px");
  const addChangeBox = await page
    .getByRole("button", { name: "Add a trait change" })
    .boundingBox();
  const omission = page.getByLabel(/This prompt explicitly omits/);
  const omissionLabelBox = await page
    .locator(".effect-footer-controls > label.checkbox-label")
    .boundingBox();
  expect(
    omissionLabelBox!.y - (addChangeBox!.y + addChangeBox!.height),
  ).toBeGreaterThanOrEqual(12);
  await omission.check();
  const expandedOmissionLabelBox = await page
    .locator(".effect-footer-controls > label.checkbox-label")
    .boundingBox();
  const explanationBox = await page
    .locator(".effect-exception-note textarea")
    .boundingBox();
  expect(explanationBox!.y).toBeGreaterThan(
    expandedOmissionLabelBox!.y + expandedOmissionLabelBox!.height,
  );
  await page.screenshot({
    path: "artifacts/trait-controls-desktop.png",
    fullPage: true,
  });
  await omission.uncheck();
  await change.selectOption("gainSkill");
  await page.getByLabel("Description / changed text").fill("Reading the stars");
  await page
    .getByRole("button", { name: "1. Gain a Skill", exact: true })
    .click();
  await expect(page.getByLabel("Description / changed text")).toBeHidden();
  await page
    .getByRole("button", { name: "1. Gain a Skill", exact: true })
    .click();
  await expect(page.getByLabel("Description / changed text")).toHaveValue(
    "Reading the stars",
  );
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
  await page.getByLabel("Import a save").setInputFiles(file!);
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
  await page
    .getByRole("combobox", { name: "Change 1", exact: true })
    .selectOption("addSlot");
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
    await expect(page.getByRole("link", { name: "Open Solo" })).toHaveAttribute(
      "href",
      "/solo",
    );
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
