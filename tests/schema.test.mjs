import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [owner, outsider, room, vampire, slot, memory] = [1, 2, 3, 4, 5, 6].map(
  id,
);

test("Phase 1 PostgreSQL constraints and grants", async (t) => {
  const db = new PGlite();
  try {
    // Supabase bootstrap stand-in. This tests real PostgreSQL SQL/RLS semantics,
    // not Supabase Auth, Realtime delivery or competing database connections.
    await db.exec(`
   create role anon; create role authenticated; create role service_role bypassrls;
   create schema auth;
   create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as
   $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
   grant usage on schema auth to authenticated;
   grant execute on function auth.uid() to authenticated;
  `);
    for (const name of [
      "0001_domain.sql",
      "0002_creation.sql",
      "20261004044304_shared_starting_vampires.sql",
    ]) {
      await db.exec(
        await readFile(
          new URL(`../supabase/migrations/${name}`, import.meta.url),
          "utf8",
        ),
      );
    }
    await db.exec(`begin;
   insert into auth.users values ('${owner}'),('${outsider}');
   insert into public.profiles(id,display_name) values ('${owner}','Owner'),('${outsider}','Other');
   insert into public.rooms(id,owner_id,title,mode) values ('${room}','${owner}','Test','epistolary');
   insert into public.room_members(room_id,user_id,seat) values ('${room}','${owner}',0);
   insert into public.vampires(id,room_id,player_id,name) values ('${vampire}','${room}','${owner}','Test vampire');
   insert into public.memory_slots(id,room_id,vampire_id,ordinal) values ('${slot}','${room}','${vampire}',1);
   insert into public.memories(id,room_id,vampire_id,theme,slot_id) values ('${memory}','${room}','${vampire}','Origin','${slot}');
   insert into public.experiences(room_id,vampire_id,memory_id,ordinal,text)
    select '${room}','${vampire}','${memory}',n,'Experience '||n from generate_series(1,3) n;
   insert into public.journal_entries(room_id,vampire_id,format,body) values ('${room}','${vampire}','journal','Private');
   commit;`);
    async function tx(name, body) {
      await t.test(name, async () => {
        await db.exec("begin");
        try {
          await body();
        } finally {
          await db.exec("rollback");
        }
      });
    }
    async function reject(sql, pattern) {
      await assert.rejects(
        db.exec(sql + "; set constraints all immediate;"),
        pattern,
      );
    }
    await tx("reject fourth active Experience", () =>
      reject(
        `insert into public.experiences(room_id,vampire_id,memory_id,ordinal,text) values ('${room}','${vampire}','${memory}',4,'Overflow')`,
        /capacity exceeded/,
      ),
    );
    await tx("reject empty retained Memory", () =>
      reject(
        `update public.experiences set state='lost' where memory_id='${memory}'`,
        /require an Experience/,
      ),
    );
    await tx("reject occupied retired slot", () =>
      reject(
        `update public.memory_slots set active=false,rule_reference='22.3' where id='${slot}'`,
        /active slot/,
      ),
    );
    await tx("reject Diary without a capacity", () =>
      reject(
        `insert into public.resources(room_id,holder_id,description,kind) values ('${room}','${vampire}','Diary','diary')`,
        /check constraint/,
      ),
    );
    await tx("reject empty Diary", () =>
      reject(
        `insert into public.resources(room_id,holder_id,description,kind,memory_capacity) values ('${room}','${vampire}','Diary','diary',4)`,
        /Diary must hold/,
      ),
    );
    async function deposit() {
      await db.exec(`insert into public.resources(id,room_id,holder_id,description,kind,memory_capacity)
    values ('${id(10)}','${room}','${vampire}','Diary','diary',4);
    update public.memories set location='diary',slot_id=null,container_id='${id(10)}',ever_diary=true where id='${memory}';`);
    }
    await tx("allow atomic Diary creation and deposit", async () => {
      await deposit();
      await db.exec("set constraints all immediate");
    });
    await tx("reject a second active Diary", async () => {
      await deposit();
      await reject(
        `insert into public.resources(room_id,holder_id,description,kind,memory_capacity) values ('${room}','${vampire}','Second Diary','diary',4)`,
        /one_active_diary/,
      );
    });
    await tx("accept four Diary Memories, reject five", async () => {
      await deposit();
      for (let n = 2; n <= 5; n++) {
        const sid = id(20 + n),
          mid = id(30 + n);
        await db.exec(`insert into public.memory_slots(id,room_id,vampire_id,ordinal) values ('${sid}','${room}','${vampire}',${n});
     insert into public.memories(id,room_id,vampire_id,theme,slot_id) values ('${mid}','${room}','${vampire}','Theme','${sid}');
     insert into public.experiences(room_id,vampire_id,memory_id,ordinal,text) values ('${room}','${vampire}','${mid}',1,'Event');
     update public.memories set location='diary',slot_id=null,container_id='${id(10)}',ever_diary=true where id='${mid}';`);
        if (n === 4)
          await db.exec(
            "set constraints all immediate; set constraints all deferred;",
          );
      }
      await assert.rejects(
        db.exec("set constraints all immediate"),
        /Diary must hold/,
      );
    });
    await tx("reject append to Diary Memory", async () => {
      await deposit();
      await reject(
        `insert into public.experiences(room_id,vampire_id,memory_id,ordinal,text) values ('${room}','${vampire}','${memory}',4,'Late entry')`,
        /frozen Memory/,
      );
    });
    await tx("reject loss of Diary without forgetting contents", async () => {
      await deposit();
      await reject(
        `update public.resources set state='lost' where id='${id(10)}'`,
        /container must be available/,
      );
    });
    await tx("allow atomic Diary loss and forgetting", async () => {
      await deposit();
      await db.exec(`update public.resources set state='lost' where id='${id(10)}';
    update public.memories set location='forgotten',container_id=null where id='${memory}'; set constraints all immediate;`);
    });
    await tx("reject changing permanent Memory", async () => {
      await db.exec(
        `update public.memories set location='permanent',slot_id=null,rule_reference='33.2' where id='${memory}'`,
      );
      await reject(
        `update public.experiences set text='Changed' where memory_id='${memory}'`,
        /Permanent Experiences/,
      );
    });
    await tx("reject incomplete character activation", () =>
      reject(
        `update public.vampires set status='playing' where id='${vampire}'`,
        /Incomplete starting vampire/,
      ),
    );
    await tx("reject duplicate room prompt claims", async () => {
      await db.exec(`insert into public.prompt_definitions values ('${room}',1,'base',3,'1');
    insert into public.prompt_resolutions(room_id,vampire_id,prompt_number,tier,scope_key,start_prompt,status,resolved_at)
    values ('${room}','${vampire}',1,1,'${room}',1,'resolved',now());`);
      await reject(
        `insert into public.prompt_resolutions(room_id,vampire_id,prompt_number,tier,scope_key,start_prompt) values ('${room}','${vampire}',1,1,'${room}',1)`,
        /claimed_prompt_entry/,
      );
    });
    await tx("reject tier beyond prompt entry count", async () => {
      await db.exec(
        `insert into public.prompt_definitions values ('${room}',1,'base',1,'1');`,
      );
      await reject(
        `insert into public.prompt_resolutions(room_id,vampire_id,prompt_number,tier,scope_key,start_prompt) values ('${room}','${vampire}',1,2,'${room}',1)`,
        /Invalid prompt entry/,
      );
    });
    async function asUser(user) {
      await db.exec(
        `set local role authenticated; select set_config('request.jwt.claim.sub','${user}',true);`,
      );
    }
    await tx("member reads room and own journal", async () => {
      await asUser(owner);
      assert.equal(
        (await db.query("select * from public.rooms")).rows.length,
        1,
      );
      assert.equal(
        (await db.query("select * from public.journal_entries")).rows.length,
        1,
      );
    });
    await tx("another member cannot read owner-private journal", async () => {
      await db.exec(
        `insert into public.room_members(room_id,user_id,seat) values ('${room}','${outsider}',1);`,
      );
      await asUser(outsider);
      assert.equal(
        (await db.query("select * from public.rooms")).rows.length,
        1,
      );
      assert.equal(
        (await db.query("select * from public.journal_entries")).rows.length,
        0,
      );
    });
    await tx("outsider reads no room, memories or journal", async () => {
      await asUser(outsider);
      for (const table of ["rooms", "memories", "journal_entries"])
        assert.equal(
          (await db.query(`select * from public.${table}`)).rows.length,
          0,
        );
    });
    await tx("member cannot forge writes", async () => {
      await asUser(owner);
      await reject(
        `update public.rooms set revision=999 where id='${room}'`,
        /permission denied/,
      );
    });
    await tx("member cannot read invite digests", async () => {
      await asUser(owner);
      await reject("select * from private.room_invites", /permission denied/);
    });
    await tx("anonymous has no room access", async () => {
      await db.exec("set local role anon");
      await reject("select * from public.rooms", /permission denied/);
    });
  } finally {
    await db.close();
  }
});
