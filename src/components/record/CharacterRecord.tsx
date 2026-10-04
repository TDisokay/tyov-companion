"use client";
import { useState } from "react";
import type { GameSnapshot, Memory, UUID } from "../../domain/types";
import { memoryViews } from "../../domain/engine/memories";
import { RecordActions } from "../../client/RecordEditor";
import { Badge, Empty, Panel } from "../ui/primitives";

type Shelf = "remembered" | "diary" | "permanent" | "forgotten";
const shelves: { id: Shelf; label: string }[] = [
  { id: "remembered", label: "Remembered" },
  { id: "diary", label: "In the Diary" },
  { id: "permanent", label: "Permanent" },
  { id: "forgotten", label: "Forgotten" },
];
export interface CharacterRecordProps {
  snapshot: GameSnapshot;
  vampireId: UUID;
}
export function CharacterRecord({
  snapshot: s,
  vampireId,
}: CharacterRecordProps) {
  const [section, setSection] = useState("memories");
  const [shelf, setShelf] = useState<Shelf>("remembered");
  const vampire = s.vampires.find((v) => v.id === vampireId);
  if (!vampire) return <Empty>No character record is available.</Empty>;
  const views = memoryViews(s, vampireId);
  const skills = s.skills.filter((x) => x.vampireId === vampireId),
    marks = s.marks.filter((x) => x.vampireId === vampireId);
  const resources = s.resources.filter((x) => x.holderId === vampireId);
  const slots = s.slots.filter((x) => x.vampireId === vampireId && x.active);
  function memoryCard(m: Memory) {
    const experiences = s.experiences
      .filter((e) => e.memoryId === m.id)
      .sort((a, b) => a.ordinal - b.ordinal);
    return (
      <article
        className={`memory-card ${m.location === "forgotten" ? "archived" : ""}`}
        key={m.id}
      >
        <div className="flex items-start justify-between gap-4">
          <h3>{m.theme}</h3>
          <span className="capacity">
            {experiences.filter((e) => e.state === "active").length}/
            {m.experienceCapacity}
          </span>
        </div>
        {m.location === "forgotten" && <Badge>Forgotten</Badge>}
        {m.location === "permanent" && (
          <Badge tone="green">Cannot be lost</Badge>
        )}
        {m.everDiary && (
          <p className="small muted">Closed to new Experiences</p>
        )}
        <ol className="experience-list">
          {experiences.map((e) => (
            <li key={e.id} className={e.state === "lost" ? "lost" : ""}>
              {e.text}
              {e.state === "lost" && (
                <span className="state-label"> · Lost</span>
              )}
            </li>
          ))}
        </ol>
        {m.ruleReference && (
          <p className="small muted">Rule: {m.ruleReference}</p>
        )}
        <div className="card-actions">
          <RecordActions
            collection="memories"
            vampireId={vampireId}
            id={m.id}
          />
        </div>
      </article>
    );
  }
  return (
    <div className="space-y-7">
      <div className="character-intro">
        <div>
          <p className="eyebrow">The character record</p>
          <h1>{vampire.name}</h1>
          <p className="lede">{vampire.origin}</p>
          {vampire.chronology && (
            <p className="field-hint">Chronicle began: {vampire.chronology}</p>
          )}
        </div>
        <div className="character-record-actions">
          <RecordActions
            collection="vampires"
            vampireId={vampireId}
            id={vampireId}
          />
          <div className="seal" aria-hidden="true">
            {vampire.name.charAt(0)}
            <br />
            <span>{vampire.name.split(" ").at(-1)?.charAt(0)}</span>
          </div>
        </div>
      </div>
      <dl className="stat-strip">
        <div>
          <dt>Memories held</dt>
          <dd>
            {views.remembered.length}
            <span> / {slots.length}</span>
          </dd>
        </div>
        <div>
          <dt>Skills checked</dt>
          <dd>
            {skills.filter((x) => x.checked && x.state === "active").length}
            <span> / {skills.filter((x) => x.state === "active").length}</span>
          </dd>
        </div>
        <div>
          <dt>Resources</dt>
          <dd>{resources.filter((x) => x.state === "active").length}</dd>
        </div>
        <div>
          <dt>Prompt position</dt>
          <dd>{String(vampire.currentPrompt).padStart(2, "0")}</dd>
        </div>
      </dl>
      {vampire.status === "ended" && (
        <p role="status" className="note">
          This chronicle has ended. {vampire.endingReason}
        </p>
      )}
      <div className="section-nav" role="group" aria-label="Record sections">
        <button
          type="button"
          aria-pressed={section === "memories"}
          onClick={() => setSection("memories")}
        >
          Memories
        </button>
        <button
          type="button"
          aria-pressed={section === "traits"}
          onClick={() => setSection("traits")}
        >
          Skills & Marks
          {s.game.mode === "solo" ? " · Possessions & People" : ""}
        </button>
      </div>
      {section === "memories" && (
        <Panel
          title="What remains of you"
          eyebrow="Memories"
          aside={<RecordActions collection="memories" vampireId={vampireId} />}
        >
          <div
            className="shelf-nav"
            role="group"
            aria-label="Memory collection"
          >
            {shelves.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={shelf === item.id}
                onClick={() => setShelf(item.id)}
              >
                {item.label} <span>{views[item.id].length}</span>
              </button>
            ))}
          </div>
          {shelf === "forgotten" && (
            <p className="note">
              These Memories belong to your archive. Your vampire no longer
              remembers them.
            </p>
          )}
          {shelf === "permanent" && (
            <p className="note">
              These Memories linger inside you. You shall never forget them till
              the end of time.
            </p>
          )}
          {shelf === "diary" && (
            <p className="note">
              These Memories live in an object you hold, outside your mind.
            </p>
          )}
          <div className="memory-grid">
            {views[shelf].map(memoryCard)}
            {shelf === "remembered" &&
              slots
                .filter((slot) => !s.memories.some((m) => m.slotId === slot.id))
                .map((slot) => (
                  <article className="memory-card vacant" key={slot.id}>
                    <p className="eyebrow">Slot {slot.ordinal}</p>
                    <h3>An unwritten Memory</h3>
                    <p>Space for {slot.experienceCapacity} Experiences.</p>
                    {slot.restriction && (
                      <p className="small">{slot.restriction}</p>
                    )}
                  </article>
                ))}
          </div>
          {views[shelf].length === 0 && shelf !== "remembered" && (
            <Empty>
              No {shelves.find((x) => x.id === shelf)?.label.toLowerCase()}{" "}
              Memories.
            </Empty>
          )}
          {slots.some((x) => x.restriction) && (
            <p className="small muted mt-4">
              Thematic slots:{" "}
              {slots
                .filter((x) => x.restriction)
                .map((x) => `Slot ${x.ordinal}: ${x.restriction}`)
                .join("; ")}
            </p>
          )}
        </Panel>
      )}
      {section === "traits" && (
        <>
          <div className="traits-grid">
            <Panel
              title="What you have become"
              eyebrow="Skills"
              aside={
                <RecordActions collection="skills" vampireId={vampireId} />
              }
            >
              <ul className="trait-list">
                {skills.map((skill) => (
                  <li
                    key={skill.id}
                    className={skill.state === "lost" ? "lost" : ""}
                  >
                    <span className="skill-mark" aria-hidden="true">
                      {skill.checked ? "☒" : "☐"}
                    </span>
                    <span>
                      {skill.description}
                      <small>
                        {skill.state === "lost"
                          ? "Lost"
                          : skill.checked
                            ? "Checked — part of who you are"
                            : "Unchecked — available to use"}
                      </small>
                    </span>
                    <RecordActions
                      collection="skills"
                      vampireId={vampireId}
                      id={skill.id}
                    />
                  </li>
                ))}
              </ul>
              {!skills.length && <Empty>No Skills recorded.</Empty>}
            </Panel>
            <Panel
              title="The signs you cannot erase"
              eyebrow="Marks"
              aside={<RecordActions collection="marks" vampireId={vampireId} />}
            >
              <ul className="trait-list">
                {marks.map((mark) => (
                  <li
                    key={mark.id}
                    className={mark.state === "lost" ? "lost" : ""}
                  >
                    <span>
                      {mark.description}
                      <small>
                        {mark.state === "lost"
                          ? "Lost"
                          : mark.concealment || "No concealment recorded."}
                      </small>
                    </span>
                    <RecordActions
                      collection="marks"
                      vampireId={vampireId}
                      id={mark.id}
                    />
                  </li>
                ))}
              </ul>
              {!marks.length && <Empty>No Marks recorded.</Empty>}
            </Panel>
            {s.game.mode === "solo" && (
              <Panel
                title="What you still possess"
                eyebrow="Resources"
                aside={
                  <RecordActions collection="resources" vampireId={vampireId} />
                }
              >
                <ul className="trait-list">
                  {resources.map((resource) => (
                    <li
                      key={resource.id}
                      className={resource.state === "lost" ? "lost" : ""}
                    >
                      <span>
                        {resource.description}
                        <small>
                          {resource.state === "lost"
                            ? "Lost"
                            : resource.kind === "diary"
                              ? `Diary · ${s.memories.filter((m) => m.containerId === resource.id).length}/4 Memories`
                              : resource.stationary
                                ? "Stationary"
                                : "Portable"}
                        </small>
                      </span>
                      <RecordActions
                        collection="resources"
                        vampireId={vampireId}
                        id={resource.id}
                      />
                    </li>
                  ))}
                </ul>
                {!resources.length && <Empty>No Resources recorded.</Empty>}
              </Panel>
            )}
          </div>
          {s.game.mode === "solo" && (
            <Panel
              title="The lives tangled with yours"
              eyebrow="Characters"
              aside={
                <RecordActions collection="characters" vampireId={vampireId} />
              }
            >
              <div className="character-grid">
                {s.characters.map((person) => (
                  <article key={person.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className={person.status === "dead" ? "lost" : ""}>
                        {person.name}
                      </h3>
                      <Badge>
                        {person.status === "alive"
                          ? person.mortality
                          : person.status}
                      </Badge>
                    </div>
                    <RecordActions
                      collection="characters"
                      vampireId={vampireId}
                      id={person.id}
                    />
                    <p>{person.description}</p>
                    {s.relationships
                      .filter(
                        (r) =>
                          r.characterId === person.id &&
                          r.vampireId === vampireId &&
                          r.description !== person.description,
                      )
                      .map((r) => (
                        <p className="small muted" key={r.vampireId}>
                          {r.description}
                        </p>
                      ))}
                  </article>
                ))}
              </div>
              {!s.characters.length && <Empty>No Characters recorded.</Empty>}
            </Panel>
          )}
          {s.game.mode !== "solo" && (
            <p className="note">
              Characters, their relationships, and Resources are in the Shared
              tab.
            </p>
          )}
        </>
      )}
    </div>
  );
}
