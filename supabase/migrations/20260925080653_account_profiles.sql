begin;
-- display_name remains the storage column for the editable, non-unique username.
alter table public.profiles
  add column avatar_url text not null default ''
    check (length(avatar_url) <= 100000 and (avatar_url = '' or avatar_url ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$')),
  add column pronouns text not null default '' check (length(pronouns) <= 40),
  add column bio text not null default '' check (length(bio) <= 500);
-- Existing own_profile RLS and runtime grants apply to these columns.
-- Updates go through the authenticated account API; no direct client writes.
commit;
