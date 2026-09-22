"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { configured, supabase } from "./supabase";
import { Button } from "../components/ui/primitives";

export function TopNav() {
  const path = usePathname();
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!configured()) return;
    const { data } = supabase().auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session));
    });
    return () => data.subscription.unsubscribe();
  }, []);
  async function signOut() {
    setBusy(true);
    setError("");
    try {
      const { error } = await supabase().auth.signOut();
      if (error) throw error;
      // A full navigation clears private room state and any in-memory drafts.
      window.location.assign("/login");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign out failed. Try again.");
      setBusy(false);
    }
  }
  return (
    <header className="site-header">
      <nav className="site-nav" aria-label="Main navigation">
        <Link className="site-brand" href="/">
          <img src="/icon.svg" width={32} height={32} alt="" />
          TYOV Companion
        </Link>
        <div className="site-links">
          <Link aria-current={path === "/" ? "page" : undefined} href="/">
            Home
          </Link>
          <Link
            aria-current={path.startsWith("/solo") ? "page" : undefined}
            href="/solo"
          >
            Solo
          </Link>
          <Link
            aria-current={path.startsWith("/rooms") ? "page" : undefined}
            href="/rooms"
          >
            Multiplayer
          </Link>
          {!signedIn && (
            <Link
              aria-current={path === "/login" ? "page" : undefined}
              href="/login"
            >
              Account
            </Link>
          )}
          {signedIn && (
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void signOut()}
            >
              {busy ? "Signing out…" : "Sign out"}
            </Button>
          )}
        </div>
      </nav>
      {error && (
        <p role="alert" className="error-notice">
          {error}
        </p>
      )}
    </header>
  );
}
