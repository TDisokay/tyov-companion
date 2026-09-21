"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { GameSnapshot, UUID } from "../../domain/types";
import { Button, Badge, Empty, ErrorNotice, Panel } from "../ui/primitives";
import type { ResolutionDraft } from "./model";
export interface PromptPanelProps {
  snapshot: GameSnapshot;
  vampireId: UUID;
  draft: ResolutionDraft;
  onDraftChange: (draft: ResolutionDraft) => void;
  onReserve: () => Promise<void>;
  onResolve: (draft: ResolutionDraft) => Promise<void>;
  effectControls?: ReactNode;
  omitExperience?: boolean;
  canAct: boolean;
  saving?: boolean;
  blockedReason?: string;
  promptText?: string;
  practice?: boolean;
}
export function PromptPanel({
  snapshot: s,
  vampireId,
  draft: d,
  onDraftChange,
  onReserve,
  onResolve,
  canAct,
  saving = false,
  blockedReason,
  promptText,
  practice = false,
  effectControls,
  omitExperience = false,
}: PromptPanelProps) {
  const uid = useId();
  const [step, setStep] = useState(0);
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = s.resolutions.find(
    (r) => r.vampireId === vampireId && r.status === "reserved",
  );
  useEffect(() => setStep(0), [pending?.id]);
  const vampire = s.vampires.find((v) => v.id === vampireId);
  const appendable = s.memories.filter(
    (m) =>
      m.vampireId === vampireId &&
      m.location === "mind" &&
      !m.everDiary &&
      s.experiences.filter((e) => e.memoryId === m.id && e.state === "active")
        .length < m.experienceCapacity,
  );
  const slots = s.slots.filter((x) => x.vampireId === vampireId && x.active);
  const occupied = s.memories.find((m) => m.slotId === d.slotId);
  const diaries = s.resources.filter(
    (r) =>
      r.holderId === vampireId && r.kind === "diary" && r.state === "active",
  );
  const eligibleDiaries = diaries.filter(
    (r) => s.memories.filter((m) => m.containerId === r.id).length < 4,
  );
  const done = vampire?.status === "ended" || s.game.status === "ended";
  const disabled = busy || saving || !canAct || done;
  const letterRequired = s.game.mode !== "solo";
  const change = (patch: Partial<ResolutionDraft>) =>
    onDraftChange({ ...d, ...patch });
  async function run(action: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "The change could not be saved. Your draft is still here.",
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="space-y-6">
      <header>
        <p className="eyebrow">A page in the long night</p>
        <h1>Answer the years.</h1>
        <p className="lede">
          An event becomes an Experience. Decide what deserves to remain.
        </p>
      </header>
      {!canAct && !done && (
        <p role="status" className="note">
          {blockedReason || "You cannot act right now."}
        </p>
      )}
      {done && (
        <p role="status" className="note">
          This story has ended. Its record remains available.
        </p>
      )}
      {error && <ErrorNotice message={error} />}
      <Panel
        title={
          pending
            ? `Prompt ${pending.prompt.number} · Entry ${pending.prompt.tier}`
            : "The next encounter"
        }
        eyebrow="The prompt"
        aside={
          <Badge>
            {practice
              ? "Original practice exercise"
              : letterRequired
                ? "Letter"
                : "Chronicle"}
          </Badge>
        }
      >
        {pending ? (
          <>
            <div className="prompt-prose">
              {promptText ||
                "Read this numbered prompt and entry in your copy of Thousand Year Old Vampire."}
            </div>
            <p className="small muted">
              {pending.roll
                ? `d10 ${pending.roll.d10}${pending.roll.kind === "2d10-d6" ? ` + d10 ${pending.roll.d10Extra}` : ""} − d6 ${pending.roll.d6}`
                : "Opening encounter saved in an earlier version · no recorded roll"}
            </p>
          </>
        ) : (
          <>
            <p className="mb-5">
              Roll {s.game.rules.dice === "2d10-d6" ? "2d10 − d6" : "d10 − d6"}{" "}
              to find your next prompt, including the first encounter. Start at
              position {vampire?.currentPrompt ?? 1}; backward movement stops at
              prompt 1.
            </p>
            <Button disabled={disabled} onClick={() => void run(onReserve)}>
              {busy ? "Finding the page…" : "Find next prompt"}
            </Button>
          </>
        )}
      </Panel>
      {pending && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (step < 2) {
              setStep(step + 1);
              return;
            }
            if (
              (!omitExperience && !d.experience.trim()) ||
              (letterRequired && !d.journal.trim())
            ) {
              setStep(1);
              setError(
                letterRequired && !d.journal.trim()
                  ? "Write a letter to the other vampires before resolving this prompt."
                  : "Write an Experience before resolving this prompt.",
              );
              return;
            }
            void run(() => onResolve(d));
          }}
          aria-busy={busy}
        >
          <fieldset disabled={disabled} className="space-y-6">
            <legend className="sr-only">Resolve the current prompt</legend>
            <div
              className="section-nav"
              role="group"
              aria-label="Resolution steps"
            >
              {["1. Trait changes", "2. Write", "3. Remember"].map(
                (label, i) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={step === i}
                    onClick={() => setStep(i)}
                  >
                    {label}
                  </button>
                ),
              )}
            </div>
            {step === 0 && effectControls}
            {step === 1 && (
              <Panel title="Put it into words" eyebrow="The response">
                <label htmlFor={`${uid}-experience`}>Experience</label>
                <p id={`${uid}-hint`} className="field-hint">
                  One evocative sentence: what happened, and why it matters to
                  your vampire.
                </p>
                <textarea
                  id={`${uid}-experience`}
                  required={!omitExperience}
                  disabled={omitExperience}
                  maxLength={2000}
                  rows={3}
                  value={d.experience}
                  onChange={(e) => change({ experience: e.target.value })}
                  aria-describedby={`${uid}-hint`}
                  placeholder="I returned to the city of my birth; even its name had changed."
                />
                <label htmlFor={`${uid}-journal`} className="mt-5">
                  {letterRequired
                    ? "Letter to the other vampires"
                    : "Journal entry"}{" "}
                  {!letterRequired && <span className="muted">— optional</span>}
                </label>
                <textarea
                  id={`${uid}-journal`}
                  required={letterRequired}
                  maxLength={20000}
                  rows={5}
                  value={d.journal}
                  onChange={(e) => change({ journal: e.target.value })}
                  placeholder={
                    letterRequired
                      ? "Tell the other vampires what happened…"
                      : "The longer account, if you wish to keep it…"
                  }
                />
                <p className="field-hint">
                  {letterRequired
                    ? "Each response includes a letter shared with the room."
                    : "Your journal is private. Your character record takes precedence over it."}
                </p>
              </Panel>
            )}
            {step === 2 && !omitExperience && (
              <Panel
                title="Make room for the Experience"
                eyebrow="Remember, or let go"
              >
                <div className="choice-row">
                  <label>
                    <input
                      type="radio"
                      name={`${uid}-placement`}
                      checked={d.placement === "append"}
                      onChange={() => change({ placement: "append" })}
                    />{" "}
                    Add to a related Memory
                  </label>
                  <label>
                    <input
                      type="radio"
                      name={`${uid}-placement`}
                      checked={d.placement === "new"}
                      onChange={() => change({ placement: "new" })}
                    />{" "}
                    Begin a new Memory
                  </label>
                </div>
                {d.placement === "append" ? (
                  <>
                    <label htmlFor={`${uid}-memory`}>Related Memory</label>
                    <select
                      id={`${uid}-memory`}
                      required
                      value={d.memoryId}
                      onChange={(e) => change({ memoryId: e.target.value })}
                    >
                      <option value="">Choose a Memory</option>
                      {appendable.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.theme} (
                          {
                            s.experiences.filter(
                              (e) =>
                                e.memoryId === m.id && e.state === "active",
                            ).length
                          }
                          /{m.experienceCapacity})
                        </option>
                      ))}
                    </select>
                    {!appendable.length && (
                      <Empty>
                        All remembered Memories are full or closed. Begin a new
                        Memory and choose what to forget or store.
                      </Empty>
                    )}
                  </>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <label htmlFor={`${uid}-theme`}>New Memory theme</label>
                      <input
                        id={`${uid}-theme`}
                        required
                        maxLength={200}
                        value={d.theme}
                        onChange={(e) => change({ theme: e.target.value })}
                      />
                    </div>
                    <div>
                      <label htmlFor={`${uid}-slot`}>Memory slot</label>
                      <select
                        id={`${uid}-slot`}
                        required
                        value={d.slotId}
                        onChange={(e) => change({ slotId: e.target.value })}
                      >
                        <option value="">Choose a slot</option>
                        {slots.map((slot) => (
                          <option value={slot.id} key={slot.id}>
                            Slot {slot.ordinal} —{" "}
                            {s.memories.find((m) => m.slotId === slot.id)
                              ?.theme || "Empty"}
                            {slot.restriction ? ` · ${slot.restriction}` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                    {occupied && (
                      <div className="displacement">
                        <p>
                          <strong>
                            “{occupied.theme}” occupies this slot.
                          </strong>{" "}
                          Choose what happens to that whole Memory.
                        </p>
                        <div className="choice-row">
                          <label>
                            <input
                              type="radio"
                              name={`${uid}-displace`}
                              checked={d.displacement === "forget"}
                              onChange={() =>
                                change({ displacement: "forget" })
                              }
                            />{" "}
                            Forget it
                          </label>
                          <label>
                            <input
                              type="radio"
                              name={`${uid}-displace`}
                              checked={d.displacement === "diary"}
                              onChange={() => change({ displacement: "diary" })}
                            />{" "}
                            Move it into a Diary
                          </label>
                        </div>
                        {d.displacement === "forget" ? (
                          <p className="small">
                            Its text stays in the archive, but your vampire will
                            no longer remember it.
                          </p>
                        ) : diaries.length ? (
                          <>
                            <label htmlFor={`${uid}-diary`}>
                              Available Diary
                            </label>
                            <select
                              id={`${uid}-diary`}
                              required
                              value={d.diaryId}
                              onChange={(e) =>
                                change({ diaryId: e.target.value })
                              }
                            >
                              <option value="">Choose a Diary</option>
                              {eligibleDiaries.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.description}
                                </option>
                              ))}
                            </select>
                            {!eligibleDiaries.length && (
                              <p role="status" className="note">
                                Your Diary is full. Choose forgetting, or manage
                                its contents before continuing.
                              </p>
                            )}
                          </>
                        ) : (
                          <>
                            <label htmlFor={`${uid}-new-diary`}>
                              Describe your new Diary
                            </label>
                            <input
                              id={`${uid}-new-diary`}
                              required
                              maxLength={300}
                              value={d.diaryDescription}
                              onChange={(e) =>
                                change({ diaryDescription: e.target.value })
                              }
                              placeholder="A ledger bound in faded red leather"
                            />
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </Panel>
            )}
            {step === 2 && (
              <div className="resolution-footer">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    required
                    checked={d.effectsConfirmed}
                    onChange={(e) =>
                      change({ effectsConfirmed: e.target.checked })
                    }
                  />
                  <span>
                    {practice
                      ? "I have finished this practice response."
                      : "I have accounted for every trait change required by this prompt."}
                  </span>
                </label>
                <div className="resolution-actions">
                  <Button variant="secondary" onClick={() => setStep(1)}>
                    Back
                  </Button>
                  <Button
                    type="submit"
                    disabled={
                      disabled ||
                      (!omitExperience && !d.experience.trim()) ||
                      !d.effectsConfirmed
                    }
                  >
                    {busy
                      ? "Recording…"
                      : practice
                        ? "Record practice response"
                        : "Resolve prompt"}
                  </Button>
                </div>
              </div>
            )}
            <div className="step-actions">
              {step === 1 && (
                <Button variant="secondary" onClick={() => setStep(step - 1)}>
                  Back
                </Button>
              )}
              {step < 2 && (
                <Button type="submit">
                  {step === 0 ? "Continue to writing" : "Continue to Memory"}
                </Button>
              )}
            </div>
          </fieldset>
        </form>
      )}
    </div>
  );
}
