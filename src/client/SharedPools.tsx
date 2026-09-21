"use client";
import { useState } from "react";
import type { GameSnapshot } from "../domain/types";
import { Badge, Empty, Panel } from "../components/ui/primitives";

export function SharedPools({ snapshot: s }: { snapshot: GameSnapshot }) {
  const [kind, setKind] = useState("characters");
  const [vampireId, setVampireId] = useState("");
  const [query, setQuery] = useState("");
  const name = (id: string) =>
    s.vampires.find((v) => v.id === id)?.name ?? "Unknown vampire";
  const matches = (text: string) =>
    text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const characters = s.characters.filter((c) => {
    const links = s.relationships.filter((r) => r.characterId === c.id);
    return (
      (!vampireId ||
        c.createdByVampireId === vampireId ||
        links.some((r) => r.vampireId === vampireId)) &&
      matches(
        [
          c.name,
          c.description,
          name(c.createdByVampireId),
          ...links.map((r) => `${name(r.vampireId)} ${r.description}`),
        ].join(" "),
      )
    );
  });
  const resources = s.resources.filter(
    (r) =>
      (!vampireId || r.holderId === vampireId) &&
      matches(`${r.description} ${name(r.holderId)}`),
  );
  return (
    <Panel title="Shared Characters & Resources">
      <p className="field-hint">
        One room-wide record. Relationships are labeled by vampire; Resources
        show their holder. Matching names can belong to distinct Characters.
      </p>
      <div className="section-nav" role="group" aria-label="Shared collections">
        <button
          type="button"
          aria-pressed={kind === "characters"}
          onClick={() => setKind("characters")}
        >
          Characters · {s.characters.length}
        </button>
        <button
          type="button"
          aria-pressed={kind === "resources"}
          onClick={() => setKind("resources")}
        >
          Resources · {s.resources.length}
        </button>
      </div>
      <div className="pool-filters">
        <label>
          Search shared records
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name, description, or vampire"
          />
        </label>
        <label>
          {kind === "characters" ? "Related to / introduced by" : "Held by"}
          <select
            value={vampireId}
            onChange={(e) => setVampireId(e.target.value)}
          >
            <option value="">All vampires</option>
            {s.vampires.map((v) => (
              <option value={v.id} key={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="shared-grid">
        {kind === "characters"
          ? characters.map((c) => {
              const links = s.relationships.filter(
                (r) => r.characterId === c.id,
              );
              return (
                <article className="shared-card" key={c.id}>
                  <div className="card-title">
                    <h3>{c.name}</h3>
                    <Badge>
                      {c.mortality} · {c.status}
                    </Badge>
                  </div>
                  <p className="field-hint">
                    Introduced by {name(c.createdByVampireId)}
                  </p>
                  {!links.some((r) => r.description === c.description) && (
                    <p>{c.description}</p>
                  )}
                  <dl className="relationships">
                    {links.map((r) => (
                      <div key={r.vampireId}>
                        <dt>Relationship to {name(r.vampireId)}</dt>
                        <dd>{r.description}</dd>
                      </div>
                    ))}
                  </dl>
                  {!links.length && <p>No relationships recorded.</p>}
                </article>
              );
            })
          : resources.map((r) => (
              <article className="shared-card" key={r.id}>
                <div className="card-title">
                  <h3>{r.description}</h3>
                  <Badge>{r.state}</Badge>
                </div>
                <p className="holder">
                  Held by <strong>{name(r.holderId)}</strong>
                </p>
                <p className="field-hint">
                  {r.kind === "ordinary"
                    ? r.stationary
                      ? "Stationary"
                      : "Portable"
                    : `${r.kind === "diary" ? "Diary" : "Memory container"} · ${s.memories.filter((m) => m.containerId === r.id).length}/${r.memoryCapacity} Memories`}
                </p>
              </article>
            ))}
      </div>
      {!(kind === "characters" ? characters : resources).length && (
        <Empty>No matching records. Try another search or vampire.</Empty>
      )}
    </Panel>
  );
}
