import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readProfile } from "../../dist/server/profiles.js";
import { database } from "../../dist/server/sql.js";
import { body, handle } from "../../dist/server/http.js";

test("profile read recovers when a concurrent insert is absent from the statement snapshot", async () => {
  const id = randomUUID();
  let calls = 0;
  const result = await readProfile(id, (work) =>
    work({
      query: async (_sql, values) => {
        assert.equal(values[0], id);
        if (++calls === 1) return [];
        return [
          {
            id,
            display_name: "Existing player",
            bio: "Kept",
            created_at: "2026-09-27T00:00:00Z",
          },
        ];
      },
    }),
  );
  assert.equal(result.username, "Existing player");
  assert.equal(result.bio, "Kept");
  assert.equal(calls, 2);
});

test("database connections verify certificates by default", async (t) => {
  const previousUrl = process.env.DATABASE_URL;
  const previousSsl = process.env.DATABASE_SSL;
  process.env.DATABASE_URL = "postgres://test:test@localhost:5432/test";
  delete process.env.DATABASE_SSL;
  const client = database();
  t.after(async () => {
    await client.end();
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
    if (previousSsl === undefined) delete process.env.DATABASE_SSL;
    else process.env.DATABASE_SSL = previousSsl;
  });
  assert.equal(client.options.ssl, "verify-full");
});

test("API rejects malformed and oversized JSON without caching the error", async () => {
  for (const [input, status] of [
    ["{", 400],
    ["x".repeat(180001), 413],
  ]) {
    const req = new Request("http://localhost/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: input,
    });
    const response = await handle(() => body(req));
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
});
