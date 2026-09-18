-- Phase 1. Run once on a NEW Supabase database. No remote actions performed.
begin;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create type public.game_mode as enum ('solo', 'epistolary', 'live');
create type public.record_state as enum ('active', 'lost');
create type public.memory_location as enum ('mind', 'diary', 'permanent', 'forgotten');
create type public.game_status as enum ('creation', 'playing', 'ended');

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null check (length(btrim(display_name)) between 1 and 80),
 created_at timestamptz not null default now()
);
create table public.rooms (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id),
 title text not null check (length(btrim(title)) between 1 and 160),
 mode public.game_mode not null check (mode <> 'solo'),
 status public.game_status not null default 'creation',
 revision bigint not null default 0 check (revision >= 0),
 dice_count smallint not null default 1 check (dice_count in (1,2)),
 prompt_scope text not null default 'room' check (prompt_scope in ('room','vampire')),
 allow_theft boolean not null default false,
 chronology text not null default '',
 region text not null default '',
 created_at timestamptz not null default now()
);
-- Never expose join-code digests or attempts through the Data API.
create table private.room_invites (
 room_id uuid primary key references public.rooms(id) on delete cascade,
 code_digest text not null unique check (length(code_digest)=64),
 expires_at timestamptz not null,
 revoked_at timestamptz,
 use_limit integer check (use_limit > 0),
 uses integer not null default 0 check (uses >= 0)
);
create table public.room_members (
 room_id uuid not null references public.rooms(id),
 user_id uuid not null references public.profiles(id),
 seat integer not null check (seat >= 0),
 joined_at timestamptz not null default now(),
 primary key (room_id, user_id),
 unique (room_id, seat)
);
-- 'vampires' are player protagonists; 'characters' below are the Character trait.
create table public.vampires (
 id uuid primary key default gen_random_uuid(),
 room_id uuid not null references public.rooms(id),
 player_id uuid not null,
 name text not null check (length(btrim(name)) between 1 and 200),
 origin text not null default '',
 chronology text not null default '',
 status public.game_status not null default 'creation',
 current_prompt integer not null default 1 check (current_prompt >= 1),
 ending_reason text,
 unique (room_id,id),
 unique (room_id,player_id),
 foreign key (room_id,player_id) references public.room_members(room_id,user_id),
 check ((status='ended') = (ending_reason is not null))
);
create table public.live_turns (
 room_id uuid primary key references public.rooms(id),
 vampire_id uuid not null,
 turn_number bigint not null default 1 check (turn_number > 0),
 foreign key (room_id,vampire_id) references public.vampires(room_id,id)
);
create table public.characters (
 id uuid primary key default gen_random_uuid(),
 room_id uuid not null references public.rooms(id),
 name text not null check (length(btrim(name)) between 1 and 200),
 description text not null default '',
 mortality text not null check (mortality in ('mortal','immortal')),
 status text not null default 'alive' check (status in ('alive','dead','lost','converted')),
 represents_vampire_id uuid,
 created_by_vampire_id uuid not null,
 unique (room_id,id),
 foreign key (room_id,represents_vampire_id) references public.vampires(room_id,id),
 foreign key (room_id,created_by_vampire_id) references public.vampires(room_id,id)
);
create table public.character_relationships (
 room_id uuid not null,
 character_id uuid not null,
 vampire_id uuid not null,
 description text not null,
 primary key (character_id,vampire_id),
 foreign key (room_id,character_id) references public.characters(room_id,id),
 foreign key (room_id,vampire_id) references public.vampires(room_id,id)
);
create table public.skills (
 id uuid primary key default gen_random_uuid(), room_id uuid not null,
 vampire_id uuid not null,
 description text not null check (length(btrim(description)) > 0),
 checked boolean not null default false,
 state public.record_state not null default 'active',
 unique (room_id,id),
 foreign key (room_id,vampire_id) references public.vampires(room_id,id)
);
create table public.marks (
 id uuid primary key default gen_random_uuid(), room_id uuid not null,
 vampire_id uuid not null,
 description text not null check (length(btrim(description)) > 0),
 concealment text not null default '',
 state public.record_state not null default 'active',
 foreign key (room_id,vampire_id) references public.vampires(room_id,id)
);
create table public.resources (
 id uuid primary key default gen_random_uuid(), room_id uuid not null,
 holder_id uuid not null,
 description text not null check (length(btrim(description)) > 0),
 stationary boolean not null default false,
 kind text not null default 'ordinary' check (kind in ('ordinary','diary','memory_container')),
 state public.record_state not null default 'active',
 memory_capacity integer,
 rule_reference text,
 unique (room_id,id),
 foreign key (room_id,holder_id) references public.vampires(room_id,id),
 check ((kind='ordinary' and memory_capacity is null) or
        (kind='diary' and memory_capacity is not null and memory_capacity=4) or
        (kind='memory_container' and memory_capacity is not null and memory_capacity > 0 and rule_reference is not null))
);
create unique index one_active_diary on public.resources(holder_id)
 where kind='diary' and state='active';
create table public.memory_slots (
 id uuid primary key default gen_random_uuid(), room_id uuid not null,
 vampire_id uuid not null,
 ordinal integer not null check (ordinal > 0),
 active boolean not null default true,
 experience_capacity integer not null default 3 check (experience_capacity > 0),
 restriction text,
 rule_reference text,
 unique (room_id,vampire_id,id), unique (vampire_id,ordinal),
 foreign key (room_id,vampire_id) references public.vampires(room_id,id),
 check ((ordinal <= 5 and experience_capacity=3 and restriction is null and active)
         or rule_reference is not null)
);
create table public.memories (
 id uuid primary key default gen_random_uuid(), room_id uuid not null,
 vampire_id uuid not null,
 theme text not null check (length(btrim(theme)) > 0),
 location public.memory_location not null default 'mind',
 slot_id uuid,
 container_id uuid,
 ever_diary boolean not null default false,
 experience_capacity integer not null default 3 check (experience_capacity > 0),
 rule_reference text,
 created_at timestamptz not null default now(),
 unique (room_id,vampire_id,id),
 foreign key (room_id,vampire_id) references public.vampires(room_id,id),
 foreign key (room_id,vampire_id,slot_id) references public.memory_slots(room_id,vampire_id,id),
 foreign key (room_id,container_id) references public.resources(room_id,id),
 check ((location='mind' and slot_id is not null and container_id is null) or
        (location='diary' and slot_id is null and container_id is not null and ever_diary) or
        (location in ('permanent','forgotten') and slot_id is null and container_id is null)),
 check (experience_capacity=3 or rule_reference is not null),
 check (location <> 'permanent' or rule_reference is not null)
);
create unique index one_memory_per_slot on public.memories(slot_id) where location='mind';
create table public.experiences (
 id uuid primary key default gen_random_uuid(), room_id uuid not null,
 vampire_id uuid not null, memory_id uuid not null,
 ordinal integer not null check (ordinal > 0),
 text text not null check (length(btrim(text)) > 0),
 state public.record_state not null default 'active',
 created_at timestamptz not null default now(),
 unique (memory_id,ordinal),
 foreign key (room_id,vampire_id,memory_id) references public.memories(room_id,vampire_id,id)
);
-- Metadata only: the book's prose is not seeded into the source repository.
create table public.prompt_definitions (
 room_id uuid not null references public.rooms(id),
 number integer not null check (number > 0),
 variant text not null default 'base',
 entry_count integer not null check (entry_count > 0),
 source_reference text not null,
 primary key (room_id,number)
);
create table public.prompt_resolutions (
 id uuid primary key default gen_random_uuid(), room_id uuid not null,
 vampire_id uuid not null,
 prompt_number integer not null,
 tier integer not null check (tier > 0),
 scope_key uuid not null,
 status text not null default 'reserved' check (status in ('reserved','resolved','cancelled')),
 d10 smallint check (d10 between 1 and 10),
 d10_extra smallint check (d10_extra between 1 and 10),
 d6 smallint check (d6 between 1 and 6),
 start_prompt integer not null check (start_prompt > 0),
 resolved_at timestamptz,
 unique (room_id,id), unique (room_id,vampire_id,id),
 foreign key (room_id,vampire_id) references public.vampires(room_id,id),
 foreign key (room_id,prompt_number) references public.prompt_definitions(room_id,number),
 check ((d10 is null and d6 is null and d10_extra is null) or (d10 is not null and d6 is not null)),
 check ((status='resolved') = (resolved_at is not null))
);
create unique index claimed_prompt_entry on public.prompt_resolutions(room_id,scope_key,prompt_number,tier)
 where status <> 'cancelled';
create unique index one_pending_prompt on public.prompt_resolutions(vampire_id) where status='reserved';
create table public.journal_entries (
 id uuid primary key default gen_random_uuid(), room_id uuid not null,
 vampire_id uuid not null, resolution_id uuid,
 format text not null check (format in ('journal','letter')),
 body text not null,
 visibility text not null default 'owner' check (visibility in ('owner','room')),
 created_at timestamptz not null default now(),
 foreign key (room_id,vampire_id) references public.vampires(room_id,id),
 foreign key (room_id,vampire_id,resolution_id) references public.prompt_resolutions(room_id,vampire_id,id)
);
create table public.logs (
 id uuid primary key default gen_random_uuid(), room_id uuid not null references public.rooms(id),
 revision bigint not null check (revision > 0),
 event_index integer not null check (event_index >= 0),
 actor_id uuid not null references public.profiles(id),
 kind text not null check (length(kind) between 1 and 80),
 payload jsonb not null check (jsonb_typeof(payload)='object'),
 created_at timestamptz not null default now(),
 unique (room_id,revision,event_index)
);
-- Transaction receipts prevent retries from rolling again or duplicating a turn.
create table private.command_receipts (
 room_id uuid not null references public.rooms(id),
 actor_id uuid not null references public.profiles(id),
 command_id uuid not null,
 request_digest text not null,
 result jsonb not null,
 primary key (room_id,actor_id,command_id)
);

-- All game mutations acquire one room lock, even for shared-pool transfers.
-- BEFORE ROW triggers are a backstop; the command boundary must lock FIRST.
create function private.lock_room() returns trigger language plpgsql set search_path='' as $$
declare target uuid;
begin
 if TG_OP='DELETE' then target := OLD.room_id; else target := NEW.room_id; end if;
 if TG_OP='UPDATE' and NEW.room_id <> OLD.room_id then raise exception 'Cannot move rows between rooms'; end if;
 perform 1 from public.rooms where id=target for update;
 if TG_OP='DELETE' then return OLD; else return NEW; end if;
end $$;

-- Cross-table checks run at COMMIT, allowing atomic swaps and Diary-loss cascades.
create function private.validate_room() returns trigger language plpgsql set search_path='' as $$
declare rid uuid;
begin
 if TG_TABLE_NAME='rooms' then rid:=NEW.id;
 elsif TG_OP='DELETE' then rid:=OLD.room_id; else rid:=NEW.room_id; end if;
 if exists(select 1 from public.memories m join public.memory_slots s on s.id=m.slot_id
   where m.room_id=rid and m.location='mind' and (not s.active or m.experience_capacity<>s.experience_capacity))
 then raise exception 'Memory needs an active slot with matching capacity'; end if;
 if exists(select 1 from public.memories m where m.room_id=rid and
   (select count(*) from public.experiences e where e.memory_id=m.id and e.state='active') > m.experience_capacity)
 then raise exception 'Experience capacity exceeded'; end if;
 if exists(select 1 from public.memories m where m.room_id=rid and m.location<>'forgotten' and
   not exists(select 1 from public.experiences e where e.memory_id=m.id and e.state='active'))
 then raise exception 'Retained Memories require an Experience'; end if;
 if exists(select 1 from public.memories m join public.resources r on r.id=m.container_id
   where m.room_id=rid and m.location='diary' and (r.state<>'active' or r.kind='ordinary'))
 then raise exception 'Memory container must be available'; end if;
 if exists(select 1 from public.resources r where r.room_id=rid and r.state='active' and r.kind<>'ordinary' and
    ((select count(*) from public.memories m where m.container_id=r.id)>r.memory_capacity or
     (r.kind='diary' and not exists(select 1 from public.memories m where m.container_id=r.id))))
 then raise exception 'Diary must hold 1-4 Memories; other containers respect their capacity'; end if;
 if exists(select 1 from public.prompt_resolutions p join public.prompt_definitions d
   on d.room_id=p.room_id and d.number=p.prompt_number join public.rooms r on r.id=p.room_id
   where p.room_id=rid and (p.tier>d.entry_count or p.scope_key<>
      case when r.prompt_scope='room' then r.id else p.vampire_id end))
 then raise exception 'Invalid prompt entry or progression scope'; end if;
 if exists(select 1 from public.live_turns t join public.rooms r on r.id=t.room_id
   where t.room_id=rid and r.mode<>'live') then raise exception 'Only live rooms have a turn cursor'; end if;
 return null;
end $$;

-- Permanence and Diary freezing also hold when the trusted server makes a mistake.
create function private.guard_memory() returns trigger language plpgsql set search_path='' as $$
begin
 if TG_OP in ('UPDATE','DELETE') and OLD.location='permanent' then
  raise exception 'Permanent Memory cannot be changed or lost';
 end if;
 if TG_OP='UPDATE' and OLD.ever_diary and not NEW.ever_diary then
  raise exception 'Diary history cannot be reset';
 end if;
 if TG_OP='DELETE' then return OLD; else return NEW; end if;
end $$;
create trigger guard_memory before update or delete on public.memories for each row execute function private.guard_memory();
create function private.guard_experience() returns trigger language plpgsql set search_path='' as $$
declare m public.memories;
begin
 if TG_OP in ('UPDATE','DELETE') then
  select * into m from public.memories where id=OLD.memory_id;
  if m.location='permanent' then raise exception 'Permanent Experiences cannot change'; end if;
 end if;
 if TG_OP='INSERT' or (TG_OP='UPDATE' and NEW.memory_id<>OLD.memory_id) then
  select * into m from public.memories where id=NEW.memory_id;
  if m.location='permanent' or m.ever_diary then raise exception 'Cannot append to a frozen Memory'; end if;
 end if;
 if TG_OP='DELETE' then return OLD; else return NEW; end if;
end $$;
create trigger guard_experience before insert or update or delete on public.experiences
 for each row execute function private.guard_experience();
create function private.immutable_log() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Activity logs are append-only'; end $$;
create trigger immutable_log before update or delete on public.logs for each row execute function private.immutable_log();

-- Read authorization only. Phase 4 will introduce authenticated command endpoints.
create function private.is_member(rid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.room_members where room_id=rid and user_id=(select auth.uid()))
$$;
revoke all on function private.is_member(uuid) from public;
grant usage on schema private to authenticated;
grant execute on function private.is_member(uuid) to authenticated;

do $$
declare t text;
begin
 foreach t in array array['room_members','vampires','live_turns','characters','character_relationships','skills','marks',
 'resources','memory_slots','memories','experiences','prompt_definitions','prompt_resolutions','journal_entries','logs'] loop
  execute format('create trigger lock_room before insert or update or delete on public.%I for each row execute function private.lock_room()',t);
  execute format('create constraint trigger validate_room after insert or update or delete on public.%I deferrable initially deferred for each row execute function private.validate_room()',t);
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon, authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('grant all on public.%I to service_role',t);
  execute format('create index on public.%I(room_id)',t);
  if t <> 'journal_entries' then
   execute format('create policy member_read on public.%I for select to authenticated using (private.is_member(room_id))',t);
  end if;
 end loop;
end $$;
create constraint trigger validate_room after insert or update on public.rooms deferrable initially deferred
 for each row execute function private.validate_room();
alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
revoke all on public.profiles, public.rooms from anon, authenticated;
grant select on public.profiles, public.rooms to authenticated;
grant all on public.profiles, public.rooms to service_role;
create policy own_profile on public.profiles for select to authenticated using (id=(select auth.uid()));
create policy room_read on public.rooms for select to authenticated using (private.is_member(id));
create policy journal_read on public.journal_entries for select to authenticated using (
 private.is_member(room_id) and (visibility='room' or exists(
  select 1 from public.vampires v where v.id=vampire_id and v.player_id=(select auth.uid())
 ))
);
revoke all on all tables in schema private from public, anon, authenticated;
revoke all on function private.lock_room(), private.validate_room(), private.guard_memory(),
 private.guard_experience(), private.immutable_log() from public, anon, authenticated;
-- No broad service-role grants for private tables: the later command executor owns them.
-- Realtime carries committed public events only. Consumers refetch authorized snapshots.
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  alter publication supabase_realtime add table public.logs;
 end if;
end $$;
commit;
