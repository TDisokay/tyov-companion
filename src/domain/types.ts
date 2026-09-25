/** Domain/transport contracts, not generated Supabase Row types.
 * UUID and ISODate must be runtime-validated at every import/API boundary (Phase 4).
 * PostgreSQL bigint values are transported as strings to avoid precision loss.
 */
export type UUID = string;
export type ISODate = string;
export type Revision = string;
export type Mode = "solo" | "epistolary" | "live";
export type RecordState = "active" | "lost";
export type GameStatus = "creation" | "playing" | "ended";
export type TraitKind = "memory" | "skill" | "resource" | "character" | "mark";
export interface Profile {
  id: UUID;
  username: string;
  avatarUrl: string;
  pronouns: string;
  bio: string;
  createdAt: ISODate;
}
export type PlayerProfile = Pick<
  Profile,
  "id" | "username" | "avatarUrl" | "pronouns"
>;
export interface RoomPlayer {
  userId: UUID;
  seat: number;
  profile: PlayerProfile;
}
export interface Rules {
  source: "TYOV-1.04";
  dice: "d10-d6" | "2d10-d6";
  promptScope: "game" | "vampire";
  allowTheft: boolean;
  diaryCapacity: 4;
  /** App conventions, not explicit book instructions. */
  startPrompt: 1;
  belowFirst: "clamp-to-first";
  beyondLast: "require-ending";
}
export interface Game {
  id: UUID;
  mode: Mode;
  status: GameStatus;
  revision: Revision;
  title: string;
  rules: Rules;
  chronology: string;
  region: string;
}
export interface Room extends Game {
  mode: "epistolary" | "live";
  ownerId: UUID;
}
export interface RoomMember {
  gameId: UUID;
  userId: UUID;
  seat: number;
  joinedAt: ISODate;
}
export interface LiveTurn {
  gameId: UUID;
  vampireId: UUID;
  turnNumber: Revision;
}
export interface Scoped {
  id: UUID;
  gameId: UUID;
}
export interface Vampire extends Scoped {
  /** Null only in an offline solo save. */
  playerId: UUID | null;
  name: string;
  origin: string;
  chronology: string;
  status: GameStatus;
  currentPrompt: number;
  endingReason: string | null;
}
export interface Skill extends Scoped {
  vampireId: UUID;
  description: string;
  checked: boolean;
  state: RecordState;
}
export interface Mark extends Scoped {
  vampireId: UUID;
  description: string;
  concealment: string;
  state: RecordState;
}
export interface Character extends Scoped {
  name: string;
  description: string;
  mortality: "mortal" | "immortal";
  status: "alive" | "dead" | "lost" | "converted";
  representsVampireId: UUID | null;
  createdByVampireId: UUID;
}
export interface CharacterRelationship {
  gameId: UUID;
  characterId: UUID;
  vampireId: UUID;
  description: string;
}
interface ResourceBase extends Scoped {
  holderId: UUID;
  description: string;
  stationary: boolean;
  state: RecordState;
}
export type Resource = ResourceBase &
  (
    | { kind: "ordinary"; memoryCapacity: null; ruleReference: null }
    | { kind: "diary"; memoryCapacity: 4; ruleReference: string | null }
    | {
        kind: "memory_container";
        memoryCapacity: number;
        ruleReference: string;
      }
  );
export interface MemorySlot extends Scoped {
  vampireId: UUID;
  ordinal: number;
  active: boolean;
  experienceCapacity: number;
  restriction: string | null;
  ruleReference: string | null;
}
interface MemoryBase extends Scoped {
  vampireId: UUID;
  theme: string;
  everDiary: boolean;
  experienceCapacity: number;
  ruleReference: string | null;
  createdAt: ISODate;
}
export type Memory = MemoryBase &
  (
    | { location: "mind"; slotId: UUID; containerId: null }
    | { location: "diary"; slotId: null; containerId: UUID; everDiary: true }
    | {
        location: "permanent";
        slotId: null;
        containerId: null;
        ruleReference: string;
      }
    | { location: "forgotten"; slotId: null; containerId: null }
  );
export interface Experience extends Scoped {
  vampireId: UUID;
  memoryId: UUID;
  ordinal: number;
  text: string;
  state: RecordState;
  createdAt: ISODate;
}
export interface PromptDefinition {
  gameId: UUID;
  number: number;
  variant: string;
  entryCount: number;
  sourceReference: string;
}
/** Variable entry count: base endings and alternate entries need not have 3 tiers. */
export interface PromptRef {
  number: number;
  tier: number;
}
export type D6 = 1 | 2 | 3 | 4 | 5 | 6;
export type D10 = D6 | 7 | 8 | 9 | 10;
export type NavigationRoll =
  | { kind: "d10-d6"; d10: D10; d6: D6 }
  | { kind: "2d10-d6"; d10: D10; d10Extra: D10; d6: D6 };
export interface PromptResolution extends Scoped {
  vampireId: UUID;
  prompt: PromptRef;
  scopeKey: UUID;
  status: "reserved" | "resolved" | "cancelled";
  roll: NavigationRoll | null;
  startPrompt: number;
  resolvedAt: ISODate | null;
}
export interface JournalEntry extends Scoped {
  chronology?: string;
  region?: string;
  vampireId: UUID;
  resolutionId: UUID | null;
  format: "journal" | "letter";
  body: string;
  visibility: "owner" | "room";
  createdAt: ISODate;
}
export type Json =
  null | boolean | number | string | Json[] | { [key: string]: Json };
/** Payload is a versioned public summary; NEVER put private journal prose here. */
export interface ActivityLog extends Scoped {
  revision: Revision;
  eventIndex: number;
  actorId: UUID;
  kind: string;
  payload: { [key: string]: Json };
  createdAt: ISODate;
}
export interface GameSnapshot {
  game: Game;
  vampires: Vampire[];
  characters: Character[];
  relationships: CharacterRelationship[];
  skills: Skill[];
  marks: Mark[];
  resources: Resource[];
  slots: MemorySlot[];
  memories: Memory[];
  experiences: Experience[];
  prompts: PromptDefinition[];
  resolutions: PromptResolution[];
  journal: JournalEntry[];
  logs: ActivityLog[];
  liveTurn: LiveTurn | null;
}
/** Archive includes forgotten records; character-view filtering never deletes them. */
export interface SoloSave {
  format: "tyov-save";
  schemaVersion: 1;
  exportedAt: ISODate;
  snapshot: GameSnapshot;
}
/** Phase 2 implements these ports with pure, deterministic state transitions.
 * Online randomness is generated on the server; offline randomness in the browser.
 */
export interface RandomSource {
  integerInclusive(min: number, max: number): number;
}
export interface GameRepository {
  load(gameId: UUID): Promise<GameSnapshot>;
  /** Compare-and-swap; same transaction stores state, events and revision. */
  save(snapshot: GameSnapshot, expectedRevision: Revision): Promise<void>;
}
export interface CommandEnvelope<T> {
  commandId: UUID;
  gameId: UUID;
  expectedRevision: Revision;
  command: T;
  // Actor identity comes from verified auth, never from the request body.
}
export type CommandResult =
  | { ok: true; revision: Revision; events: ActivityLog[] }
  | {
      ok: false;
      code: "FORBIDDEN" | "CONFLICT" | "INVALID" | "ENDED";
      message: string;
    };
export interface RuleException {
  resolutionId: UUID;
  sourceReference: string;
  explanation: string;
  // Explicit prompt exception record; never a general bypass flag.
}
