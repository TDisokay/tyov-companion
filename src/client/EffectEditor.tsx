"use client";
import { useState } from "react";
import { IconButton } from "../components/ui/Dialog";
import type { GameSnapshot } from "../domain/types";
import {
  Effect,
  effectKinds,
  type EffectInput,
} from "../application/contracts";
import { Button, Panel } from "../components/ui/primitives";
const labels: Record<EffectInput["kind"], string> = {
  restoreSkill: "Restore a lost Skill",
  restoreResource: "Restore a lost Resource",
  restoreMark: "Restore a lost Mark",
  gainSkill: "Gain a Skill",
  checkSkill: "Check a Skill (or substitute a Resource)",
  loseSkill: "Lose a Skill",
  uncheckSkill: "Uncheck a Skill",
  rewriteSkill: "Rewrite a Skill",
  gainResource: "Gain a Resource",
  loseResource: "Lose a Resource (or substitute a Skill)",
  takeResource: "Take another vampire’s Resource (no roll)",
  transferResource: "Give a Resource",
  stealResource: "Risk theft instead of losing your Resource (roll d6)",
  rewriteResource: "Rewrite a Resource",
  gainMark: "Gain a Mark",
  loseMark: "Lose a Mark",
  rewriteMark: "Rewrite a Mark",
  gainCharacter: "Create a Character",
  updateCharacter: "Update a Character",
  updateVampire: "Update your character record",
  loseCharacter: "Lose a Character",
  killCharacter: "Kill a Character",
  forgetMemory: "Forget a Memory",
  permanentMemory: "Make a Memory permanent",
  rewriteExperience: "Rewrite an Experience",
  loseExperience: "Lose an Experience",
  restoreMemory: "Restore a forgotten Memory",
  addSlot: "Gain a Memory slot",
  retireSlot: "Lose a Memory slot",
  resizeSlot: "Change a slot’s capacity",
  endVampire: "End your vampire’s story",
};
export function EffectEditor({
  snapshot: s,
  stages,
  vampireId,
  values,
  onChange,
  omit,
  setOmit,
  note,
  setNote,
}: {
  snapshot: GameSnapshot;
  stages?: GameSnapshot[];
  vampireId: string;
  values: EffectInput[];
  onChange: (e: EffectInput[]) => void;
  omit: boolean;
  setOmit: (v: boolean) => void;
  note: string;
  setNote: (v: string) => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  function targets(
    kind: EffectInput["kind"],
    index: number,
  ): { id: string; label: string }[] {
    const current = stages?.[index] ?? s;
    const skills = current.skills.filter(
        (x) => x.vampireId === vampireId && x.state === "active",
      ),
      resources = current.resources.filter(
        (x) => x.holderId === vampireId && x.state === "active",
      );
    if (kind === "restoreSkill")
      return current.skills
        .filter((x) => x.vampireId === vampireId && x.state === "lost")
        .map((x) => ({ id: x.id, label: x.description }));
    if (kind === "restoreMark")
      return current.marks
        .filter((x) => x.vampireId === vampireId && x.state === "lost")
        .map((x) => ({ id: x.id, label: x.description }));
    if (kind === "restoreResource")
      return current.resources
        .filter((x) => x.holderId === vampireId && x.state === "lost")
        .map((x) => ({ id: x.id, label: x.description }));
    if (kind === "checkSkill")
      return skills.some((x) => !x.checked)
        ? skills
            .filter((x) => !x.checked)
            .map((x) => ({ id: x.id, label: x.description }))
        : resources.map((x) => ({
            id: x.id,
            label: "Substitute: " + x.description,
          }));
    if (kind === "loseResource")
      return resources.length
        ? resources.map((x) => ({ id: x.id, label: x.description }))
        : skills
            .filter((x) => !x.checked)
            .map((x) => ({ id: x.id, label: "Substitute: " + x.description }));
    if (kind.includes("Skill"))
      return skills.map((x) => ({ id: x.id, label: x.description }));
    if (kind.includes("Resource"))
      return current.resources
        .filter(
          (x) =>
            (x.state === "active" || kind === "stealResource") &&
            (kind === "takeResource" || kind === "stealResource"
              ? x.holderId !== vampireId
              : x.holderId === vampireId),
        )
        .map((x) => ({
          id: x.id,
          label: `${x.description} - ${current.vampires.find((v) => v.id === x.holderId)?.name ?? "Unknown vampire"} (${x.state})`,
        }));
    if (kind.includes("Mark"))
      return current.marks
        .filter((x) => x.vampireId === vampireId && x.state === "active")
        .map((x) => ({ id: x.id, label: x.description }));
    if (kind.includes("Character"))
      return current.characters
        .filter((x) => !x.representsVampireId)
        .map((x) => ({ id: x.id, label: x.name }));
    if (kind.includes("Experience"))
      return current.experiences
        .filter((x) => x.vampireId === vampireId && x.state === "active")
        .map((x) => ({ id: x.id, label: x.text.slice(0, 80) }));
    if (kind.includes("Slot"))
      return current.slots
        .filter((x) => x.vampireId === vampireId && x.active)
        .map((x) => ({ id: x.id, label: `Slot ${x.ordinal}` }));
    return current.memories
      .filter((x) => x.vampireId === vampireId && x.location !== "permanent")
      .map((x) => ({ id: x.id, label: `${x.theme} (${x.location})` }));
  }
  const update = (i: number, patch: Partial<EffectInput>) =>
    onChange(values.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <Panel title="Account for the prompt’s effects" eyebrow="Trait changes">
      <p className="field-hint">
        Read the entry in your book. Add its mechanical changes in order, the
        changes take effect from top to bottom. Expand a change to edit it.
      </p>
      {values.map((effect, i) => (
        <section className="effect-card" key={effect.id ?? i}>
          <header className="effect-heading">
            <Button
              variant="quiet"
              aria-expanded={!collapsed.has(effect.id ?? String(i))}
              aria-controls={`effect-${effect.id ?? i}`}
              onClick={() =>
                setCollapsed((old) => {
                  const next = new Set(old),
                    key = effect.id ?? String(i);
                  if (next.has(key)) next.delete(key);
                  else next.add(key);
                  return next;
                })
              }
            >
              {i + 1}. {labels[effect.kind]}
            </Button>
            <IconButton
              icon="delete"
              variant="primary"
              label={`Remove change ${i + 1}`}
              onClick={() => onChange(values.filter((_, j) => j !== i))}
            />
          </header>
          <div
            className="effect-row"
            id={`effect-${effect.id ?? i}`}
            hidden={collapsed.has(effect.id ?? String(i))}
          >
            <label>
              Change {i + 1}
              <select
                value={effect.kind}
                onChange={(e) =>
                  onChange(
                    values.map((x, j) =>
                      j === i
                        ? Effect.parse({
                            kind: e.target.value,
                            id: crypto.randomUUID(),
                            ...(e.target.value === "updateVampire"
                              ? (() => {
                                  const v = (stages?.[i] ?? s).vampires.find(
                                    (v) => v.id === vampireId,
                                  )!;
                                  return {
                                    name: v.name,
                                    text: v.origin,
                                    chronology: v.chronology,
                                  };
                                })()
                              : {}),
                          })
                        : x,
                    ),
                  )
                }
              >
                {[
                  "Skill",
                  "Resource",
                  "Mark",
                  "Character",
                  "Memory",
                  "Experience",
                  "Slot",
                  "Vampire",
                ].map((group) => (
                  <optgroup
                    key={group}
                    label={
                      group === "Vampire"
                        ? "Your character record"
                        : group + " changes"
                    }
                  >
                    {effectKinds
                      .filter(
                        (k) =>
                          k.toLowerCase().includes(group.toLowerCase()) &&
                          (k !== "stealResource" || s.game.rules.allowTheft),
                      )
                      .map((k) => (
                        <option key={k} value={k}>
                          {labels[k]}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </label>
            {effect.kind === "takeResource" && (
              <p className="field-hint">
                Use when the prompt tells you to take a Resource. It transfers
                to you immediately; the other vampire no longer holds it.
              </p>
            )}
            {effect.kind === "stealResource" && (
              <p className="field-hint">
                Optional substitute when a prompt tells you to lose a Resource:
                roll 1–3 to take the chosen Resource; on 4–6 it becomes or
                remains Lost.
              </p>
            )}
            {![
              "gainSkill",
              "gainResource",
              "gainMark",
              "gainCharacter",
              "addSlot",
              "endVampire",
              "updateVampire",
            ].includes(effect.kind) && (
              <label>
                Target
                <select
                  value={effect.targetId ?? ""}
                  onChange={(e) => {
                    const targetId = e.target.value || undefined;
                    const current = stages?.[i] ?? s;
                    const patch: Partial<EffectInput> = { targetId };
                    if (effect.kind === "updateCharacter") {
                      const c = current.characters.find(
                        (x) => x.id === targetId,
                      );
                      if (c)
                        Object.assign(patch, {
                          name: c.name,
                          text: c.description,
                          mortality: c.mortality,
                          status: c.status,
                        });
                    }
                    if (effect.kind.startsWith("rewrite")) {
                      const trait = [
                        ...current.skills,
                        ...current.marks,
                        ...current.resources,
                      ].find((x) => x.id === targetId);
                      if (trait) {
                        patch.text = trait.description;
                        if ("concealment" in trait)
                          patch.name = trait.concealment;
                        if ("stationary" in trait)
                          patch.stationary = trait.stationary;
                      }
                      const experience = current.experiences.find(
                        (x) => x.id === targetId,
                      );
                      if (experience) patch.text = experience.text;
                    }
                    update(i, patch);
                  }}
                >
                  <option value="">
                    {["checkSkill", "loseResource", "loseSkill"].includes(
                      effect.kind,
                    )
                      ? "Choose a trait (or none if unable to pay)"
                      : "Choose a record"}
                  </option>
                  {targets(effect.kind, i).map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {[
              "gainSkill",
              "rewriteSkill",
              "gainResource",
              "rewriteResource",
              "gainMark",
              "rewriteMark",
              "gainCharacter",
              "updateCharacter",
              "rewriteExperience",
              "addSlot",
              "endVampire",
              "updateVampire",
            ].includes(effect.kind) && (
              <label>
                Description / changed text
                <textarea
                  aria-label="Description / changed text"
                  rows={1}
                  maxLength={2000}
                  value={effect.text}
                  onChange={(e) => update(i, { text: e.target.value })}
                />
              </label>
            )}
            {effect.kind === "updateVampire" && (
              <>
                <label>
                  Vampire name
                  <input
                    maxLength={200}
                    value={effect.name}
                    onChange={(e) => update(i, { name: e.target.value })}
                  />
                </label>
                <label>
                  Chronicle starting date and place
                  <input
                    maxLength={200}
                    value={effect.chronology}
                    onChange={(e) => update(i, { chronology: e.target.value })}
                  />
                </label>
                <p className="field-hint">
                  Description / changed text updates your mortal background.
                </p>
              </>
            )}
            {["gainMark", "rewriteMark"].includes(effect.kind) && (
              <label>
                Concealment
                <input
                  value={effect.name}
                  onChange={(e) => update(i, { name: e.target.value })}
                />
              </label>
            )}
            {["gainCharacter", "updateCharacter"].includes(effect.kind) && (
              <div className="effect-character-fields">
                <label>
                  Character name
                  <input
                    value={effect.name}
                    onChange={(e) => update(i, { name: e.target.value })}
                  />
                </label>
                <label>
                  Mortality
                  <select
                    value={effect.mortality}
                    onChange={(e) =>
                      update(i, {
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
                    value={effect.status}
                    onChange={(e) =>
                      update(i, {
                        status: e.target.value as EffectInput["status"],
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
            {["gainResource", "rewriteResource"].includes(effect.kind) && (
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={effect.stationary}
                  onChange={(e) => update(i, { stationary: e.target.checked })}
                />
                Stationary
              </label>
            )}
            {["addSlot", "resizeSlot"].includes(effect.kind) && (
              <label>
                Experience capacity
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={effect.capacity}
                  onChange={(e) =>
                    update(i, { capacity: Number(e.target.value) })
                  }
                />
              </label>
            )}
            {["transferResource", "restoreMemory"].includes(effect.kind) && (
              <label>
                {effect.kind === "restoreMemory" ? "Empty slot" : "Recipient"}
                <select
                  value={effect.recipientId ?? ""}
                  onChange={(e) =>
                    update(i, { recipientId: e.target.value || undefined })
                  }
                >
                  <option value="">Choose</option>
                  {effect.kind === "restoreMemory"
                    ? (stages?.[i] ?? s).slots
                        .filter(
                          (x) =>
                            x.vampireId === vampireId &&
                            x.active &&
                            !(stages?.[i] ?? s).memories.some(
                              (m) => m.slotId === x.id,
                            ),
                        )
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            Slot {x.ordinal}
                          </option>
                        ))
                    : s.vampires
                        .filter(
                          (x) => x.id !== vampireId && x.status === "playing",
                        )
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                </select>
              </label>
            )}
          </div>
        </section>
      ))}
      <div className="effect-footer-controls">
        <Button
          variant="primary"
          onClick={() =>
            onChange([
              ...values,
              Effect.parse({ kind: "gainSkill", id: crypto.randomUUID() }),
            ])
          }
        >
          Add a trait change
        </Button>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={omit}
            onChange={(e) => setOmit(e.target.checked)}
          />
          <span>
            This prompt explicitly omits an Experience, or I am recording the
            ending without one.
          </span>
        </label>
        {omit && (
          <label className="effect-exception-note">
            Explain the exemption or ending
            <textarea
              required
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        )}
      </div>
    </Panel>
  );
}
