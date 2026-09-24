"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { accountKey, configured, supabase } from "./supabase";
import { Button } from "../components/ui/primitives";

export function TopNav() {
  const path = usePathname();
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!configured()) return;
    setSignedIn(localStorage.getItem(accountKey) === "1");
    const expire = () => setExpired(true);
    const signedOut = (event: StorageEvent) => {
      if (event.key === accountKey && event.oldValue === "1" && !event.newValue)
        window.location.assign("/login");
    };
    window.addEventListener("storage", signedOut);
    window.addEventListener("tyov-session-expired", expire);
    const { data } = supabase().auth.onAuthStateChange((_event, session) => {
      if (session) {
        localStorage.setItem(accountKey, "1");
        setSignedIn(true);
        setExpired(false);
      } else if (localStorage.getItem(accountKey) === "1") setExpired(true);
    });
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener("tyov-session-expired", expire);
      window.removeEventListener("storage", signedOut);
    };
  }, []);
  async function signOut() {
    setBusy(true);
    setError("");
    try {
      const { error } = await supabase().auth.signOut({ scope: "local" });
      if (error) throw error;
      localStorage.removeItem(accountKey);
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
          {(!signedIn || expired) && (
            <Link
              aria-current={path === "/login" ? "page" : undefined}
              href={expired ? "/login?reauth=1" : "/login"}
              target={expired ? "_blank" : undefined}
              rel={expired ? "noopener" : undefined}
            >
              {expired ? "Sign in again" : "Account"}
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
