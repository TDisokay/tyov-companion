"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { accountKey, supabase } from "./supabase";
import { Button } from "../components/ui/primitives";
import { Avatar } from "../components/ui/Avatar";
import { useAccount } from "./AccountProvider";

export function TopNav() {
  const path = usePathname();
  const { signedIn, profile } = useAccount();
  const dropdown = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!dropdown.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
          {!signedIn && (
            <Link
              aria-current={path === "/login" ? "page" : undefined}
              href="/login"
            >
              Account
            </Link>
          )}
          {signedIn && (
            <div
              className="account-menu"
              ref={dropdown}
              onBlur={(event) => {
                if (
                  !event.currentTarget.contains(
                    event.relatedTarget as Node | null,
                  )
                )
                  setOpen(false);
              }}
            >
              <button
                type="button"
                ref={trigger}
                className="account-menu-trigger"
                aria-label="Account options"
                aria-expanded={open}
                aria-controls="account-options"
                onClick={() => setOpen(!open)}
              >
                <Avatar name={profile?.username} src={profile?.avatarUrl} />
              </button>
              {open && (
                <div id="account-options" className="account-menu-panel">
                  <strong>{profile?.username ?? "Your account"}</strong>
                  <Link
                    href="/account"
                    aria-current={path === "/account" ? "page" : undefined}
                    onClick={() => setOpen(false)}
                  >
                    Account
                  </Link>
                  <Button
                    variant="primary"
                    disabled={busy}
                    onClick={() => void signOut()}
                  >
                    {busy ? "Signing out…" : "Sign out"}
                  </Button>
                </div>
              )}
            </div>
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
