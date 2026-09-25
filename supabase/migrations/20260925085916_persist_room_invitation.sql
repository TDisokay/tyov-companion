begin;
-- The nonce is safe without ROOM_CODE_SECRET and lets the server reconstruct
-- the active invitation for its owner after a browser session ends.
alter table private.room_invites add column code_nonce uuid;
commit;
