"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { Command, type GameCommand } from "../application/contracts";
import type { GameSnapshot } from "../domain/types";
import { Button, ErrorNotice } from "../components/ui/primitives";
import { Dialog, IconButton } from "../components/ui/Dialog";

type Save = Extract<GameCommand, { kind: "saveRecord" }>;
export type Collection = Save["collection"];
type Target = {
  collection: Collection;
  vampireId: string;
  id?: string | undefined;
  deleting?: boolean;
};
const labels: Record<Collection, string> = {
  vampires: "character record",
  memories: "Memory",
  skills: "Skill",
  marks: "Mark",
  characters: "Character",
  resources: "Resource",
  journal: "account",
};
const Context = createContext<{
  open: (target: Target) => void;
  owner: boolean;
  enabled: boolean;
  status: GameSnapshot["game"]["status"];
} | null>(null);

export function RecordActions({ collection, vampireId, id }: Target) {
  const context = useContext(Context);
  if (
    !context?.enabled ||
    context.status === "creation" ||
    (context.status === "ended" && collection !== "journal")
  )
    return null;
  const label = labels[collection];
  return (
    <span className="record-actions">
      <IconButton
        icon={id ? "edit" : "add"}
        label={`${id ? "Edit" : "Add"} ${label}`}
        onClick={() => context.open({ collection, vampireId, id })}
      />
      {id && context.owner && collection !== "vampires" && (
        <IconButton
          icon="delete"
          variant="primary"
          label={`Delete ${label}`}
          onClick={() =>
            context.open({ collection, vampireId, id, deleting: true })
          }
        />
      )}
    </span>
  );
}

export function RecordEditorProvider({
  snapshot,
  owner,
  enabled,
  send,
  children,
}: {
  snapshot: GameSnapshot;
  owner: boolean;
  enabled: boolean;
  send: (command: GameCommand) => Promise<void>;
  children: ReactNode;
}) {
  const [target, setTarget] = useState<Target | null>(null);
  return (
    <Context.Provider
      value={{ open: setTarget, owner, enabled, status: snapshot.game.status }}
    >
      {children}
      {target && (
        <Editor
          key={`${target.collection}:${target.id}:${target.deleting}`}
          snapshot={snapshot}
          target={target}
          send={send}
          close={() => setTarget(null)}
        />
      )}
    </Context.Provider>
  );
}

function Editor({
  snapshot: s,
  target: t,
  send,
  close,
}: {
  snapshot: GameSnapshot;
  target: Target;
  send: (c: GameCommand) => Promise<void>;
  close: () => void;
}) {
  const [data, setData] = useState<Save["data"]>(() => {
    const d: Save["data"] = {
      text: "",
      name: "",
      chronology: "",
      concealment: "",
      checked: false,
      stationary: false,
      state: "active",
      mortality: "mortal",
      status: "alive",
      experiences: [],
    };
    const x = s[t.collection].find((x) => x.id === t.id);
    if (x) {
      if ("description" in x) d.text = x.description;
      if ("origin" in x) {
        d.text = x.origin;
        d.chronology = x.chronology;
      }
      if ("body" in x) d.text = x.body;
      if ("name" in x) d.name = x.name;
      if ("theme" in x) {
        d.name = x.theme;
        d.text = x.theme;
        d.experiences = s.experiences
          .filter((e) => e.memoryId === x.id)
          .map((e) => ({ id: e.id, text: e.text }));
      }
      if ("checked" in x) d.checked = x.checked;
      if ("concealment" in x) d.concealment = x.concealment;
      if ("stationary" in x) d.stationary = x.stationary;
      if ("state" in x) d.state = x.state;
      if ("mortality" in x) {
        d.mortality = x.mortality;
        d.status = x.status;
      }
    }
    return d;
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const patch = (p: Partial<Save["data"]>) => setData((d) => ({ ...d, ...p }));
  const title = t.deleting
    ? `Confirm deletion of ${labels[t.collection]}`
    : `${t.id ? "Edit" : "Add"} ${labels[t.collection]}`;
  const slots = s.slots.filter(
    (x) =>
      x.vampireId === t.vampireId &&
      x.active &&
      !s.memories.some((m) => m.slotId === x.id),
  );
  return (
    <Dialog
      title={title}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <form
        className="record-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          try {
            await send(
              Command.parse(
                t.deleting
                  ? { kind: "deleteRecord", collection: t.collection, id: t.id }
                  : {
                      kind: "saveRecord",
                      collection: t.collection,
                      id: t.id,
                      vampireId: t.vampireId,
                      data,
                    },
              ),
            );
            close();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Unable to save.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {error && <ErrorNotice message={error} />}
        {t.deleting ? (
          <p>
            Delete this {labels[t.collection]} permanently?{" "}
            {t.collection === "memories" &&
              "Its Experiences will also be deleted."}{" "}
            This cannot be undone.
          </p>
        ) : (
          <fieldset disabled={busy} className="record-form">
            <legend className="sr-only">{title}</legend>
            {["memories", "characters", "vampires"].includes(t.collection) && (
              <label>
                {t.collection === "memories" ? "Theme" : "Name"}
                <input
                  required
                  maxLength={200}
                  value={data.name}
                  onChange={(e) =>
                    patch({
                      name: e.target.value,
                      ...(t.collection === "memories" && t.id
                        ? { text: e.target.value }
                        : {}),
                    })
                  }
                />
              </label>
            )}
            {t.collection === "vampires" && (
              <label>
                Chronicle starting date and place
                <input
                  maxLength={200}
                  value={data.chronology}
                  onChange={(e) => patch({ chronology: e.target.value })}
                />
              </label>
            )}
            {!(t.collection === "memories" && t.id) && (
              <label>
                {t.collection === "journal"
                  ? "Add a letter or an account"
                  : t.collection === "memories"
                    ? "Experience"
                    : t.collection === "vampires"
                      ? "Mortal background"
                      : "Description"}
                <textarea
                  aria-label={
                    t.collection === "journal"
                      ? "Add a letter or an account"
                      : t.collection === "memories"
                        ? "Experience"
                        : t.collection === "vampires"
                          ? "Mortal background"
                          : "Description"
                  }
                  required
                  rows={t.collection === "journal" ? 10 : 3}
                  maxLength={t.collection === "journal" ? 20000 : 2000}
                  value={data.text}
                  onChange={(e) => patch({ text: e.target.value })}
                />
              </label>
            )}
            {t.collection === "memories" && !t.id && (
              <label>
                Empty Memory slot
                <select
                  required
                  value={data.slotId ?? ""}
                  onChange={(e) =>
                    patch({ slotId: e.target.value || undefined })
                  }
                >
                  <option value="">Choose a slot</option>
                  {slots.map((x) => (
                    <option key={x.id} value={x.id}>
                      Slot {x.ordinal}
                    </option>
                  ))}
                </select>
                {!slots.length && (
                  <span className="field-hint">
                    All slots are full. Free a slot through prompt resolution
                    before adding a Memory.
                  </span>
                )}
              </label>
            )}
            {t.collection === "memories" &&
              data.experiences.map((x, i) => (
                <label key={x.id}>
                  Experience {i + 1}
                  <textarea
                    aria-label={`Experience ${i + 1}`}
                    required
                    maxLength={2000}
                    value={x.text}
                    onChange={(e) =>
                      patch({
                        experiences: data.experiences.map((y) =>
                          y.id === x.id ? { ...y, text: e.target.value } : y,
                        ),
                      })
                    }
                  />
                </label>
              ))}
            {t.collection === "marks" && (
              <label>
                Concealment
                <input
                  maxLength={2000}
                  value={data.concealment}
                  onChange={(e) => patch({ concealment: e.target.value })}
                />
              </label>
            )}
            {t.collection === "skills" && (
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={data.checked}
                  onChange={(e) => patch({ checked: e.target.checked })}
                />
                Checked
              </label>
            )}
            {t.collection === "resources" && (
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={data.stationary}
                  onChange={(e) => patch({ stationary: e.target.checked })}
                />
                Stationary
              </label>
            )}
            {["skills", "marks", "resources"].includes(t.collection) && (
              <label>
                State
                <select
                  value={data.state}
                  onChange={(e) =>
                    patch({ state: e.target.value as "active" | "lost" })
                  }
                >
                  <option value="active">Active</option>
                  <option value="lost">Lost</option>
                </select>
              </label>
            )}
            {t.collection === "characters" && (
              <div className="creation-grid">
                <label>
                  Mortality
                  <select
                    value={data.mortality}
                    onChange={(e) =>
                      patch({
                        mortality: e.target.value as "mortal" | "immortal",
                      })
                    }
                  >
                    <option value="mortal">Mortal</option>
                    <option value="immortal">Immortal</option>
                  </select>
                </label>
                <label>
                  Status
                  <select
                    value={data.status}
                    onChange={(e) =>
                      patch({
                        status: e.target.value as Save["data"]["status"],
                      })
                    }
                  >
                    {["alive", "dead", "lost", "converted"].map((x) => (
                      <option key={x} value={x}>
                        {x.charAt(0).toUpperCase() + x.slice(1)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {t.collection === "journal" && (
              <p className="field-hint">
                {t.id
                  ? "The original story date and author are preserved."
                  : `Story date: ${s.game.chronology || "Not set"}`}
              </p>
            )}
          </fieldset>
        )}
        <div className="step-actions">
          <Button variant="secondary" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={
              busy || (!t.id && t.collection === "memories" && !slots.length)
            }
          >
            {busy
              ? "Saving…"
              : t.deleting
                ? "Delete permanently"
                : t.collection === "journal"
                  ? "Save account"
                  : "Save changes"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
