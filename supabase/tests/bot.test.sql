-- Tests for 20261212… (waitlist, telegram_rsvp, rating invite/nudge claims, public game/player)
\set QUIET on
begin;
create or replace function pg_temp.expect_error(q text, code text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'expected error % but query succeeded: %', code, q;
exception when others then
  if sqlerrm !~ code then
    raise exception 'expected error %, got "%" for: %', code, sqlerrm, q;
  end if;
end $$;
create or replace function pg_temp.st(g uuid, p uuid) returns text language sql as $$
  select status::text from game_participants where game_id = g and player_id = p
$$;

insert into players (id, full_name, telegram_username) values
  ('e0000000-0000-0000-0000-000000000001', 'Аня', 'anya'),
  ('e0000000-0000-0000-0000-000000000002', 'Боря', '@Borya'),
  ('e0000000-0000-0000-0000-000000000003', 'Вика', 'vika'),
  ('e0000000-0000-0000-0000-000000000004', 'Гена', 'gena'),
  ('e0000000-0000-0000-0000-000000000005', 'Дима', null);
-- f1: tomorrow, limit 2. f2: yesterday. f3: cancelled.
insert into games (id, game_date, start_time, end_time, status, max_players) values
  ('f0000000-0000-0000-0000-000000000001', bishkek_today() + 1, '20:00', '22:00', 'planned', 2),
  ('f0000000-0000-0000-0000-000000000002', bishkek_today() - 1, '20:00', '22:00', 'planned', null),
  ('f0000000-0000-0000-0000-000000000003', bishkek_today() + 1, '20:00', '22:00', 'cancelled', null);
insert into game_participants (game_id, player_id, status) values
  ('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'invited');

\echo '  rsvp: unknown «Не иду», no identity, closed games'
do $$ begin
  assert telegram_rsvp('f0000000-0000-0000-0000-000000000001', null, 'nobody', null, false)->>'result' = 'not_found', 'unknown «Не иду» creates nobody';
  assert telegram_rsvp('f0000000-0000-0000-0000-000000000001', null, '', null, true)->>'result' = 'not_found';
  assert telegram_rsvp('f0000000-0000-0000-0000-000000000002', null, 'anya', null, true)->>'result' = 'closed', 'past game closed';
  assert telegram_rsvp('f0000000-0000-0000-0000-000000000003', null, 'anya', null, true)->>'result' = 'closed', 'cancelled game closed';
  insert into games (id, game_date, start_time, status) values
    ('f0000000-0000-0000-0000-000000000004', bishkek_today(), '00:00', 'planned');
  assert telegram_rsvp('f0000000-0000-0000-0000-000000000004', null, 'anya', null, false)->>'result' = 'closed', 'closed once the game started';
end $$;

\echo '  rsvp: join up to the limit, then waitlist in order; nick matched with @ and any case'
do $$ declare r json; begin
  r := telegram_rsvp('f0000000-0000-0000-0000-000000000001', null, 'Anya', null, true);
  assert r->>'result' = 'joined', r::text;  -- invited → confirmed
  assert pg_temp.st('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001') = 'confirmed';
  assert telegram_rsvp('f0000000-0000-0000-0000-000000000001', null, 'anya', null, true)->>'result' = 'already';
  assert telegram_rsvp('f0000000-0000-0000-0000-000000000001', null, 'borya', null, true)->>'result' = 'joined';
  r := telegram_rsvp('f0000000-0000-0000-0000-000000000001', null, 'vika', null, true);
  assert r->>'result' = 'waitlist' and (r->>'position')::int = 1, r::text;
  perform pg_sleep(0.01);
  r := telegram_rsvp('f0000000-0000-0000-0000-000000000001', null, 'gena', null, true);
  assert r->>'result' = 'waitlist' and (r->>'position')::int = 2, r::text;
  assert telegram_rsvp('f0000000-0000-0000-0000-000000000001', null, 'vika', null, true)->>'result' = 'already';
end $$;

\echo '  rsvp: leaving frees the place for the first in reserve'
do $$ declare r json; begin
  r := telegram_rsvp('f0000000-0000-0000-0000-000000000001', null, 'borya', null, false);
  assert r->>'result' = 'left', r::text;
  assert r->>'promoted_username' = 'vika' and r->>'promoted_name' = 'Вика', r::text;
  assert pg_temp.st('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000002') = 'cancelled';
  assert pg_temp.st('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000003') = 'confirmed';
  assert pg_temp.st('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000004') = 'waitlist';
  -- leaving from the reserve promotes nobody
  r := telegram_rsvp('f0000000-0000-0000-0000-000000000001', null, 'gena', null, false);
  assert r->>'result' = 'left' and r->>'promoted_username' is null, r::text;
  -- not in the game at all: recorded as cancelled, nobody promoted
  r := telegram_rsvp('f0000000-0000-0000-0000-000000000003', null, 'anya', null, false);
  assert r->>'result' = 'closed';
  update game_participants set status = 'waitlist', waitlisted_at = now()
    where game_id = 'f0000000-0000-0000-0000-000000000001' and player_id = 'e0000000-0000-0000-0000-000000000004';
  delete from game_participants where game_id = 'f0000000-0000-0000-0000-000000000001' and player_id = 'e0000000-0000-0000-0000-000000000002';
  r := telegram_rsvp('f0000000-0000-0000-0000-000000000001', null, 'borya', null, false);
  assert r->>'result' = 'left' and r->>'promoted_username' is null, 'stranger leaving promotes nobody: ' || r::text;
  assert pg_temp.st('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000002') = 'cancelled';
end $$;

\echo '  rsvp: marks on the day are not overwritten'
do $$ begin
  update game_participants set status = 'attended'
    where game_id = 'f0000000-0000-0000-0000-000000000001' and player_id = 'e0000000-0000-0000-0000-000000000001';
  assert telegram_rsvp('f0000000-0000-0000-0000-000000000001', null, 'anya', null, false)->>'result' = 'marked';
  assert pg_temp.st('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001') = 'attended';
end $$;

\echo '  public game: going list and reserve separately, no cancelled'
do $$ declare j json := get_public_game('f0000000-0000-0000-0000-000000000001'); begin
  assert json_array_length(j->'players') = 2, j::text;   -- Аня (attended), Вика (confirmed)
  assert json_array_length(j->'reserve') = 1 and j->'reserve'->0->>'full_name' = 'Гена', j::text;
end $$;

\echo '  rating invite: due 30 min after the end, needs attended, claimed once'
insert into games (id, game_date, start_time, end_time, status) values
  ('f0000000-0000-0000-0000-000000000010', bishkek_today() - 1, '20:00', '22:00', 'planned'),
  ('f0000000-0000-0000-0000-000000000011', bishkek_today() - 2, '23:00', '01:00', 'planned'),
  ('f0000000-0000-0000-0000-000000000012', bishkek_today() - 5, '20:00', '22:00', 'planned'),
  ('f0000000-0000-0000-0000-000000000013', bishkek_today() + 1, '20:00', null, 'planned');
insert into game_participants (game_id, player_id, status) values
  ('f0000000-0000-0000-0000-000000000010', 'e0000000-0000-0000-0000-000000000001', 'attended'),
  ('f0000000-0000-0000-0000-000000000011', 'e0000000-0000-0000-0000-000000000001', 'attended'),
  ('f0000000-0000-0000-0000-000000000012', 'e0000000-0000-0000-0000-000000000001', 'attended'),
  ('f0000000-0000-0000-0000-000000000013', 'e0000000-0000-0000-0000-000000000001', 'attended');
do $$ declare ids uuid[]; begin
  -- Invites go only between 10:00 and 22:00 Bishkek (20261222000000); at night nothing is due.
  if (now() at time zone 'Asia/Bishkek')::time not between '10:00' and '22:00' then
    assert cardinality(array(select claim_rating_invites())) = 0, 'no invites at night';
    update games set rating_invite_sent_at = now() - interval '3 hours'
      where id in ('f0000000-0000-0000-0000-000000000010', 'f0000000-0000-0000-0000-000000000011',
                   'f0000000-0000-0000-0000-000000000002');
    return;
  end if;
  -- f2 has no attended → waits; f10 due; f11 ended after midnight two days ago → due;
  -- f12 window closed; f13 tomorrow
  ids := array(select claim_rating_invites());
  assert ids @> array['f0000000-0000-0000-0000-000000000010'::uuid, 'f0000000-0000-0000-0000-000000000011'::uuid]
     and cardinality(ids) = 2, ids::text;
  assert cardinality(array(select claim_rating_invites())) = 0, 'claimed once';
  perform release_rating_claim('f0000000-0000-0000-0000-000000000010', 'invite');
  assert array(select claim_rating_invites()) = array['f0000000-0000-0000-0000-000000000010'::uuid], 'released → due again';
  -- f2 gets an attended mark later → invite goes then
  insert into game_participants (game_id, player_id, status) values
    ('f0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000003', 'attended');
  assert array(select claim_rating_invites()) = array['f0000000-0000-0000-0000-000000000002'::uuid];
end $$;

\echo '  rating invite: midnight game is not due before it ends'
do $$ begin
  insert into games (id, game_date, start_time, end_time, status) values
    ('f0000000-0000-0000-0000-000000000014', bishkek_today(), '23:59', '01:00', 'planned');
  insert into game_participants (game_id, player_id, status) values
    ('f0000000-0000-0000-0000-000000000014', 'e0000000-0000-0000-0000-000000000001', 'attended');
  assert not ('f0000000-0000-0000-0000-000000000014'::uuid in (select claim_rating_invites()));
end $$;

\echo '  rating nudge: next day from 10:00, only after the invite'
do $$ declare ids uuid[]; begin
  assert cardinality(array(select claim_rating_nudges())) = 0, 'not within 2 h of the invite';
  -- invites went out on the evening of yesterday's game (a nudge waits for the day after the invite)
  update games set rating_invite_sent_at = ((bishkek_today() - 1) + time '23:00') at time zone 'Asia/Bishkek'
    where rating_invite_sent_at is not null;
  ids := array(select claim_rating_nudges());
  -- yesterday's invited games are due between 10:00 and 22:00 Bishkek; else none
  if (now() at time zone 'Asia/Bishkek')::time between '10:00' and '22:00' then
    assert 'f0000000-0000-0000-0000-000000000010'::uuid = any(ids), ids::text;
  else
    assert cardinality(ids) = 0, ids::text;
  end if;
  assert not ('f0000000-0000-0000-0000-000000000012'::uuid = any(ids)), 'not invited → no nudge';
  assert cardinality(array(select claim_rating_nudges())) = 0, 'claimed once';
end $$;

\echo '  public player: monthly rating history by game date, cancelled games ignored'
insert into games (id, game_date, start_time, status) values
  ('f0000000-0000-0000-0000-000000000020', bishkek_today() - 40, '20:00', 'planned'),
  ('f0000000-0000-0000-0000-000000000021', bishkek_today() - 41, '20:00', 'cancelled');
create or replace function pg_temp.rate(sub uuid, g uuid, rater uuid, ratee uuid, v int) returns void language sql as $$
  insert into rating_submissions (id, game_id, rater_id) values (sub, g, rater) on conflict do nothing;
  insert into player_ratings (submission_id, game_id, ratee_id, skill_power, skill_speed, skill_jumping,
    skill_technique, skill_stamina, skill_intelligence, skill_serve, skill_block, skill_set, skill_attack, skill_reception)
  values (sub, g, ratee, v, v, v, v, v, v, v, v, v, v, v);
$$;
-- Аня: 3 ratings in month A, 1 in month B (dropped: < 3), 1 in a cancelled game.
select pg_temp.rate('a1000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000020', 'e0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000001', 6);
select pg_temp.rate('a1000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-000000000020', 'e0000000-0000-0000-0000-000000000003', 'e0000000-0000-0000-0000-000000000001', 7);
select pg_temp.rate('a1000000-0000-0000-0000-000000000005', 'f0000000-0000-0000-0000-000000000020', 'e0000000-0000-0000-0000-000000000004', 'e0000000-0000-0000-0000-000000000001', 8);
select pg_temp.rate('a1000000-0000-0000-0000-000000000003', 'f0000000-0000-0000-0000-000000000010', 'e0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000001', 9);
select pg_temp.rate('a1000000-0000-0000-0000-000000000004', 'f0000000-0000-0000-0000-000000000021', 'e0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000001', 1);
-- Вика: one rating only → «мало оценок» → no history at all.
select pg_temp.rate('a1000000-0000-0000-0000-000000000003', 'f0000000-0000-0000-0000-000000000010', 'e0000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000003', 5);
do $$ declare h json := get_public_player('e0000000-0000-0000-0000-000000000001')->'history'; begin
  assert json_array_length(h) = 1, 'months with < 3 ratings are hidden: ' || h::text;
  assert h->0->>'month' = to_char(bishkek_today() - 40, 'YYYY-MM'), h::text;
  assert (h->0->>'rating')::numeric = 7 and (h->0->>'count')::int = 3, h::text;
  assert h::text !~ 'rater|e0000000-0000-0000-0000-000000000002', 'no raters exposed';
  assert json_array_length(get_public_player('e0000000-0000-0000-0000-000000000003')->'history') = 0,
    'no history while «мало оценок»';
end $$;

\echo '  helpers: only service_role may call bot functions'
set role authenticated;
select pg_temp.expect_error($q$select telegram_rsvp('f0000000-0000-0000-0000-000000000001', null, 'anya', null, true)$q$, 'permission denied');
select pg_temp.expect_error('select claim_rating_invites()', 'permission denied');
select pg_temp.expect_error('select claim_rating_nudges()', 'permission denied');
reset role;
set role anon;
select pg_temp.expect_error('select claim_rating_invites()', 'permission denied');
reset role;

do $$ begin
  assert (select bool_and(array_to_string(proconfig, ',') like '%pg_temp%') from pg_proc
    where proname in ('telegram_rsvp', 'claim_rating_invites', 'claim_rating_nudges', 'release_rating_claim', 'get_public_game', 'get_public_player')
      and pronamespace = 'public'::regnamespace), 'pg_temp in search_path';
end $$;
rollback;
