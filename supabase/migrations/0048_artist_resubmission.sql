-- A rejected artist can fix their profile and send it back for review with a message to the admin.
-- The message lives only while the profile waits for the next decision (the review clears it).
alter table artist_artwork.artist_profiles
  add column if not exists resubmission_message text,
  add column if not exists resubmitted_at timestamptz;
