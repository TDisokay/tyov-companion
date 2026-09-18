begin;
alter table public.room_members add column active boolean not null default true;
create or replace function private.is_member(rid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.room_members where room_id=rid and user_id=(select auth.uid()) and active)
$$;
create table private.rate_limits (key text primary key, window_start timestamptz not null, hits integer not null);
create table private.creation_receipts (actor_id uuid not null references public.profiles(id), command_id uuid not null, request_digest text not null, result jsonb not null, primary key(actor_id,command_id));
revoke all on private.rate_limits, private.creation_receipts from public,anon,authenticated;
-- A dedicated server login assumes this role, avoiding superuser credentials in the app.
-- Phase 5 describes creating the LOGIN user and granting this role to that user.
do $$ begin if not exists(select 1 from pg_roles where rolname='tyov_runtime') then create role tyov_runtime nologin; end if; end $$;
grant usage on schema public,private to tyov_runtime;
grant select,insert,update on public.profiles,public.rooms,public.room_members,public.vampires,public.characters,public.character_relationships,public.skills,public.marks,public.resources,public.memory_slots,public.memories,public.experiences,public.prompt_definitions,public.prompt_resolutions,public.journal_entries,public.live_turns to tyov_runtime;
grant delete on public.live_turns to tyov_runtime;
grant select,insert on public.logs to tyov_runtime;
do $$ declare t text; begin
 foreach t in array array['profiles','rooms','room_members','vampires','characters','character_relationships','skills','marks','resources','memory_slots','memories','experiences','prompt_definitions','prompt_resolutions','journal_entries','live_turns','logs'] loop
  execute format('create policy server_access on public.%I to tyov_runtime using (true) with check (true)',t);
 end loop;
end $$;
grant select,insert,update on private.room_invites,private.rate_limits,private.command_receipts,private.creation_receipts to tyov_runtime;
grant execute on function private.lock_room(),private.validate_room(),private.guard_memory(),private.guard_experience(),private.immutable_log(),private.validate_creation() to tyov_runtime;
commit;
