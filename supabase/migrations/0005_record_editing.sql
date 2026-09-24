-- Only the trusted command service can mutate records. Owner deletion is
-- authorized by executeGame before enabling editorial corrections here.
begin;
grant delete on public.experiences, public.character_relationships,
  public.journal_entries, public.memories, public.skills, public.marks,
  public.characters, public.resources to tyov_runtime;

create or replace function private.guard_memory() returns trigger language plpgsql set search_path='' as $$
begin
 if TG_OP in ('UPDATE','DELETE') and OLD.location='permanent'
   and coalesce(current_setting('tyov.record_edit',true),'') <> 'on' then
  raise exception 'Permanent Memory cannot be changed or lost';
 end if;
 if TG_OP='UPDATE' and OLD.ever_diary and not NEW.ever_diary then
  raise exception 'Diary history cannot be reset';
 end if;
 if TG_OP='DELETE' then return OLD; else return NEW; end if;
end $$;


create or replace function private.guard_experience() returns trigger language plpgsql set search_path='' as $$
declare m public.memories;
begin
 if TG_OP in ('UPDATE','DELETE') then
  select * into m from public.memories where id=OLD.memory_id;
  if m.location='permanent' and coalesce(current_setting('tyov.record_edit',true),'') <> 'on' then
   raise exception 'Permanent Experiences cannot change';
  end if;
 end if;
 if TG_OP='INSERT' or (TG_OP='UPDATE' and NEW.memory_id<>OLD.memory_id) then
  select * into m from public.memories where id=NEW.memory_id;
  if m.location='permanent' or m.ever_diary then raise exception 'Cannot append to a frozen Memory'; end if;
 end if;
 if TG_OP='DELETE' then return OLD; else return NEW; end if;
end $$;

commit;
