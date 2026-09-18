import "server-only";
import { createClient } from "@supabase/supabase-js";
import { ZodError } from "zod";
import { transaction, type Queryable } from "./sql.ts";
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function identity(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new HttpError(401, "Sign in to continue.");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key)
    throw new HttpError(
      503,
      "Multiplayer is not configured. Solo mode remains available.",
    );
  const { data, error } = await createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).auth.getUser(token);
  if (error || !data.user)
    throw new HttpError(401, "Your session has expired. Sign in again.");
  return data.user;
}
export async function body(req: Request) {
  if (!req.headers.get("content-type")?.includes("application/json"))
    throw new HttpError(415, "Use JSON.");
  const reader = req.body?.getReader();
  if (!reader) throw new HttpError(400, "Request body missing.");
  let size = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.length;
    if (size > 180000) {
      await reader.cancel();
      throw new HttpError(413, "Request is too large.");
    }
    chunks.push(chunk.value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new HttpError(400, "Invalid JSON.");
  }
}
export async function rate(db: Queryable, key: string, max: number) {
  const rows = await db.query(
    `insert into private.rate_limits(key,window_start,hits) values($1,now(),1) on conflict(key) do update set hits=case when private.rate_limits.window_start < now()-interval '1 minute' then 1 else private.rate_limits.hits+1 end,window_start=case when private.rate_limits.window_start < now()-interval '1 minute' then now() else private.rate_limits.window_start end returning hits`,
    [key],
  );
  if (Number(rows[0]?.hits) > max)
    throw new HttpError(429, "Too many requests. Wait a minute and retry.");
}
export async function limit(key: string, max: number) {
  await transaction((db) => rate(db, key, max));
}
export async function handle(work: () => Promise<unknown>) {
  try {
    return Response.json(await work(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    const status =
      e instanceof HttpError ? e.status : e instanceof ZodError ? 400 : 500;
    const message =
      e instanceof HttpError
        ? e.message
        : e instanceof ZodError
          ? "Some fields are invalid. Check your entries."
          : "The request could not be completed. Your changes were not saved.";
    if (status === 500)
      console.error(
        "TYOV request failed",
        e instanceof Error ? e.name : "unknown",
      );
    return Response.json(
      { error: message },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
}
