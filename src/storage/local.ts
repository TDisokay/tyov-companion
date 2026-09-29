import { openDB, type DBSchema } from "idb";
import type { GameSnapshot } from "../domain/types.ts";
import { emptyGame } from "../application/create.ts";
import { executeGame } from "../application/commands.ts";
import type { GameCommand } from "../application/contracts.ts";
import { createCryptoRandom } from "../adapters/random/crypto.ts";
import { parseArchive } from "./archive.ts";
interface LocalDB extends DBSchema {
  games: { key: string; value: GameSnapshot };
  receipts: { key: string; value: string };
  drafts: { key: string; value: unknown };
}
const db = () =>
  openDB<LocalDB>("tyov-v1", 1, {
    upgrade(database) {
      database.createObjectStore("games");
      database.createObjectStore("receipts");
      database.createObjectStore("drafts");
    },
  });
export async function listSolo() {
  return (await db()).getAll("games");
}
export async function loadSolo(id: string) {
  const s = await (await db()).get("games", id);
  if (!s) throw new Error("This solo record was not found in this browser.");
  return s;
}
export async function createSolo() {
  const id = crypto.randomUUID(),
    s = emptyGame(id, "An unwritten chronicle", "solo");
  await (await db()).add("games", s, id);
  return id;
}
export async function commitSolo(
  id: string,
  revision: string,
  commandId: string,
  command: GameCommand,
) {
  const database = await db(),
    tx = database.transaction(["games", "receipts"], "readwrite");
  try {
    const s = await tx.objectStore("games").get(id);
    if (!s) throw new Error("Record missing.");
    const prior = await tx.objectStore("receipts").get(`${id}:${commandId}`);
    if (prior) {
      if (prior !== JSON.stringify(command))
        throw new Error("Request identifier reused with different data.");
      await tx.done;
      return s;
    }
    if (s.game.revision !== revision)
      throw new Error(
        "Another tab changed this record. Reload and review your draft.",
      );
    const v = s.vampires[0],
      random = createCryptoRandom((a) => crypto.getRandomValues(a));
    const result = executeGame(
      s,
      command,
      {
        userId: null,
        vampireId: v?.id ?? null,
        owner: true,
        memberCount: 1,
        turnOrder: v ? [v.id] : [],
      },
      {
        id: () => crypto.randomUUID(),
        now: () => new Date().toISOString(),
        integer: random.integerInclusive,
      },
    );
    const next = result.state;
    next.game.revision = (BigInt(revision) + 1n).toString();
    if (command.kind === "createVampire")
      next.game.title = command.creation.name + " — Chronicle";
    next.logs.push({
      id: crypto.randomUUID(),
      gameId: id,
      revision: next.game.revision,
      eventIndex: 0,
      actorId: next.vampires[0]!.id,
      kind: "activity",
      payload: { summary: result.summary, ...result.details },
      createdAt: new Date().toISOString(),
    });
    await tx.objectStore("games").put(next, id);
    await tx
      .objectStore("receipts")
      .put(JSON.stringify(command), `${id}:${commandId}`);
    await tx.done;
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel("tyov-saves");
      channel.postMessage(id);
      channel.close();
    }
    return next;
  } catch (e) {
    try {
      tx.abort();
      await tx.done;
    } catch {}
    throw e;
  }
}
export async function saveDraft(key: string, value: unknown) {
  await (await db()).put("drafts", value, key);
}
export async function readDraft(key: string) {
  return (await db()).get("drafts", key);
}
export async function clearDraft(key: string) {
  await (await db()).delete("drafts", key);
}
export async function importSolo(raw: unknown) {
  const parsed = parseArchive(raw);
  const s = parsed.snapshot;
  const replacements = new Map<string, string>([
    [s.game.id, crypto.randomUUID()],
  ]);
  for (const [key, value] of Object.entries(s))
    if (Array.isArray(value))
      for (const item of value as { id?: string }[])
        if (item.id) replacements.set(item.id, crypto.randomUUID());
  const referenceFields = new Set([
    "id",
    "gameId",
    "vampireId",
    "holderId",
    "characterId",
    "representsVampireId",
    "createdByVampireId",
    "slotId",
    "containerId",
    "memoryId",
    "scopeKey",
    "resolutionId",
    "actorId",
  ]);
  function remapRecord<T extends object>(record: T): T {
    return Object.fromEntries(
      Object.entries(record).map(([key, value]) => [
        key,
        referenceFields.has(key) && typeof value === "string"
          ? (replacements.get(value) ?? value)
          : value,
      ]),
    ) as T;
  }
  const copy = Object.fromEntries(
    Object.entries(s).map(([key, value]) => [
      key,
      Array.isArray(value)
        ? value.map(remapRecord)
        : value && typeof value === "object"
          ? remapRecord(value)
          : value,
    ]),
  ) as unknown as GameSnapshot;
  copy.game.title += " (imported copy)";
  await (await db()).add("games", copy, copy.game.id);
  return copy.game.id;
}
