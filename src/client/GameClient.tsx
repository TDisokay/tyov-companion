"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GameSnapshot, NavigationRoll } from "../domain/types";
import type { GameCommand, EffectInput } from "../application/contracts";
import { SharedPools } from "./SharedPools";
import { CharacterRecord } from "../components/record/CharacterRecord";
import { PromptPanel } from "../components/prompts/PromptPanel";
import { emptyDraft, type ResolutionDraft } from "../components/prompts/model";
import { ActivityFeed } from "../components/rooms/ActivityFeed";
import { Button, Panel, ErrorNotice } from "../components/ui/primitives";
import { CreationForm } from "./CreationForm";
import { EffectEditor } from "./EffectEditor";
import { api, configured, supabase } from "./supabase";
import {
  commitSolo,
  loadSolo,
  readDraft,
  saveDraft,
  clearDraft,
} from "../storage/local";
import { executeGame } from "../application/commands";
import { archive, download, journalMarkdown } from "../storage/archive";
type Page = "record" | "prompt" | "journal" | "room" | "shared" | "activity";
interface RoomResponse {
  state: GameSnapshot;
  ownerId: string;
  members: { userId: string; seat: number }[];
}
export function GameClient({
  id,
  mode,
}: {
  id: string;
  mode: "solo" | "room";
}) {
  const [state, setState] = useState<GameSnapshot | null>(null),
    [meta, setMeta] = useState<Omit<RoomResponse, "state"> | null>(null),
    [userId, setUserId] = useState<string | null>(null),
    [error, setError] = useState(""),
    [page, setPage] = useState<Page>("record"),
    [online, setOnline] = useState(true),
    [saving, setSaving] = useState(false),
    [code, setCode] = useState("");
  const [draft, setDraft] = useState<ResolutionDraft>(emptyDraft),
    [effects, setEffects] = useState<EffectInput[]>([]),
    [omit, setOmit] = useState(false),
    [note, setNote] = useState(""),
    [viewId, setViewId] = useState("");
  const [journalBody, setJournalBody] = useState("");
  const [notifications, setNotifications] = useState<
    { id: string; text: string }[]
  >([]);
  const [unread, setUnread] = useState(0);
  const seenRevision = useRef<bigint | null>(null);
  const [chronology, setChronology] = useState("");
  const [region, setRegion] = useState("");
  const [editingTime, setEditingTime] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  const cached = useRef<{ signature: string; body: unknown } | null>(null);
  const lock = useRef(false);
  const refreshInFlight = useRef<Promise<void> | null>(null);
  const refreshEpoch = useRef(0);
  const applyRoom = useCallback((result: RoomResponse) => {
    setState((previous) =>
      previous &&
      BigInt(previous.game.revision) > BigInt(result.state.game.revision)
        ? previous
        : result.state,
    );
    setMeta({ ownerId: result.ownerId, members: result.members });
  }, []);
  const own = state?.vampires.find(
    (v) => mode === "solo" || v.playerId === userId,
  );
  const selected =
    state?.vampires.find((v) => v.id === viewId) ?? own ?? state?.vampires[0];
  const pending = state?.resolutions.find(
    (r) => r.vampireId === own?.id && r.status === "reserved",
  );
  const draftKey = `${mode}:${id}:${userId ?? "local"}:${pending?.id ?? "none"}`;
  useEffect(() => {
    if (mode === "room")
      setCode(sessionStorage.getItem(`tyov-invite:${id}`) ?? "");
  }, [id, mode]);
  const refresh = useCallback((): Promise<void> => {
    if (lock.current) return Promise.resolve();
    if (refreshInFlight.current) return refreshInFlight.current;
    const epoch = refreshEpoch.current;
    const request = (async () => {
      if (mode === "solo") {
        const result = await loadSolo(id);
        if (epoch === refreshEpoch.current) setState(result);
        return;
      }
      if (!configured()) throw new Error("Multiplayer is not configured.");
      const {
        data: { session },
      } = await supabase().auth.getSession();
      if (!session) throw new Error("Sign in to open this room.");
      const result = (await api(`/api/rooms/${id}`)) as RoomResponse;
      if (epoch !== refreshEpoch.current) return;
      setUserId(session.user.id);
      applyRoom(result);
    })().catch((error) => {
      if (epoch === refreshEpoch.current) throw error;
    });
    refreshInFlight.current = request;
    void request
      .finally(() => {
        if (refreshInFlight.current === request) refreshInFlight.current = null;
      })
      .catch(() => {});
    return request;
  }, [id, mode, applyRoom]);
  useEffect(() => {
    let disposed = false;
    const update = () =>
      refresh().catch((e) => {
        if (!disposed) {
          setError(e.message);
          if (/access|Sign in|expired/.test(e.message)) setState(null);
        }
      });
    void update();
    const interval =
      mode === "room"
        ? setInterval(() => {
            if (!document.hidden && navigator.onLine) void update();
          }, 30000)
        : null;
    const channel = mode === "solo" ? new BroadcastChannel("tyov-saves") : null;
    if (channel)
      channel.onmessage = (e) => {
        if (e.data === id) void update();
      };
    const onlineEvent = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) void update();
    };
    setOnline(navigator.onLine);
    const visibleEvent = () => {
      if (!document.hidden) void update();
    };
    document.addEventListener("visibilitychange", visibleEvent);
    window.addEventListener("online", onlineEvent);
    window.addEventListener("offline", onlineEvent);
    const realtime =
      mode === "room" && configured()
        ? supabase()
            .channel(`room:${id}`)
            .on(
              "postgres_changes",
              {
                event: "INSERT",
                schema: "public",
                table: "logs",
                filter: `room_id=eq.${id}`,
              },
              () => void update(),
            )
            .subscribe()
        : null;
    return () => {
      disposed = true;
      refreshEpoch.current++;
      refreshInFlight.current = null;
      document.removeEventListener("visibilitychange", visibleEvent);
      if (interval) clearInterval(interval);
      channel?.close();
      if (realtime) void supabase().removeChannel(realtime);
      window.removeEventListener("online", onlineEvent);
      window.removeEventListener("offline", onlineEvent);
    };
  }, [id, mode, refresh]);
  useEffect(() => {
    let active = true;
    setDraftReady(false);
    void readDraft(draftKey)
      .then((value) => {
        if (!active) return;
        const saved = value as
          | {
              draft: ResolutionDraft;
              effects: EffectInput[];
              omit: boolean;
              note: string;
            }
          | undefined;
        setDraft(saved?.draft ?? emptyDraft());
        setEffects(saved?.effects ?? []);
        setOmit(saved?.omit ?? false);
        setNote(saved?.note ?? "");
        setDraftReady(true);
      })
      .catch(() => {
        if (active) {
          setError(
            "Draft storage is unavailable. Keep a copy of your response before leaving.",
          );
          setDraftReady(true);
        }
      });
    return () => {
      active = false;
    };
  }, [draftKey]);
  useEffect(() => {
    if (!draftReady || !pending) return;
    const timer = setTimeout(
      () =>
        void saveDraft(draftKey, { draft, effects, omit, note }).catch(() =>
          setError(
            "Your draft could not be saved locally. Keep this tab open or copy your response.",
          ),
        ),
      250,
    );
    return () => clearTimeout(timer);
  }, [draft, draftReady, draftKey, effects, omit, note, pending]);
  useEffect(() => {
    if (!state) return;
    const revision = BigInt(state.game.revision);
    const previous = seenRevision.current;
    seenRevision.current = revision;
    if (previous === null || revision <= previous) return;
    const additions = state.logs.filter(
      (log) =>
        BigInt(log.revision) > previous &&
        ![
          "Rotated the invitation.",
          "Created the room.",
          "A player joined.",
          "A player left the room.",
        ].includes(String(log.payload.summary ?? "")),
    );
    if (!additions.length) return;
    setNotifications((old) =>
      [
        ...old,
        ...additions.map((log) => ({
          id: log.id,
          text: String(log.payload.summary ?? log.kind),
        })),
      ].slice(-5),
    );
    if (page !== "activity") setUnread((n) => n + additions.length);
  }, [state, page]);
  async function exportJournal() {
    try {
      const full =
        mode === "room"
          ? ((await api(`/api/rooms/${id}`)).state as GameSnapshot)
          : state!;
      download("tyov-journal.md", journalMarkdown(full), "text/markdown");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed.");
    }
  }
  async function send(command: GameCommand) {
    if (lock.current || !state) return;
    lock.current = true;
    refreshEpoch.current++;
    refreshInFlight.current = null;
    setSaving(true);
    setError("");
    const signature = JSON.stringify(command);
    if (cached.current?.signature !== signature)
      cached.current = {
        signature,
        body: {
          commandId: crypto.randomUUID(),
          expectedRevision: state.game.revision,
          command,
        },
      };
    try {
      if (mode === "solo") {
        const b = cached.current.body as {
          commandId: string;
          expectedRevision: string;
        };
        setState(
          await commitSolo(id, b.expectedRevision, b.commandId, command),
        );
      } else {
        const result = await api(`/api/rooms/${id}`, cached.current.body);
        if (result.joinCode) setCode(result.joinCode);
        if (command.kind === "leave") {
          window.location.assign("/rooms");
          return;
        }
        applyRoom(result as RoomResponse);
      }
      cached.current = null;
      if (command.kind === "resolve") {
        void clearDraft(draftKey).catch(() => {});
        setDraft(emptyDraft());
        setEffects([]);
        setOmit(false);
        setNote("");
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "The change failed.";
      if (/changed|Reload/.test(message)) {
        cached.current = null;
        lock.current = false;
        await refresh().catch(() => {});
      }
      setError(message);
      throw e;
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  const act = (c: GameCommand) => void send(c).catch(() => {});
  if (!state)
    return (
      <div className="home">
        <Link
          className="muted-link"
          href={mode === "solo" ? "/solo" : "/rooms"}
        >
          Back to chronicles
        </Link>
        {error ? (
          <>
            <ErrorNotice message={error} />
            <Link href="/login">Sign in</Link>
          </>
        ) : (
          <p role="status">Opening the archive…</p>
        )}
      </div>
    );
  const currentState = state;
  let placementState = state,
    projectionError = "";
  const effectStages: GameSnapshot[] = [state];
  if (
    page === "prompt" &&
    pending &&
    own &&
    !effects.some((e) => e.kind === "stealResource")
  ) {
    for (let count = 1; count <= effects.length; count++) {
      try {
        const projected = executeGame(
          state,
          {
            kind: "resolve",
            resolutionId: pending.id,
            draft: { ...draft, effectsConfirmed: true },
            effects: effects.slice(0, count),
            omitExperience: true,
            exceptionNote: "Placement preview",
          },
          {
            userId,
            vampireId: own.id,
            owner: meta?.ownerId === userId || mode === "solo",
            memberCount: 1,
            turnOrder: [own.id],
          },
          {
            id: () => crypto.randomUUID(),
            now: () => new Date().toISOString(),
            integer: () => {
              throw new Error("Random effects are resolved on submission.");
            },
          },
          true,
        ).state;
        projected.game.status = state.game.status;
        projected.vampires = projected.vampires.map((v) => ({
          ...v,
          status: state.vampires.find((x) => x.id === v.id)!.status,
        }));
        effectStages.push(projected);
        placementState = projected;
      } catch (e) {
        projectionError =
          e instanceof Error
            ? e.message
            : "Complete trait changes to preview placement.";
        break;
      }
    }
  }
  const canAct = Boolean(
    own &&
    own.status === "playing" &&
    state.game.status === "playing" &&
    (mode === "solo" || online) &&
    (state.game.mode !== "live" || state.liveTurn?.vampireId === own.id),
  );
  const items = state.logs
    .filter(
      (log) =>
        ![
          "Rotated the invitation.",
          "Created the room.",
          "A player joined.",
          "A player left the room.",
        ].includes(String(log.payload.summary ?? "")),
    )
    .slice(-20)
    .reverse()
    .map((log) => ({
      id: log.id,
      actor:
        state.vampires.find(
          (v) => v.playerId === log.actorId || v.id === log.actorId,
        )?.name ?? "Room",
      description: String(log.payload.summary ?? log.kind),
      timeLabel: new Date(log.createdAt).toLocaleString(),
      ...(log.payload.roll
        ? { roll: log.payload.roll as unknown as NavigationRoll }
        : {}),
    }));
  return (
    <div className="home" style={{ maxWidth: 1400 }}>
      <div className="runtime-header">
        <h2>{state.game.title}</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => void exportJournal()}>
            Export journal
          </Button>
          {mode === "solo" && (
            <Button
              variant="secondary"
              onClick={() =>
                download(
                  "tyov-save.json",
                  JSON.stringify(archive(currentState), null, 2),
                )
              }
            >
              Export save
            </Button>
          )}
          <Button
            variant="secondary"
            onClick={() => void refresh().catch((e) => setError(e.message))}
          >
            Reload record
          </Button>
        </div>
      </div>
      <section className="timeline-panel" aria-label="Story timeline">
        <div>
          <p className="eyebrow">In-world time</p>
          <strong>
            {state.game.chronology || own?.chronology || "Date not set"}
          </strong>
          {state.game.region && <span> · {state.game.region}</span>}
        </div>
        {(mode === "solo" || meta?.ownerId === userId) &&
          state.game.status !== "ended" && (
            <Button
              variant="primary"
              onClick={() => {
                setChronology(state.game.chronology || own?.chronology || "");
                setRegion(state.game.region);
                setEditingTime(!editingTime);
              }}
            >
              Update story time
            </Button>
          )}
        {editingTime && (
          <form
            className="timeline-form"
            onSubmit={(e) => {
              e.preventDefault();
              void send({ kind: "setTimeline", chronology, region })
                .then(() => setEditingTime(false))
                .catch(() => {});
            }}
          >
            <label>
              Current date or era
              <input
                required
                maxLength={200}
                placeholder="e.g. Winter, 1450 — twenty years later"
                value={chronology}
                onChange={(e) => setChronology(e.target.value)}
              />
            </label>
            <label>
              Current place
              <input
                maxLength={200}
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                placeholder="e.g. Venice"
              />
            </label>
            <Button type="submit" disabled={saving || !chronology.trim()}>
              Save story time
            </Button>
          </form>
        )}
      </section>
      <aside
        className="activity-notifications"
        aria-live="polite"
        aria-label="Activity notifications"
      >
        {notifications.map((n) => (
          <div className="activity-toast" key={n.id}>
            <span>{n.text}</span>
            <Button
              variant="quiet"
              disabled={saving}
              onClick={() => {
                setPage("activity");
                setUnread(0);
                setNotifications([]);
              }}
            >
              View activity
            </Button>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() =>
                setNotifications((old) => old.filter((x) => x.id !== n.id))
              }
            >
              ×
            </button>
          </div>
        ))}
      </aside>
      {error && <ErrorNotice message={error} />}
      {state.game.status === "creation" && mode === "room" && (
        <p className="note">
          Waiting for each player to create a vampire. The owner starts the
          chronicle when everyone is ready.
        </p>
      )}
      {!own && state.game.status === "creation" ? (
        <CreationForm
          onSubmit={(creation) => send({ kind: "createVampire", creation })}
        />
      ) : (
        <>
          <div
            className="game-nav chronicle-nav"
            role="group"
            aria-label="Chronicle panels"
          >
            {(
              [
                "prompt",
                "record",
                ...(mode === "room" ? ["shared"] : []),
                "journal",
                "activity",
                ...(mode === "room" ? ["room"] : []),
              ] as Page[]
            ).map((p) => (
              <Button
                key={p}
                disabled={saving}
                variant={page === p ? "primary" : "secondary"}
                aria-pressed={page === p}
                onClick={() => {
                  setPage(p);
                  if (p === "activity") setUnread(0);
                  document
                    .querySelector(".runtime-header")
                    ?.scrollIntoView({ block: "start" });
                }}
              >
                {p === "record"
                  ? "Record"
                  : p === "prompt"
                    ? "Prompt"
                    : p === "journal"
                      ? "Journal"
                      : p === "shared"
                        ? "Shared"
                        : p === "activity"
                          ? `Activity${unread ? ` (${unread})` : ""}`
                          : "Room"}
              </Button>
            ))}
          </div>
          {page === "record" && state.vampires.length > 1 && (
            <label>
              View a vampire
              <select
                value={selected?.id ?? ""}
                onChange={(e) => setViewId(e.target.value)}
              >
                {state.vampires.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="runtime-layout">
            <main>
                <>
                  {page === "shared" && <SharedPools snapshot={state} />}
                  {page === "activity" && (
                    <Panel title="Recent activity" eyebrow="The passsing hour">
                      <ActivityFeed items={items} />
                    </Panel>
                  )}
                  {page === "record" && selected && (
                    <CharacterRecord snapshot={state} vampireId={selected.id} />
                  )}
                  {page === "prompt" && own && (
                    <PromptPanel
                      snapshot={placementState}
                      vampireId={own.id}
                      draft={draft}
                      onDraftChange={setDraft}
                      onReserve={() => send({ kind: "reserve" })}
                      onResolve={(d) => {
                        if (!pending) throw new Error("No prompt is pending.");
                        return send({
                          kind: "resolve",
                          resolutionId: pending.id,
                          draft: { ...d, effectsConfirmed: true },
                          effects,
                          omitExperience: omit,
                          exceptionNote: note,
                        });
                      }}
                      canAct={canAct}
                      saving={saving || !draftReady}
                      blockedReason={
                        state.game.status === "creation"
                          ? "Wait for the owner to start the chronicle."
                          : !online
                            ? "You are offline. Reconnect to continue."
                            : state.game.mode === "live"
                              ? `Current turn: ${state.vampires.find((v) => v.id === state.liveTurn?.vampireId)?.name ?? "none"}`
                              : "Your vampire cannot act right now."
                      }
                      omitExperience={omit}
                      effectControls={
                        <>
                          {projectionError && (
                            <p role="status" className="note">
                              Complete trait changes: {projectionError}
                            </p>
                          )}
                          <EffectEditor
                            stages={effectStages}
                            snapshot={state}
                            vampireId={own.id}
                            values={effects}
                            onChange={setEffects}
                            omit={omit}
                            setOmit={setOmit}
                            note={note}
                            setNote={setNote}
                          />
                        </>
                      }
                    />
                  )}
                  {page === "journal" && (
                    <Panel title="Letters and Accounts">
                      {own && (
                        <form
                          className="space-y-3 mb-6"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void send({
                              kind: "writeJournal",
                              body: journalBody,
                            })
                              .then(() => setJournalBody(""))
                              .catch(() => {});
                          }}
                        >
                          <label>
                            Add a letter or an account
                            <textarea
                              required
                              maxLength={20000}
                              rows={5}
                              value={journalBody}
                              onChange={(e) => setJournalBody(e.target.value)}
                            />
                          </label>
                          <Button
                            type="submit"
                            disabled={saving || !journalBody.trim()}
                          >
                            Save account
                          </Button>
                        </form>
                      )}
                      {!state.journal.length && (
                        <p>No entries have been written yet.</p>
                      )}
                      {[...state.journal]
                        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                        .map((j) => {
                          const resolution = state.resolutions.find(
                            (r) => r.id === j.resolutionId,
                          );
                          return (
                            <details
                              key={j.id}
                              className="journal-entry journal-card"
                            >
                              <summary>
                                <strong>
                                  {state.vampires.find(
                                    (v) => v.id === j.vampireId,
                                  )?.name ?? "Unknown author"}
                                </strong>
                                <span className="journal-context">
                                  {j.chronology || "Story date not recorded"} ·{" "}
                                  {j.region || "Place not recorded"}
                                </span>
                                <span className="journal-context">
                                  {resolution
                                    ? `Prompt ${resolution.prompt.number}, entry ${resolution.prompt.tier}`
                                    : "Freeform account"}
                                </span>
                                <span className="journal-preview">
                                  {j.body.slice(0, 180)}
                                  {j.body.length > 180 ? "…" : ""}
                                </span>
                                <span className="field-hint">
                                  Open / close account
                                </span>
                              </summary>
                              <p className="journal-body">{j.body}</p>
                            </details>
                          );
                        })}
                    </Panel>
                  )}
                  {page === "room" && meta && (
                    <Panel title="Around the table">
                      <ul className="member-list">
                        {meta.members.map((m) => (
                          <li key={m.userId}>
                            {state.vampires.find((v) => v.playerId === m.userId)
                              ?.name ?? "Creating a vampire"}
                            {m.userId === userId ? " (you)" : ""}
                            {m.userId === meta.ownerId ? " · Owner" : ""}
                          </li>
                        ))}
                      </ul>
                      {code && (
                        <p className="note">
                          Invitation code: <strong>{code}</strong>
                          <br />
                          Expires in seven days. Share it with your group.
                        </p>
                      )}
                      {state.game.status === "creation" &&
                        meta.members.length < 2 && (
                          <p className="note">
                            Invite at least one other player. Two players must
                            join and everyone must create a vampire before the
                            chronicle can begin.
                          </p>
                        )}
                      {meta.ownerId === userId ? (
                        <div className="flex flex-wrap gap-3">
                          {state.game.status === "creation" && (
                            <>
                              <Button
                                disabled={
                                  saving ||
                                  meta.members.length < 2 ||
                                  meta.members.some(
                                    (member) =>
                                      !state.vampires.some(
                                        (v) => v.playerId === member.userId,
                                      ),
                                  )
                                }
                                onClick={() => act({ kind: "start" })}
                              >
                                Start chronicle
                              </Button>
                              <Button
                                variant="secondary"
                                disabled={saving}
                                onClick={() => act({ kind: "rotateInvite" })}
                              >
                                Rotate invitation
                              </Button>
                            </>
                          )}
                          {state.game.status !== "ended" && (
                            <Button
                              variant="primary"
                              disabled={saving}
                              onClick={() => {
                                if (
                                  confirm(
                                    "Close this room for everyone? Existing records remain readable.",
                                  )
                                )
                                  act({ kind: "close" });
                              }}
                            >
                              Close room
                            </Button>
                          )}
                        </div>
                      ) : (
                        <Button
                          variant="quiet"
                          disabled={saving}
                          onClick={() => {
                            if (
                              confirm(
                                "Leave this room? Your vampire remains in its archive and you lose room access.",
                              )
                            )
                              act({ kind: "leave" });
                          }}
                        >
                          Leave room
                        </Button>
                      )}
                    </Panel>
                  )}
                </>
            </main>
          </div>
        </>
      )}
    </div>
  );
}
