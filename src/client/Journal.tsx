"use client";
import { useState } from "react";
import type { GameSnapshot } from "../domain/types";
import { Button, Panel, Empty, Badge } from "../components/ui/primitives";
import { IconButton } from "../components/ui/Dialog";
import { RecordActions } from "./RecordEditor";

export function Journal({
  snapshot: s,
  vampireId,
}: {
  snapshot: GameSnapshot;
  vampireId?: string | undefined;
}) {
  const [query, setQuery] = useState(""),
    [author, setAuthor] = useState(""),
    [kind, setKind] = useState(""),
    [selected, setSelected] = useState("");
  const name = (id: string) =>
    s.vampires.find((v) => v.id === id)?.name ?? "Unknown author";
  const context = (id: string | null) => {
    const r = s.resolutions.find((r) => r.id === id);
    return r
      ? `Prompt ${r.prompt.number}, entry ${r.prompt.tier}`
      : "Freeform account";
  };
  const entry = s.journal.find((j) => j.id === selected);
  if (entry)
    return (
      <Panel
        className="journal-detail"
        title={name(entry.vampireId)}
        aside={
          <div className="journal-detail-actions">
            <Button variant="primary" onClick={() => setSelected("")}>
              ← Back to journal
            </Button>
            <RecordActions
              collection="journal"
              vampireId={entry.vampireId}
              id={entry.id}
            />
          </div>
        }
      >
        <div className="journal-detail-meta">
          <p className="journal-context">
            {entry.chronology || "Story date not recorded"} ·{" "}
            {entry.region || "Place not recorded"}
          </p>
          <p className="journal-context">{context(entry.resolutionId)}</p>
        </div>
        <article
          className={`journal-reading journal-reading-${entry.format.toLowerCase()}`}
        >
          <p className="journal-body">{entry.body}</p>
        </article>
      </Panel>
    );
  const entries = s.journal
    .filter(
      (j) =>
        (!author || author === j.vampireId) &&
        (!kind || (kind === "prompt" ? j.resolutionId : !j.resolutionId)) &&
        `${j.body} ${name(j.vampireId)} ${j.chronology ?? ""} ${j.region ?? ""} ${context(j.resolutionId)}`
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase()),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <Panel
      title="Letters and Accounts"
      aside={
        vampireId && s.game.status !== "creation" ? (
          <RecordActions collection="journal" vampireId={vampireId} />
        ) : undefined
      }
    >
      <div className="pool-filters journal-filters">
        <label>
          Search accounts
          <input
            type="search"
            placeholder="Text, vampire, date, or place"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label>
          Written by
          <select value={author} onChange={(e) => setAuthor(e.target.value)}>
            <option value="">All vampires</option>
            {s.vampires.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Account type
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">All accounts</option>
            <option value="prompt">Prompt responses</option>
            <option value="freeform">Freeform accounts</option>
          </select>
        </label>
      </div>
      <p className="field-hint">
        {entries.length} {entries.length === 1 ? "account" : "accounts"}
      </p>
      <div className="shared-grid">
        {entries.map((j) => (
          <article className="shared-card" key={j.id}>
            <div className="card-title">
              <h3>{name(j.vampireId)}</h3>
              <Badge>{j.format}</Badge>
            </div>
            <p className="journal-context">
              {j.chronology || "Story date not recorded"} ·{" "}
              {j.region || "Place not recorded"}
            </p>
            <p className="journal-context">{context(j.resolutionId)}</p>
            <p className="journal-preview">{j.body}</p>
            <div className="card-actions">
              <IconButton
                icon="view"
                label={`Read account by ${name(j.vampireId)}`}
                onClick={() => setSelected(j.id)}
              />
              <RecordActions
                collection="journal"
                vampireId={j.vampireId}
                id={j.id}
              />
            </div>
          </article>
        ))}
      </div>
      {!entries.length && (
        <Empty>
          {s.journal.length
            ? "No matching accounts. Try another search or filter."
            : "No entries have been written yet."}
        </Empty>
      )}
    </Panel>
  );
}
