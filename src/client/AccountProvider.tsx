"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import type { Profile } from "../domain/types";
import { accountKey, api, configured, supabase } from "./supabase";

interface AccountState {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  signedIn: boolean;
  expired: boolean;
  error: string;
  setProfile: (profile: Profile) => void;
  reload: () => void;
}
const AccountContext = createContext<AccountState | null>(null);
export function AccountProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(!configured());
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [expired, setExpired] = useState(false);
  const [revision, setRevision] = useState(0);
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
    const applySession = (session: Session | null) => {
      setUser(session?.user ?? null);
      if (session) {
        localStorage.setItem(accountKey, "1");
        setSignedIn(true);
        setExpired(false);
      } else if (localStorage.getItem(accountKey) === "1") {
        setExpired(true);
      }
      setReady(true);
    };
    // Keep this callback synchronous: Supabase auth methods hold an internal lock.
    const { data } = supabase().auth.onAuthStateChange((_event, session) => {
      applySession(session);
    });
    // Explicitly bootstrap auth as well as listening for later changes. This
    // makes profile loading reliable on routes that never call an auth method.
    void supabase()
      .auth.getSession()
      .then(({ data: sessionData }) => applySession(sessionData.session))
      .catch(() => setReady(true));
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener("storage", signedOut);
      window.removeEventListener("tyov-session-expired", expire);
    };
  }, []);
  const userId = user?.id;
  useEffect(() => {
    let cancelled = false;
    setProfile(null);
    setError("");
    if (!userId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    void api("/api/account")
      .then((value: Profile) => {
        if (!cancelled) setProfile(value);
      })
      .catch((e: unknown) => {
        if (!cancelled)
          setError(
            e instanceof Error ? e.message : "Unable to load your profile.",
          );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, revision]);
  return (
    <AccountContext.Provider
      value={{
        user,
        profile: profile?.id === userId ? profile : null,
        loading: !ready || loading,
        signedIn,
        expired,
        error,
        setProfile,
        reload: () => setRevision((value) => value + 1),
      }}
    >
      {children}
    </AccountContext.Provider>
  );
}
export function useAccount() {
  const account = useContext(AccountContext);
  if (!account) throw new Error("AccountProvider is missing.");
  return account;
}
