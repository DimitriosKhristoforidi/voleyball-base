-- The old submit_ratings(game, rater_id, ratings) trusted any player id from the
-- client; since 20261224000000_identity_tokens it only raised update_required.
-- Ratings go through submit_ratings(game, secret, ratings) only.
drop function if exists public.submit_ratings(uuid, uuid, jsonb);
