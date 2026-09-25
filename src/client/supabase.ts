"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
let client: SupabaseClient | undefined;
const pendingReads = new Map<string, Promise<unknown>>();
export const accountKey = "tyov-account-present";
export function sessionExpired() {
  window.dispatchEvent(new Event("tyov-session-expired"));
  return new SessionExpiredError(
    "Your session expired. Sign in again to continue; your open record and drafts are preserved.",
  );
}
export class SessionExpiredError extends Error {}
export function configured() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}
export function supabase() {
  if (!configured()) throw new Error("Multiplayer is not configured.");
  return (client ??= createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  ));
}
async function request(path: string, body?: unknown) {
  const {
    data: { session },
  } = await supabase().auth.getSession();
  if (!session) throw sessionExpired();
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
  });
  const result = await response.json();
  if (response.status === 401) throw sessionExpired();
  if (!response.ok) {
    const reference =
      typeof result.reference === "string"
        ? ` Reference: ${result.reference}`
        : "";
    throw new Error(`${result.error || "Request failed."}${reference}`);
  }
  return result;
}
export function api(path: string, body?: unknown) {
  if (body !== undefined) return request(path, body);
  const pending = pendingReads.get(path);
  if (pending) return pending;
  const next = request(path);
  pendingReads.set(path, next);
  void next
    .finally(() => {
      if (pendingReads.get(path) === next) pendingReads.delete(path);
    })
    .catch(() => {});
  return next;
}
