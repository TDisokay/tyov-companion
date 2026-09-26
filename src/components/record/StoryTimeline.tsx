"use client";
import { useState } from "react";
import type { GameSnapshot } from "../../domain/types";
import { Button } from "../ui/primitives";

interface StoryTimelineProps {
  state: GameSnapshot;
  owner: boolean;
  disabled: boolean;
  saving: boolean;
  onSave: (chronology: string) => Promise<void>;
}

export function StoryTimeline({
  state,
  owner,
  disabled,
  saving,
  onSave,
}: StoryTimelineProps) {
  const [chronology, setChronology] = useState("");
  const [editingTime, setEditingTime] = useState(false);
  return (
    <section className="timeline-panel" aria-label="Story timeline">
      <div>
        <p className="eyebrow">In-world time</p>
        <strong>{state.game.chronology || "Date not set"}</strong>
      </div>
      {owner && state.game.status === "playing" && (
        <Button
          disabled={disabled}
          variant="primary"
          onClick={() => {
            setChronology(state.game.chronology);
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
            void onSave(chronology)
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
          <Button type="submit" disabled={saving || !chronology.trim()}>
            Save story time
          </Button>
        </form>
      )}
    </section>
  );
}
