"use client";
import { useState } from "react";
import { Creation, type CreationInput } from "../application/contracts";
import { Button, Panel, ErrorNotice } from "../components/ui/primitives";
import { creationCharacters } from "../application/characters";
import type { GameSnapshot } from "../domain/types";
const blank = (): CreationInput => ({
  name: "",
  origin: "",
  chronology: "",
  skills: ["", "", ""],
  resources: Array.from({ length: 3 }, () => ({
    description: "",
    stationary: false,
  })),
  mortals: Array.from({ length: 3 }, () => ({ name: "", description: "" })),
  immortal: { name: "", description: "" },
  mark: "",
  concealment: "",
  memories: Array.from({ length: 5 }, () => ({ theme: "", experience: "" })),
});
export const example = (): CreationInput => ({
  name: "Mara Voss",
  origin: "An archivist of Venice, born in 1390.",
  chronology: "Venice, 1428",
  skills: [
    "Read the language of the courts",
    "Move unseen through the canals",
    "A voice people trust",
  ],
  resources: [
    { description: "A small house above the water", stationary: true },
    { description: "My father’s silver compass", stationary: false },
    { description: "A nobleman’s sealed letters", stationary: false },
  ],
  mortals: [
    { name: "Elena Bellini", description: "A physician and my oldest friend." },
    {
      name: "Luca Voss",
      description: "My brother, a sailor who distrusts the nobility.",
    },
    {
      name: "Sofia Rinaldi",
      description: "A rival archivist who knows my secrets.",
    },
  ],
  immortal: {
    name: "The Pale Abbot",
    description: "A deathless scholar who made me what I am.",
  },
  mark: "My reflection arrives a moment too late.",
  concealment: "I keep mirrors covered.",
  memories: [
    {
      theme: "Before the night",
      experience:
        "I am Mara, an archivist born in Venice; I believed every life could be preserved in writing.",
    },
    {
      theme: "My brother",
      experience:
        "I gave Luca our father’s compass; I feared that he would never find his way home.",
    },
    {
      theme: "Unpaid debts",
      experience:
        "Elena hid me in my house when the city guards came; I promised to repay her kindness.",
    },
    {
      theme: "A borrowed name",
      experience:
        "Sofia found the nobleman’s letters in my desk; I spoke a lie she chose to believe.",
    },
    {
      theme: "The transformation",
      experience:
        "The Pale Abbot offered me an endless life among his books; when I accepted, my reflection began to lag behind me.",
    },
  ],
});
export function CreationForm({
  onSubmit,
  snapshot,
}: {
  onSubmit: (input: CreationInput) => Promise<void>;
  snapshot?: GameSnapshot;
}) {
  const [step, setStep] = useState(0);
  const steps = [
    "Origin",
    "Skills",
    "Resources",
    "Mortals",
    "Transformation",
    "Memories",
  ];
  const [data, setData] = useState(blank),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  function change(patch: Partial<CreationInput>) {
    setData((x) => ({ ...x, ...patch }));
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        setError("");
        if (step < 5) {
          setStep(step + 1);
          return;
        }
        const result = Creation.safeParse(data);
        if (!result.success) {
          setError(
            "Complete every required field: three Skills, three Resources, three mortals, an immortal, a Mark and five Experiences.",
          );
          return;
        }
        setBusy(true);
        onSubmit(result.data)
          .catch((e) => setError(e.message))
          .finally(() => setBusy(false));
      }}
    >
      <h1>Before the long night.</h1>
      <p className="lede">
        Create a mortal life, then the event that ends it. Each starting Memory
        contains one Experience.
      </p>
      {error && <ErrorNotice message={error} />}
      <fieldset disabled={busy} className="space-y-6 mt-6">
        <legend className="sr-only">Create your vampire</legend>
        <Button
          variant="secondary"
          onClick={() => {
            setData(example());
            setStep(5);
          }}
        >
          Load an example character
        </Button>
        <div className="section-nav" role="group" aria-label="Creation steps">
          {steps.map((label, i) => (
            <button
              type="button"
              key={label}
              aria-pressed={step === i}
              onClick={() => setStep(i)}
            >
              {i + 1}. {label}
            </button>
          ))}
        </div>
        <p className="field-hint">
          Step {step + 1} of 6 · Your entries remain while you move between
          steps. Save your vampire with Begin this life on the final step.
        </p>
        {step === 0 && (
          <Panel title="Who were you?">
            <div className="creation-grid">
              <label>
                Name
                <input
                  required
                  maxLength={200}
                  value={data.name}
                  onChange={(e) => change({ name: e.target.value })}
                />
              </label>
              <label>
                Chronicle starting date and place
                <input
                  maxLength={200}
                  value={data.chronology}
                  onChange={(e) => change({ chronology: e.target.value })}
                />
              </label>
            </div>
            <label>
              Mortal background
              <textarea
                required
                value={data.origin}
                onChange={(e) => change({ origin: e.target.value })}
              />
            </label>
          </Panel>
        )}
        {step === 1 && (
          <Panel title="Three Skills">
            <div className="space-y-4">
              {data.skills.map((skill, i) => (
                <label className="block" key={i}>
                  Skill {i + 1}
                  <input
                    required
                    value={skill}
                    onChange={(e) =>
                      change({
                        skills: data.skills.map((x, j) =>
                          j === i ? e.target.value : x,
                        ),
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </Panel>
        )}
        {step === 2 && (
          <Panel title="Three Resources">
            <div className="space-y-4">
              {data.resources.map((resource, i) => (
                <div key={i}>
                  <label>
                    Resource {i + 1}
                    <input
                      required
                      value={resource.description}
                      onChange={(e) =>
                        change({
                          resources: data.resources.map((x, j) =>
                            j === i ? { ...x, description: e.target.value } : x,
                          ),
                        })
                      }
                    />
                  </label>
                  <label className="checkbox-label mt-2">
                    <input
                      type="checkbox"
                      checked={resource.stationary}
                      onChange={(e) =>
                        change({
                          resources: data.resources.map((x, j) =>
                            j === i
                              ? { ...x, stationary: e.target.checked }
                              : x,
                          ),
                        })
                      }
                    />{" "}
                    Stationary
                  </label>
                </div>
              ))}
            </div>
          </Panel>
        )}
        {step === 3 && (
          <Panel title="People in your mortal life">
            <div className="space-y-4">
              {data.mortals.map((person, i) => (
                <div className="creation-grid" key={i}>
                  {snapshot && snapshot.game.mode !== "solo" && (
                    <label className="shared-mortal-choice">
                      <select
                        aria-label={`Mortal ${i + 1}: use a shared character`}
                        value={person.characterId ?? ""}
                        onChange={(e) => {
                          const shared = creationCharacters(
                            snapshot,
                            "mortal",
                          ).find((c) => c.id === e.target.value);
                          change({
                            mortals: data.mortals.map((x, j) =>
                              j === i
                                ? shared
                                  ? {
                                      characterId: shared.id,
                                      name: shared.name,
                                      description: "",
                                    }
                                  : { name: "", description: "" }
                                : x,
                            ),
                          });
                        }}
                      >
                        <option value="">Create a new mortal</option>
                        {creationCharacters(snapshot, "mortal")
                          .filter(
                            (c) =>
                              c.id !== data.immortal.characterId &&
                              !data.mortals.some(
                                (m, j) => j !== i && m.characterId === c.id,
                              ),
                          )
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} - introduced by{" "}
                              {snapshot.vampires.find(
                                (v) => v.id === c.createdByVampireId,
                              )?.name ?? "Unknown vampire"}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Mortal {i + 1}: Name
                    <input
                      aria-label={`Mortal ${i + 1}: name`}
                      required
                      value={person.name}
                      readOnly={Boolean(person.characterId)}
                      onChange={(e) =>
                        change({
                          mortals: data.mortals.map((x, j) =>
                            j === i ? { ...x, name: e.target.value } : x,
                          ),
                        })
                      }
                    />
                  </label>
                  <label>
                    Relationship and Description
                    <input
                      required
                      value={person.description}
                      onChange={(e) =>
                        change({
                          mortals: data.mortals.map((x, j) =>
                            j === i ? { ...x, description: e.target.value } : x,
                          ),
                        })
                      }
                    />
                  </label>
                </div>
              ))}
            </div>
          </Panel>
        )}
        {step === 4 && (
          <Panel title="The one who changed you">
            {snapshot && snapshot.game.mode !== "solo" && (
              <label>
                Use a shared immortal or vampire
                <select
                  value={data.immortal.characterId ?? ""}
                  onChange={(e) => {
                    const shared = creationCharacters(
                      snapshot,
                      "immortal",
                    ).find((c) => c.id === e.target.value);
                    change({
                      immortal: shared
                        ? {
                            characterId: shared.id,
                            name: shared.name,
                            description: "",
                          }
                        : { name: "", description: "" },
                    });
                  }}
                >
                  <option value="">Create a new immortal</option>
                  {creationCharacters(snapshot, "immortal")
                    .filter(
                      (c) => !data.mortals.some((m) => m.characterId === c.id),
                    )
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} - introduced by{" "}
                        {snapshot.vampires.find(
                          (v) => v.id === c.createdByVampireId,
                        )?.name ?? "Unknown vampire"}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <div className="creation-grid">
              <label>
                Immortal’s name
                <input
                  required
                  value={data.immortal.name}
                  readOnly={Boolean(data.immortal.characterId)}
                  onChange={(e) =>
                    change({
                      immortal: { ...data.immortal, name: e.target.value },
                    })
                  }
                />
              </label>
              <label>
                Description
                <input
                  required
                  value={data.immortal.description}
                  onChange={(e) =>
                    change({
                      immortal: {
                        ...data.immortal,
                        description: e.target.value,
                      },
                    })
                  }
                />
              </label>
              <label>
                Your Mark
                <input
                  required
                  value={data.mark}
                  onChange={(e) => change({ mark: e.target.value })}
                />
              </label>
              <label>
                How you conceal it
                <input
                  value={data.concealment}
                  onChange={(e) => change({ concealment: e.target.value })}
                />
              </label>
            </div>
          </Panel>
        )}
        {step === 5 && (
          <Panel title="Five starting Memories">
            <p className="field-hint">
              First: your mortal history. Middle three: connect two traits in
              each Experience. Last: your transformation and Mark.
            </p>
            <div className="space-y-6">
              {data.memories.map((memory, i) => (
                <div key={i}>
                  <label>
                    Memory {i + 1}: theme
                    <input
                      required
                      value={memory.theme}
                      onChange={(e) =>
                        change({
                          memories: data.memories.map((x, j) =>
                            j === i ? { ...x, theme: e.target.value } : x,
                          ),
                        })
                      }
                    />
                  </label>
                  <label>
                    Experience {i + 1}
                    <textarea
                      required
                      value={memory.experience}
                      onChange={(e) =>
                        change({
                          memories: data.memories.map((x, j) =>
                            j === i ? { ...x, experience: e.target.value } : x,
                          ),
                        })
                      }
                    />
                  </label>
                </div>
              ))}
            </div>
          </Panel>
        )}
        <div className="step-actions">
          {step > 0 && (
            <Button variant="secondary" onClick={() => setStep(step - 1)}>
              Back
            </Button>
          )}
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : step < 5 ? "Continue" : "Begin this life"}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
