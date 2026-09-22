"use client";
import { useState } from "react";
import { configured, supabase } from "./supabase";
export function MultiplayerLink() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="button button-primary"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const session = configured()
            ? (await supabase().auth.getSession()).data.session
            : null;
          window.location.assign(session ? "/rooms" : "/login");
        } catch {
          window.location.assign("/login");
        }
      }}
    >
      {busy ? "Opening…" : "Open Multiplayer"}
    </button>
  );
}
