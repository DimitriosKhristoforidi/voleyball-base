-- Reserve («В резерве») for players who press «Иду» in Telegram when the game is full.
-- Separate migration: a new enum value must be committed before it is used.
alter type public.participant_status add value if not exists 'waitlist';
alter table public.game_participants add column if not exists waitlisted_at timestamptz;
