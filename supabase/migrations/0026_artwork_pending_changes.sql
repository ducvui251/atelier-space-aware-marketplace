-- Lets the admin review queue show exactly what an artist changed on a
-- resubmission, not just that it happened — "Resubmitted after edit" alone
-- was easy to forget the substance of if the admin didn't review it right
-- away. updatePersistedArtwork (catalog-repository.ts) computes the diff
-- against the row's previous values and stores it here; a review decision
-- (updatePersistedArtworkVerification) clears it, since the next edit will
-- diff against a fresh baseline.

alter table artist_artwork.artworks add column if not exists pending_changes jsonb;
