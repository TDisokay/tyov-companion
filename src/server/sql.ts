import "server-only";
import postgres from "postgres";
export type Row = Record<string, unknown>;
export interface Queryable {
  query: (text: string, values?: unknown[]) => Promise<Row[]>;
}
export class DatabaseConfigurationError extends Error {}
let client: ReturnType<typeof postgres> | undefined;
export function database() {
  const url = process.env.DATABASE_URL;
  if (!url)
    throw new DatabaseConfigurationError(
      "Multiplayer database is not configured.",
    );
  return (client ??= postgres(url, {
    max: 5,
    prepare: false,
    ssl: process.env.DATABASE_SSL === "disable" ? false : "verify-full",
    connect_timeout: 10,
    idle_timeout: 20,
  }));
}
export async function transaction<T>(
  work: (db: Queryable) => Promise<T>,
): Promise<T> {
  return (await database().begin(async (tx) =>
    work({
      query: async (text, values = []) =>
        (await tx.unsafe(text, values as never[])) as unknown as Row[],
    }),
  )) as T;
}
