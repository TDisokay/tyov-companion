"use client";
import { useId, useRef, useState, type ReactNode } from "react";
import { Badge, Button, Empty, ErrorNotice, Panel } from "../ui/primitives";
import type { GameSnapshot } from "../../domain/types";
export interface RoomSummary {
  title: string;
  mode: "epistolary" | "live";
  isOwner: boolean;
  joinCode: string | null;
  members: { id: string; name: string; status: string }[];
}
export interface RoomLobbyProps {
  room: RoomSummary | null;
  snapshot: GameSnapshot;
  connected: boolean;
  onCreate: (title: string, mode: "epistolary" | "live") => Promise<void>;
  onJoin: (code: string) => Promise<void>;
  onLeave: () => Promise<void>;
  simulated?: boolean;
  settings?: ReactNode;
}
export function RoomLobby({
  room,
  snapshot: s,
  connected,
  onCreate,
  onJoin,
  onLeave,
  simulated = false,
  settings,
}: RoomLobbyProps) {
  const id = useId();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [title, setTitle] = useState(""),
    [code, setCode] = useState(""),
    [mode, setMode] = useState<"epistolary" | "live">("epistolary");
  const [copied, setCopied] = useState(false),
    [confirmLeave, setConfirmLeave] = useState(false);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update the room.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="space-y-6">
      <header>
        <p className="eyebrow">Company through the centuries</p>
        <h1>Multiplayer</h1>
        <p className="lede">
          Share a world, its people, and the things you leave behind.
        </p>
      </header>
      {simulated && (
        <p className="note">
          Local lobby rehearsal. The code DEMO-1204 works only in this preview;
          no online room is created. Opening or leaving a preview room restores
          the sample record.
        </p>
      )}
      {!connected && room && (
        <p role="status" className="note">
          Connection unavailable. Room actions are paused.
        </p>
      )}
      {error && <ErrorNotice message={error} />}
      {!room ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Begin a correspondence" eyebrow="Create a room">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(() => onCreate(title.trim(), mode));
              }}
            >
              <fieldset disabled={busy || !connected} className="space-y-4">
                <legend className="sr-only">Create room</legend>
                <div>
                  <label htmlFor={`${id}-title`}>Room name</label>
                  <input
                    id={`${id}-title`}
                    required
                    maxLength={160}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Letters from the long night"
                  />
                </div>
                <div>
                  <label htmlFor={`${id}-mode`}>How will you play?</label>
                  <select
                    id={`${id}-mode`}
                    value={mode}
                    onChange={(e) =>
                      setMode(e.target.value as "epistolary" | "live")
                    }
                  >
                    <option value="epistolary">
                      Epistolary — write in your own time
                    </option>
                    <option value="live">Live — take turns together</option>
                  </select>
                </div>
                <p className="small muted">
                  {mode === "epistolary"
                    ? "Each vampire writes letters asynchronously. Coordinate the passage of time together."
                    : "One vampire acts at a time. Dice and the shared record follow the current turn."}
                </p>
                {settings}
                <Button
                  type="submit"
                  disabled={busy || !title.trim() || !connected}
                >
                  {busy
                    ? "Opening…"
                    : simulated
                      ? "Preview a room"
                      : "Create room"}
                </Button>
              </fieldset>
            </form>
          </Panel>
          <Panel title="Answer an invitation" eyebrow="Join a room">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(() => onJoin(code.trim().toUpperCase()));
              }}
            >
              <fieldset disabled={busy || !connected} className="space-y-4">
                <legend className="sr-only">Join room</legend>
                <div>
                  <label htmlFor={`${id}-code`}>Join code</label>
                  <input
                    id={`${id}-code`}
                    required
                    minLength={6}
                    maxLength={32}
                    pattern="[A-Za-z0-9-]+"
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder={
                      simulated ? "DEMO-1204" : "Enter your invitation code"
                    }
                  />
                </div>
                <p className="small muted">
                  Ask the room owner for an invitation.
                </p>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={busy || !connected}
                >
                  Join room
                </Button>
              </fieldset>
            </form>
          </Panel>
        </div>
      ) : (
        <>
          <Panel
            title={room.title}
            eyebrow={
              room.mode === "live"
                ? "Live gathering"
                : "Epistolary correspondence"
            }
            aside={
              <Badge tone="green">
                {simulated
                  ? "Preview room"
                  : connected
                    ? "Connected"
                    : "Disconnected"}
              </Badge>
            }
          >
            {room.isOwner && room.joinCode && (
              <div className="invite">
                <div>
                  <p className="eyebrow">
                    {simulated ? "Sample invitation" : "Invitation code"}
                  </p>
                  <code>{room.joinCode}</code>
                </div>
                <Button
                  variant="secondary"
                  onClick={() =>
                    void run(async () => {
                      await navigator.clipboard.writeText(room.joinCode!);
                      setCopied(true);
                    })
                  }
                >
                  Copy code
                </Button>
                {copied && (
                  <span role="status" className="small">
                    Copied.
                  </span>
                )}
              </div>
            )}
            <ul className="member-list">
              {room.members.map((member, index) => (
                <li key={member.id}>
                  <span className="avatar" aria-hidden="true">
                    {member.name.slice(0, 1)}
                  </span>
                  <div>
                    <strong>{member.name}</strong>
                    <small>{member.status}</small>
                  </div>
                  <span className="small muted">Seat {index + 1}</span>
                </li>
              ))}
            </ul>
            {!room.members.length && <Empty>No players have arrived.</Empty>}
            {room.mode === "live" && (
              <p className="note">
                Current turn:{" "}
                {s.vampires.find((v) => v.id === s.liveTurn?.vampireId)?.name ||
                  "Waiting for play to begin"}
              </p>
            )}
            {confirmLeave ? (
              <div className="note">
                <p>
                  {simulated
                    ? "Leave this preview room and restore the sample solo record?"
                    : "Leave this room? Your character record will remain in the room archive."}
                </p>
                <div className="flex gap-3 mt-3">
                  <Button
                    disabled={busy || !connected}
                    onClick={() =>
                      void run(async () => {
                        await onLeave();
                        setConfirmLeave(false);
                      })
                    }
                  >
                    Confirm leave
                  </Button>
                  <Button
                    variant="quiet"
                    onClick={() => setConfirmLeave(false)}
                  >
                    Stay
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="quiet" onClick={() => setConfirmLeave(true)}>
                Leave room
              </Button>
            )}
          </Panel>
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="People in this world" eyebrow="Shared Characters">
              <ul className="trait-list">
                {s.characters.map((c) => (
                  <li key={c.id}>
                    <span>
                      <strong>{c.name}</strong>
                      <small>
                        {c.mortality} · {c.status}
                      </small>
                      {c.description}
                    </span>
                  </li>
                ))}
              </ul>
              {!s.characters.length && <Empty>No shared Characters yet.</Empty>}
            </Panel>
            <Panel title="Things that change hands" eyebrow="Resource pool">
              <ul className="trait-list">
                {s.resources.map((r) => (
                  <li key={r.id} className={r.state === "lost" ? "lost" : ""}>
                    <span>
                      {r.description}
                      <small>
                        {s.vampires.find((v) => v.id === r.holderId)?.name ||
                          "Unknown holder"}{" "}
                        ·{" "}
                        {r.state === "lost"
                          ? "Lost"
                          : r.stationary
                            ? "Stationary"
                            : "Portable"}
                      </small>
                    </span>
                  </li>
                ))}
              </ul>
              {!s.resources.length && <Empty>No Resources yet.</Empty>}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
