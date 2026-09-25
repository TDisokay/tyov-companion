"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import type { Profile } from "../domain/types";
import { ProfileInput } from "../application/profile";
import { Avatar } from "../components/ui/Avatar";
import { Button, ErrorNotice, Panel } from "../components/ui/primitives";
import { useAccount } from "./AccountProvider";
import { api, configured } from "./supabase";
import { prepareAvatar } from "./avatar";

export function Account() {
  const account = useAccount();
  return (
    <main className="home account-page">
      <p className="eyebrow">Your place at the table</p>
      <h1>Your account</h1>
      {!configured() ? (
        <p className="note">
          Accounts are not configured. Solo play needs no account.
        </p>
      ) : account.loading ? (
        <p role="status">Loading your profile…</p>
      ) : !account.user ? (
        <p className="note">
          <Link href="/login">Sign in</Link> to view and edit your profile.
        </p>
      ) : account.error ? (
        <>
          <ErrorNotice message={account.error} />
          <Button onClick={account.reload}>Try again</Button>
        </>
      ) : account.profile ? (
        <ProfileForm
          key={account.profile.id}
          profile={account.profile}
          email={account.user.email ?? ""}
          onSave={account.setProfile}
        />
      ) : null}
    </main>
  );
}
function ProfileForm({
  profile,
  email,
  onSave,
}: {
  profile: Profile;
  email: string;
  onSave: (value: Profile) => void;
}) {
  const [draft, setDraft] = useState<ProfileInput>({
    username: profile.username,
    avatarUrl: profile.avatarUrl,
    pronouns: profile.pronouns,
    bio: profile.bio,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const avatarInput = useRef<HTMLInputElement>(null);
  function edit<K extends keyof ProfileInput>(key: K, value: ProfileInput[K]) {
    setDraft((previous) => ({ ...previous, [key]: value }));
    setMessage("");
  }
  return (
    <Panel>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (lock.current) return;
          setError("");
          setMessage("");
          const parsed = ProfileInput.safeParse(draft);
          if (!parsed.success) {
            setError(
              "Use a username of 2–40 letters, numbers, spaces, dots, hyphens, or underscores. Check the length of your other fields.",
            );
            return;
          }
          lock.current = true;
          setBusy(true);
          try {
            const saved: Profile = await api("/api/account", parsed.data);
            onSave(saved);
            setDraft(parsed.data);
            setMessage("Profile saved.");
          } catch (e) {
            setError(
              e instanceof Error ? e.message : "Unable to save your profile.",
            );
          } finally {
            lock.current = false;
            setBusy(false);
          }
        }}
      >
        {error && <ErrorNotice message={error} />}
        <fieldset disabled={busy} className="profile-fields">
          <legend className="sr-only">Edit profile</legend>
          <div className="profile-avatar-editor">
            <Avatar name={draft.username} src={draft.avatarUrl} large />
            <div className="profile-avatar-actions">
              <input
                id="profile-avatar"
                className="sr-only"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label="Avatar"
                aria-describedby="avatar-help"
                ref={avatarInput}
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file || lock.current) return;
                  lock.current = true;
                  setBusy(true);
                  setError("");
                  setMessage("");
                  try {
                    edit("avatarUrl", await prepareAvatar(file));
                  } catch (e) {
                    setError(
                      e instanceof Error
                        ? e.message
                        : "Unable to read that image.",
                    );
                  } finally {
                    lock.current = false;
                    setBusy(false);
                  }
                }}
              />
              <Button
                variant="secondary"
                className="avatar-upload-button"
                onClick={() => avatarInput.current?.click()}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 16V4" />
                  <path d="m7 9 5-5 5 5" />
                  <path d="M5 20h14" />
                </svg>
                Upload avatar
              </Button>
              {draft.avatarUrl && (
                <Button variant="primary" onClick={() => edit("avatarUrl", "")}>
                  Remove avatar
                </Button>
              )}
            </div>
          </div>
          <label>
            Username
            <input
              required
              minLength={2}
              maxLength={40}
              autoComplete="nickname"
              value={draft.username}
              onChange={(event) => edit("username", event.target.value)}
            />
          </label>
          <label>
            Pronouns
            <input
              maxLength={40}
              placeholder="e.g. they/them"
              value={draft.pronouns}
              onChange={(event) => edit("pronouns", event.target.value)}
            />
          </label>
          <label>
            About you
            <textarea
              rows={3}
              maxLength={500}
              placeholder="A little about you and the stories you enjoy."
              value={draft.bio}
              onChange={(event) => edit("bio", event.target.value)}
            />
          </label>
          <div className="profile-details">
            <p>Email: {email}</p>
            <p className="small muted">
              Your email is private. Member since{" "}
              {new Date(profile.createdAt).toLocaleDateString()}.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button type="submit">{busy ? "Saving…" : "Save profile"}</Button>
            <Button
              variant="secondary"
              onClick={() => {
                setDraft({
                  username: profile.username,
                  avatarUrl: profile.avatarUrl,
                  pronouns: profile.pronouns,
                  bio: profile.bio,
                });
                setError("");
                setMessage("");
              }}
            >
              Reset changes
            </Button>
          </div>
        </fieldset>
        <p role="status">{message}</p>
      </form>
    </Panel>
  );
}
