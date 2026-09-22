import Link from "next/link";
import { MultiplayerLink } from "../client/MultiplayerLink";
export default function HomePage() {
  return (
    <main className="home landing-page">
      <header className="landing-intro">
        <p className="eyebrow">
          Thousand Year Old Vampire · an unofficial companion
        </p>
        <h1>A record of what remains.</h1>
      </header>
      <div className="mode-grid">
        <section className="panel mode-card">
          <p className="eyebrow">A life of your own</p>
          <h2>Solo</h2>
          <p>
            Keep one vampire’s memories, possessions, and changing identity
            through the long night.
          </p>
          <Link className="button button-primary" href="/solo">
            Open Solo
          </Link>
          <p className="field-hint">
            No account needed. Records stay in this browser.
          </p>
        </section>
        <section className="panel mode-card">
          <p className="eyebrow">Company through the centuries</p>
          <h2>Multiplayer</h2>
          <p>
            Share a world with other vampires. Exchange letters at your own
            pace, or take turns together.
          </p>
          <MultiplayerLink />
          <p className="field-hint">Create an account or Sign in to begin.</p>
        </section>
      </div>
      <p className="note">
        Use your copy of Thousand Year Old Vampire for the prompts. This
        companion keeps your record, it does not include the book’s prompt text.
      </p>
    </main>
  );
}
