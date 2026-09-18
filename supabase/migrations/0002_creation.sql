begin;
create function private.validate_creation() returns trigger language plpgsql set search_path='' as $$
declare vid uuid := NEW.id;
begin
 if OLD.status='creation' and NEW.status='playing' then
  if (select count(*) from public.memory_slots where vampire_id=vid and active)<>5
   or (select count(*) from public.memories where vampire_id=vid and location='mind')<>5
   or exists(select 1 from public.memories m where m.vampire_id=vid and m.location='mind'
      and (select count(*) from public.experiences e where e.memory_id=m.id and state='active')<>1)
   or (select count(*) from public.skills where vampire_id=vid and state='active' and not checked)<>3
   or (select count(*) from public.skills where vampire_id=vid and state='active')<>3
   or (select count(*) from public.resources where holder_id=vid and state='active')<>3
   or (select count(*) from public.marks where vampire_id=vid and state='active')<>1
   or (select count(*) from public.character_relationships cr join public.characters c on c.id=cr.character_id
      where cr.vampire_id=vid and c.mortality='mortal' and c.status='alive')<3
   or not exists(select 1 from public.character_relationships cr join public.characters c on c.id=cr.character_id
      where cr.vampire_id=vid and c.mortality='immortal' and c.status='alive')
  then raise exception 'Incomplete starting vampire: 5 one-Experience Memories, 3 Skills, 3 Resources, 3+ mortals, an immortal and a Mark required';
  end if;
 end if;
 return null;
end $$;
create constraint trigger validate_creation after update on public.vampires deferrable initially deferred
 for each row execute function private.validate_creation();
revoke all on function private.validate_creation() from public, anon, authenticated;
commit;
