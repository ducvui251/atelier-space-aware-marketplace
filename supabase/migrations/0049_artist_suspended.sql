-- A suspended artist's work leaves the public listings. The account service owns the suspension; the admin lock/unlock
-- flow mirrors it here so the catalog queries can filter without calling another service.
alter table artist_artwork.artist_profiles
  add column if not exists suspended boolean not null default false;

-- Anyone suspended before this migration: align the flag once (account.users is in the same database).
update artist_artwork.artist_profiles ap
   set suspended = true
  from account.users u
 where u.id = ap.user_id and u.suspended_at is not null and ap.suspended = false;
