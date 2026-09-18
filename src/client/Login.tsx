"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { configured, supabase } from "./supabase";
import { Button, ErrorNotice, Panel } from "../components/ui/primitives";
export function Login() {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [signup, setSignup] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    if (configured())
      void supabase()
        .auth.getSession()
        .then(({ data }) => setSignedIn(Boolean(data.session)));
  }, []);
  return (
    <div className="home">
      <nav className="home-nav">
        <Link href="/">Chronicles</Link>
        <Link href="/rooms">Multiplayer rooms</Link>
      </nav>
      <h1>A place at the table.</h1>
      {!configured() ? (
        <p className="note">
          Configure Supabase before using accounts. Solo play needs no account.
        </p>
      ) : (
        <Panel
          title={
            signedIn ? "Your account" : signup ? "Create an account" : "Sign in"
          }
        >
          {error && <ErrorNotice message={error} />}
          <p role="status">{message}</p>
          {signedIn ? (
            <Button
              onClick={() => {
                void supabase()
                  .auth.signOut()
                  .then(() => setSignedIn(false));
              }}
            >
              Sign out
            </Button>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError("");
                try {
                  const result = signup
                    ? await supabase().auth.signUp({ email, password })
                    : await supabase().auth.signInWithPassword({
                        email,
                        password,
                      });
                  if (result.error) throw result.error;
                  if (result.data.session) {
                    setSignedIn(true);
                    setPassword("");
                  } else
                    setMessage(
                      "Check your email to confirm your account, then return to sign in.",
                    );
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Sign-in failed.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              <fieldset disabled={busy} className="space-y-4">
                <legend className="sr-only">Account credentials</legend>
                <label className="block">
                  Email
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                <label className="block">
                  Password
                  <input
                    type="password"
                    required
                    minLength={signup ? 12 : 1}
                    autoComplete={signup ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                <Button type="submit">
                  {busy
                    ? "Please wait…"
                    : signup
                      ? "Create account"
                      : "Sign in"}
                </Button>
                <Button variant="quiet" onClick={() => setSignup(!signup)}>
                  {signup
                    ? "Use an existing account"
                    : "Create an account instead"}
                </Button>
              </fieldset>
            </form>
          )}
        </Panel>
      )}
    </div>
  );
}
