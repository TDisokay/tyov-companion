import type { ActivityLog } from "../domain/types.ts";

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
