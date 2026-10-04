import type {
  ActivityLog,
  GameSnapshot,
  PlayerProfile,
} from "../domain/types.ts";

const roomManagementSummaries = new Set([
  "Rotated the invitation.",
  "Created the room.",
  "A player joined.",
  "A player left the room.",
]);

/** Keep the feed and unread notifications consistent about visible events. */
export function isChronicleActivity(log: ActivityLog): boolean {
  return !roomManagementSummaries.has(String(log.payload.summary ?? ""));
}

export function activityActor(
  log: ActivityLog,
  s: GameSnapshot,
  profiles: readonly PlayerProfile[] = [],
) {
  const vampire = s.vampires.find(
    (v) => v.playerId === log.actorId || v.id === log.actorId,
  );
  return (
    profiles.find((p) => p.id === log.actorId || p.id === vampire?.playerId)
      ?.username ??
    vampire?.name ??
    "Unknown player"
  );
}
