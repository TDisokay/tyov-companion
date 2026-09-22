-- In-world date and place are captured when an account is written.
alter table public.journal_entries add column if not exists chronology text not null default '';
alter table public.journal_entries add column if not exists region text not null default '';
update public.journal_entries set visibility='room' where visibility='owner';
create index if not exists logs_room_recent_idx on public.logs(room_id, revision desc, event_index desc);
