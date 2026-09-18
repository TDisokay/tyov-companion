"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { GameSnapshot } from "../domain/types";
import { createSolo, importSolo, listSolo } from "../storage/local";
import { Button, ErrorNotice, Panel } from "../components/ui/primitives";
export function Home() {
  const [games, setGames] = useState<GameSnapshot[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    void listSolo()
      .then(setGames)
      .catch((e) => setError(e.message));
  }, []);
  return (
    <div className="home">
      <nav className="home-nav">
        <Link href="/">Solo chronicles</Link>
        <Link href="/rooms">Multiplayer</Link>
        <Link href="/login">Account</Link>
      </nav>
      <p className="eyebrow">
        Thousand Year Old Vampire · an unofficial companion
      </p>
      <h1>A record of what remains.</h1>
      <p className="lede">
        Live through the centuries. Write what happened. Choose what you can
        bear to forget.
      </p>
      {error && <ErrorNotice message={error} />}
      <div className="game-nav">
        <Button
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void createSolo()
              .then((id) => window.location.assign(`/solo/${id}`))
              .catch((e) => {
                setError(e.message);
                setBusy(false);
              });
          }}
        >
          Begin a solo chronicle
        </Button>
        <label className="button button-secondary">
          Import a solo save
          <input
            className="sr-only"
            type="file"
            accept="application/json,.json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                if (file.size > 10_000_000)
                  throw new Error("Archive exceeds 10 MB.");
                const id = await importSolo(JSON.parse(await file.text()));
                window.location.assign(`/solo/${id}`);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Import failed.");
              }
            }}
          />
        </label>
      </div>
      <p className="note">
        Solo games stay in this browser. Export a save regularly; clearing
        browser data removes local games. Imports create a separate copy.
      </p>
      <Panel title="Your chronicles">
        {!games.length && <p>No solo records yet.</p>}
        <ul className="trait-list">
          {games.map((g) => (
            <li key={g.game.id}>
              <Link className="muted-link" href={`/solo/${g.game.id}`}>
                {g.game.title}
              </Link>
              <span className="small muted">{g.game.status}</span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
