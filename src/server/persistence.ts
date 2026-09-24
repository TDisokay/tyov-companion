import type { GameSnapshot } from "../domain/types.ts";
import { emptyGame } from "../application/create.ts";
import {
  collections,
  fromRow,
  toRow,
  rowKey,
  type Collection,
} from "./codec.ts";
import type { Queryable, Row } from "./sql.ts";
export type RoomView =
  "full" | "record" | "prompt" | "journal" | "shared" | "activity" | "room";
const viewCollections: Record<RoomView, readonly Collection[]> = {
  full: Object.keys(collections) as Collection[],
  record: [
    "vampires",
    "skills",
    "marks",
    "resources",
    "slots",
    "memories",
    "experiences",
  ],
  prompt: [
    "vampires",
    "skills",
    "marks",
    "resources",
    "slots",
    "memories",
    "experiences",
    "characters",
    "relationships",
    "prompts",
    "resolutions",
  ],
  journal: ["vampires", "journal", "resolutions"],
  shared: ["vampires", "resources", "characters", "relationships", "memories"],
  activity: ["vampires"],
  room: ["vampires"],
};
export async function loadSnapshot(
  db: Queryable,
  id: string,
  view: RoomView = "full",
): Promise<GameSnapshot> {
  const projections = (Object.entries(collections) as [Collection, string][])
    .filter(([key]) => viewCollections[view].includes(key))
    .map(
      ([key, table]) =>
        `(select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from public.${table} t where t.room_id=r.id) as ${key}`,
    )
    .join(",\n");
  const rows = await db.query(
    `select
      to_jsonb(r) || jsonb_build_object('revision',r.revision::text) as room,
      ${projections},
      (select coalesce(
        jsonb_agg(to_jsonb(l) || jsonb_build_object('revision',l.revision::text)
          order by l.revision,l.event_index),
        '[]'::jsonb)
       from (select * from public.logs where room_id=r.id order by revision desc,event_index desc ${view === "full" ? "" : "limit 20"}) l) as logs,
      (select to_jsonb(t) || jsonb_build_object('turn_number',t.turn_number::text)
       from public.live_turns t where t.room_id=r.id) as live_turn
     from public.rooms r where r.id=$1`,
    [id],
  );
  const record = rows[0];
  if (!record) throw new Error("Room not found.");
  const room = record.room as Row | undefined;
  if (!room) throw new Error("Room not found.");
  const s = emptyGame(
    id,
    String(room.title),
    room.mode as "live" | "epistolary",
  );
  s.game.status = room.status as typeof s.game.status;
  s.game.revision = String(room.revision);
  s.game.chronology = String(room.chronology);
  s.game.region = String(room.region);
  s.game.rules.dice = room.dice_count === 2 ? "2d10-d6" : "d10-d6";
  s.game.rules.promptScope = room.prompt_scope === "room" ? "game" : "vampire";
  s.game.rules.allowTheft = Boolean(room.allow_theft);
  for (const [key] of Object.entries(collections) as [Collection, string][]) {
    const values = (record[key] ?? []) as Row[];
    (s[key] as unknown[]) = values.map((row) => fromRow(key, row));
  }
  s.logs = ((record.logs ?? []) as Row[]).map((x) => {
    return {
      id: String(x.id),
      gameId: id,
      revision: String(x.revision),
      eventIndex: Number(x.event_index),
      actorId: String(x.actor_id),
      kind: String(x.kind),
      payload: x.payload as (typeof s.logs)[number]["payload"],
      createdAt: String(x.created_at),
    };
  });
  const turn = record.live_turn as Row | null;
  s.liveTurn = turn
    ? {
        gameId: id,
        vampireId: String(turn.vampire_id),
        turnNumber: String(turn.turn_number),
      }
    : null;
  return s;
}
export async function persistDelta(
  db: Queryable,
  before: GameSnapshot,
  after: GameSnapshot,
) {
  // Delete dependants first; unchanged collections never issue deletes.
  for (const key of [
    "experiences",
    "relationships",
    "journal",
    "memories",
    "skills",
    "marks",
    "characters",
    "resources",
  ] as const) {
    const retained = new Set(
      after[key].map((item) => rowKey(key, toRow(key, item))),
    );
    for (const item of before[key]) {
      const row = toRow(key, item);
      if (retained.has(rowKey(key, row))) continue;
      if (key === "relationships")
        await db.query(
          "delete from public.character_relationships where room_id=$1 and character_id=$2 and vampire_id=$3",
          [before.game.id, row.character_id, row.vampire_id],
        );
      else
        await db.query(
          `delete from public.${collections[key]} where room_id=$1 and id=$2`,
          [before.game.id, row.id],
        );
    }
  }
  for (const [key, table] of Object.entries(collections) as [
    Collection,
    string,
  ][]) {
    const old = new Map(
      before[key].map((item) => {
        const row = toRow(key, item);
        return [rowKey(key, row), row];
      }),
    );
    // Update existing rows before inserts so a displaced Memory releases its unique slot.
    const rows = after[key]
      .map((item) => toRow(key, item))
      .sort(
        (a, b) =>
          Number(!old.has(rowKey(key, a))) - Number(!old.has(rowKey(key, b))),
      );
    const inserts: Record<string, unknown>[] = [];
    for (const row of rows) {
      const previous = old.get(rowKey(key, row));
      if (previous && canonical(previous) === canonical(row)) continue;
      const keys =
        key === "relationships"
          ? ["character_id", "vampire_id"]
          : key === "prompts"
            ? ["room_id", "number"]
            : ["id"];
      if (previous) {
        const columns = Object.keys(row).filter((k) => !keys.includes(k));
        const values = columns.map((k) => row[k]);
        await db.query(
          `update public.${table} set ${columns.map((k, i) => `${k}=$${i + 1}`).join(",")} where ${keys.map((k, i) => `${k}=$${values.length + i + 1}`).join(" and ")}`,
          [...values, ...keys.map((k) => row[k])],
        );
      } else {
        if (key === "vampires") row.status = "creation";
        inserts.push(row);
      }
    }
    if (inserts.length) {
      const columns = Object.keys(inserts[0]!);
      if (
        inserts.some(
          (row) =>
            Object.keys(row).length !== columns.length ||
            columns.some((column) => !(column in row)),
        )
      )
        throw new Error(`Inconsistent ${key} rows cannot be batched.`);
      const values = inserts.flatMap((row) =>
        columns.map((column) => row[column]),
      );
      const tuples = inserts.map(
        (_, rowIndex) =>
          `(${columns.map((_, columnIndex) => `$${rowIndex * columns.length + columnIndex + 1}`).join(",")})`,
      );
      await db.query(
        `insert into public.${table} (${columns.join(",")}) values ${tuples.join(",")}`,
        values,
      );
    }
  }
  for (const v of after.vampires)
    if (!before.vampires.some((x) => x.id === v.id) && v.status !== "creation")
      await db.query("update public.vampires set status=$2 where id=$1", [
        v.id,
        v.status,
      ]);
  if (JSON.stringify(before.liveTurn) !== JSON.stringify(after.liveTurn)) {
    if (after.liveTurn)
      await db.query(
        "insert into public.live_turns(room_id,vampire_id,turn_number) values($1,$2,$3) on conflict(room_id) do update set vampire_id=excluded.vampire_id,turn_number=excluded.turn_number",
        [after.game.id, after.liveTurn.vampireId, after.liveTurn.turnNumber],
      );
    else
      await db.query("delete from public.live_turns where room_id=$1", [
        after.game.id,
      ]);
  }
  if (
    before.game.chronology !== after.game.chronology ||
    before.game.region !== after.game.region
  )
    await db.query(
      "update public.rooms set chronology=$2,region=$3 where id=$1",
      [after.game.id, after.game.chronology, after.game.region],
    );
  if (before.game.status !== after.game.status)
    await db.query("update public.rooms set status=$2 where id=$1", [
      after.game.id,
      after.game.status,
    ]);
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
        )
      : v,
  );
}
