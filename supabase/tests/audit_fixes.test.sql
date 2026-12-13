-- Tests for 20261222000000_audit_fixes.sql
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

-- P1, P2 going; W1, W2 in the reserve (W1 first).
insert into players (id, full_name, telegram_username) values
  ('9a000000-0000-0000-0000-000000000001', 'П1', 'p1'),
  ('9a000000-0000-0000-0000-000000000002', 'П2', 'p2'),
  ('9a000000-0000-0000-0000-000000000003', 'Резерв1', 'w1'),
  ('9a000000-0000-0000-0000-000000000004', 'Резерв2', 'w2');
insert into games (id, game_date, start_time, end_time, status, max_players) values
  ('9b000000-0000-0000-0000-000000000001', bishkek_today() + 1, '20:00', '22:00', 'planned', 2),
  ('9b000000-0000-0000-0000-000000000002', bishkek_today() + 1, '20:00', '22:00', 'planned', 2),
  ('9b000000-0000-0000-0000-000000000003', bishkek_today() + 1, '20:00', '22:00', 'planned', null);
insert into game_participants (game_id, player_id, status, is_billable, waitlisted_at)
  select g, p, s::participant_status, s <> 'waitlist', w
  from (values
    ('9a000000-0000-0000-0000-000000000001'::uuid, 'confirmed', null::timestamptz),
    ('9a000000-0000-0000-0000-000000000002'::uuid, 'confirmed', null),
    ('9a000000-0000-0000-0000-000000000003'::uuid, 'waitlist', now() - interval '2 hours'),
    ('9a000000-0000-0000-0000-000000000004'::uuid, 'waitlist', now() - interval '1 hour')
  ) v(p, s, w)
  cross join (values ('9b000000-0000-0000-0000-000000000001'::uuid), ('9b000000-0000-0000-0000-000000000002'::uuid),
    ('9b000000-0000-0000-0000-000000000003'::uuid)) gg(g);

-- These rsvp checks raise the limit by hand to free places; the limit trigger
-- (20261223000000_waitlist_on_limit.sql) would move the reserve itself.
alter table games disable trigger games_promote_waitlist;

\echo '  rsvp: a newcomer does not jump the reserve; free places go to the reserve in order'
do $$ declare r json; g uuid := '9b000000-0000-0000-0000-000000000001'; begin
  update games set max_players = 3 where id = g;  -- one place free, two in the reserve
  r := telegram_rsvp(g, 5551, 'fresh', 'Новичок', true);
  assert r->>'result' = 'waitlist' and (r->>'position')::int = 2 and (r->>'created')::boolean, r::text;
  assert r->>'promoted_name' = 'Резерв1' and r->>'promoted_username' = 'w1', r::text;
  assert pg_temp.st(g, '9a000000-0000-0000-0000-000000000003') = 'confirmed';
  assert pg_temp.st(g, '9a000000-0000-0000-0000-000000000004') = 'waitlist';
  -- two more places: W2 presses «Иду» and both W2 and the newcomer move up in order
  update games set max_players = 5 where id = g;
  r := telegram_rsvp(g, null, 'w2', null, true);
  assert r->>'result' = 'joined' and r->>'promoted_name' = 'Новичок', r::text;
  assert not exists (select 1 from game_participants where game_id = g and status = 'waitlist');
  -- reserve empty and a place free → straight in
  update games set max_players = 6 where id = g;
  r := telegram_rsvp(g, 5552, 'fresh2', 'Новичок2', true);
  assert r->>'result' = 'joined' and r->>'promoted_name' is null, r::text;
end $$;

\echo '  rsvp: «Иду» from the reserve moves the first in line, not the presser'
do $$ declare r json; g uuid := '9b000000-0000-0000-0000-000000000002'; begin
  update games set max_players = 3 where id = g;
  r := telegram_rsvp(g, null, 'w2', null, true);
  assert r->>'result' = 'already' and (r->>'position')::int = 1, r::text;
  assert r->>'promoted_name' = 'Резерв1', r::text;
  assert pg_temp.st(g, '9a000000-0000-0000-0000-000000000003') = 'confirmed';
  assert pg_temp.st(g, '9a000000-0000-0000-0000-000000000004') = 'waitlist';
  -- full again: nothing moves
  r := telegram_rsvp(g, null, 'w2', null, true);
  assert r->>'result' = 'already' and (r->>'position')::int = 1 and r->>'promoted_name' is null, r::text;
end $$;

alter table games enable trigger games_promote_waitlist;

\echo '  rsvp: «Не иду» with no limit moves the whole reserve; the first is announced'
do $$ declare r json; g uuid := '9b000000-0000-0000-0000-000000000003'; begin
  r := telegram_rsvp(g, null, 'p1', null, false);
  assert r->>'result' = 'left' and r->>'promoted_name' = 'Резерв1' and r->>'promoted_username' = 'w1', r::text;
  assert pg_temp.st(g, '9a000000-0000-0000-0000-000000000003') = 'confirmed';
  assert pg_temp.st(g, '9a000000-0000-0000-0000-000000000004') = 'confirmed';
  assert (select is_billable from game_participants where game_id = g and player_id = '9a000000-0000-0000-0000-000000000004');
end $$;

\echo '  rsvp/receipts: an inactive card is found by nick (active ones first)'
insert into players (id, full_name, telegram_username, is_active, created_at) values
  ('9a000000-0000-0000-0000-000000000011', 'Спящий', 'sleepy', false, now()),
  ('9a000000-0000-0000-0000-000000000012', 'Старый близнец', 'twin', false, now() - interval '1 day'),
  ('9a000000-0000-0000-0000-000000000013', 'Новый близнец', 'twin', true, now()),
  ('9a000000-0000-0000-0000-000000000014', 'Платил давно', 'payer', false, now());
do $$ declare r json; g uuid := '9b000000-0000-0000-0000-000000000003'; begin
  r := telegram_rsvp(g, 6661, '@Sleepy', 'Спящий', true);
  assert r->>'result' = 'joined' and not (r->>'created')::boolean, r::text;
  assert (select is_active and telegram_user_id = 6661 from players where id = '9a000000-0000-0000-0000-000000000011'),
    'reactivated and linked';
  assert (select count(*) from players where telegram_username = 'sleepy') = 1, 'no duplicate';
  r := telegram_rsvp(g, 6662, 'twin', 'Близнец', true);
  assert pg_temp.st(g, '9a000000-0000-0000-0000-000000000013') = 'confirmed', 'active card wins: ' || r::text;
  assert pg_temp.st(g, '9a000000-0000-0000-0000-000000000012') is null;
  -- receipts: found, not reactivated
  assert receipt_player(6663, 'payer') = '9a000000-0000-0000-0000-000000000014';
  assert (select not is_active and telegram_user_id = 6663 from players where id = '9a000000-0000-0000-0000-000000000014');
  assert receipt_player(6663, null) = '9a000000-0000-0000-0000-000000000014', 'inactive by id';
end $$;

\echo '  merge: receipts move to the kept player, deleted participant rows are remapped'
insert into players (id, full_name) values
  ('9a000000-0000-0000-0000-000000000021', 'Основной'),
  ('9a000000-0000-0000-0000-000000000022', 'Дубль');
insert into games (id, game_date, start_time, status) values
  ('9b000000-0000-0000-0000-000000000021', bishkek_today() - 3, '20:00', 'completed'),
  ('9b000000-0000-0000-0000-000000000022', bishkek_today() - 2, '20:00', 'completed');
insert into game_participants (id, game_id, player_id, status) values
  ('9c000000-0000-0000-0000-000000000021', '9b000000-0000-0000-0000-000000000021', '9a000000-0000-0000-0000-000000000021', 'attended'),
  ('9c000000-0000-0000-0000-000000000022', '9b000000-0000-0000-0000-000000000021', '9a000000-0000-0000-0000-000000000022', 'attended'),
  ('9c000000-0000-0000-0000-000000000023', '9b000000-0000-0000-0000-000000000022', '9a000000-0000-0000-0000-000000000022', 'attended');
insert into payment_receipts (id, player_id, telegram_chat_id, telegram_message_id, file_id, file_unique_id, status, participant_ids) values
  ('9d000000-0000-0000-0000-000000000001', '9a000000-0000-0000-0000-000000000022', 1, 9001, 'f1', 'u1', 'auto_paid',
    array['9c000000-0000-0000-0000-000000000022', '9c000000-0000-0000-0000-000000000023']::uuid[]),
  ('9d000000-0000-0000-0000-000000000002', '9a000000-0000-0000-0000-000000000021', 1, 9002, 'f2', 'u2', 'resolved',
    array['9c000000-0000-0000-0000-000000000021', '9c000000-0000-0000-0000-000000000022']::uuid[]),
  ('9d000000-0000-0000-0000-000000000003', null, 1, 9003, 'f3', 'u3', 'needs_review', '{}');
do $$ begin
  perform merge_players('9a000000-0000-0000-0000-000000000022', '9a000000-0000-0000-0000-000000000021');
  assert (select player_id from payment_receipts where id = '9d000000-0000-0000-0000-000000000001')
    = '9a000000-0000-0000-0000-000000000021', 'receipt owner moved';
  assert (select participant_ids from payment_receipts where id = '9d000000-0000-0000-0000-000000000001')
    = array['9c000000-0000-0000-0000-000000000021', '9c000000-0000-0000-0000-000000000023']::uuid[],
    (select participant_ids::text from payment_receipts where id = '9d000000-0000-0000-0000-000000000001');
  assert (select participant_ids from payment_receipts where id = '9d000000-0000-0000-0000-000000000002')
    = array['9c000000-0000-0000-0000-000000000021']::uuid[], 'no duplicates after remap';
  assert (select participant_ids = '{}' and player_id is null from payment_receipts where id = '9d000000-0000-0000-0000-000000000003');
end $$;

-- Rounds: X with Y (confirmed) and Z (Telegram newcomer, pending) in team A, 5 won rounds yesterday,
-- one finished round in a future game (not counted), one 91 days ago (not counted).
insert into players (id, full_name, pending_review) values
  ('9a000000-0000-0000-0000-000000000031', 'Икс', false),
  ('9a000000-0000-0000-0000-000000000032', 'Игрек', false),
  ('9a000000-0000-0000-0000-000000000033', 'Зет новичок', true),
  ('9a000000-0000-0000-0000-000000000034', 'Соперник', false);
insert into games (id, game_date, start_time, status) values
  ('9b000000-0000-0000-0000-000000000031', bishkek_today() - 1, '20:00', 'completed'),
  ('9b000000-0000-0000-0000-000000000032', bishkek_today() + 1, '20:00', 'planned'),
  ('9b000000-0000-0000-0000-000000000033', bishkek_today() - 91, '20:00', 'completed'),
  ('9b000000-0000-0000-0000-000000000034', bishkek_today() + 1, '20:00', 'cancelled');
insert into game_teams (id, game_id, name) values
  ('9e000000-0000-0000-0000-000000000031', '9b000000-0000-0000-0000-000000000031', 'A'),
  ('9e000000-0000-0000-0000-000000000032', '9b000000-0000-0000-0000-000000000031', 'B'),
  ('9e000000-0000-0000-0000-000000000033', '9b000000-0000-0000-0000-000000000032', 'A'),
  ('9e000000-0000-0000-0000-000000000034', '9b000000-0000-0000-0000-000000000032', 'B'),
  ('9e000000-0000-0000-0000-000000000035', '9b000000-0000-0000-0000-000000000033', 'A'),
  ('9e000000-0000-0000-0000-000000000036', '9b000000-0000-0000-0000-000000000033', 'B'),
  ('9e000000-0000-0000-0000-000000000037', '9b000000-0000-0000-0000-000000000034', 'A'),
  ('9e000000-0000-0000-0000-000000000038', '9b000000-0000-0000-0000-000000000034', 'B');
insert into game_rounds (id, game_id, team_a_id, team_b_id, score_a, score_b, status, finished_at)
  select ('9f000000-0000-0000-0000-00000000000' || n)::uuid, '9b000000-0000-0000-0000-000000000031',
    '9e000000-0000-0000-0000-000000000031', '9e000000-0000-0000-0000-000000000032', 25, 20, 'finished', now()
  from generate_series(1, 5) n;
insert into game_rounds (id, game_id, team_a_id, team_b_id, score_a, score_b, status, finished_at) values
  ('9f000000-0000-0000-0000-000000000006', '9b000000-0000-0000-0000-000000000032',
    '9e000000-0000-0000-0000-000000000033', '9e000000-0000-0000-0000-000000000034', 25, 20, 'finished', now()),
  ('9f000000-0000-0000-0000-000000000007', '9b000000-0000-0000-0000-000000000033',
    '9e000000-0000-0000-0000-000000000035', '9e000000-0000-0000-0000-000000000036', 25, 20, 'finished', now());
insert into game_round_players (round_id, player_id, team_id)
  select ('9f000000-0000-0000-0000-00000000000' || n)::uuid, p::uuid, '9e000000-0000-0000-0000-000000000031'
  from generate_series(1, 5) n,
    unnest(array['9a000000-0000-0000-0000-000000000031', '9a000000-0000-0000-0000-000000000032',
      '9a000000-0000-0000-0000-000000000033']) p;
insert into game_round_players (round_id, player_id, team_id) values
  ('9f000000-0000-0000-0000-000000000006', '9a000000-0000-0000-0000-000000000031', '9e000000-0000-0000-0000-000000000033'),
  ('9f000000-0000-0000-0000-000000000007', '9a000000-0000-0000-0000-000000000031', '9e000000-0000-0000-0000-000000000035');

\echo '  public player: rounds only from today − 90 to today; partners without pending newcomers'
do $$ declare j json := get_public_player('9a000000-0000-0000-0000-000000000031'); begin
  assert (j->'rounds'->>'played')::int = 5 and (j->'rounds'->>'won')::int = 5, j->>'rounds';
  assert json_array_length(j->'rounds'->'partners') = 1
     and j->'rounds'->'partners'->0->>'full_name' = 'Игрек', j->>'rounds';
end $$;

\echo '  start_round: a cancelled game has no rounds'
select pg_temp.expect_error($q$select start_round('9b000000-0000-0000-0000-000000000034',
  '9e000000-0000-0000-0000-000000000037', '9e000000-0000-0000-0000-000000000038')$q$, 'game cancelled');

\echo '  public stats: no pending newcomers in the list or the group average'
-- Игрек rated 2, Зет (pending) rated 10, three raters each, in yesterday's game.
insert into rating_submissions (id, game_id, rater_id)
  select ('9a100000-0000-0000-0000-00000000000' || n)::uuid, '9b000000-0000-0000-0000-000000000031', p::uuid
  from (values (1, '9a000000-0000-0000-0000-000000000031'), (2, '9a000000-0000-0000-0000-000000000034'),
    (3, '9a000000-0000-0000-0000-000000000021')) v(n, p);
insert into player_ratings (submission_id, game_id, ratee_id, skill_power, skill_speed, skill_jumping,
    skill_technique, skill_stamina, skill_intelligence, skill_serve, skill_block, skill_set, skill_attack, skill_reception)
  select ('9a100000-0000-0000-0000-00000000000' || n)::uuid, '9b000000-0000-0000-0000-000000000031', r::uuid,
    v, v, v, v, v, v, v, v, v, v, v
  from generate_series(1, 3) n,
    (values ('9a000000-0000-0000-0000-000000000032', 2), ('9a000000-0000-0000-0000-000000000033', 10)) x(r, v);
do $$ declare j json := get_public_stats(); begin
  assert not exists (select 1 from json_array_elements(j->'players') p where p->>'full_name' = 'Зет новичок'), 'pending hidden';
  assert exists (select 1 from json_array_elements(j->'players') p where p->>'full_name' = 'Игрек');
  assert (j->'group_avg'->>'skill_power')::numeric = 2.0, j->>'group_avg';
  -- their own page still opens; the rating session still lists them (they came)
  assert get_public_player('9a000000-0000-0000-0000-000000000033') is not null;
  insert into game_participants (game_id, player_id, status) values
    ('9b000000-0000-0000-0000-000000000031', '9a000000-0000-0000-0000-000000000033', 'attended');
  assert exists (select 1 from json_array_elements(get_rating_session('9b000000-0000-0000-0000-000000000031')->'players') p
    where p->>'full_name' = 'Зет новичок'), 'rating session unchanged';
  -- confirmed by the admin → counted
  update players set pending_review = false where id = '9a000000-0000-0000-0000-000000000033';
  assert (get_public_stats()->'group_avg'->>'skill_power')::numeric = 6.0;
end $$;

\echo '  rating invite: only 10:00–22:00 Bishkek; a postponed invite gets no nudge the same day'
insert into games (id, game_date, start_time, end_time, status, rating_invite_sent_at) values
  ('9b000000-0000-0000-0000-000000000041', bishkek_today() - 1, '18:00', '20:00', 'completed', null),
  -- invite went out this morning (postponed from the night) → nudge waits for tomorrow
  ('9b000000-0000-0000-0000-000000000042', bishkek_today() - 1, '18:00', '20:00', 'completed',
    (bishkek_today() + time '00:00') at time zone 'Asia/Bishkek'),
  -- invite went out yesterday at noon → nudge is due today (daytime)
  ('9b000000-0000-0000-0000-000000000043', bishkek_today() - 2, '23:00', '01:00', 'completed',
    ((bishkek_today() - 1) + time '12:00') at time zone 'Asia/Bishkek');
insert into game_participants (game_id, player_id, status) values
  ('9b000000-0000-0000-0000-000000000041', '9a000000-0000-0000-0000-000000000031', 'attended'),
  ('9b000000-0000-0000-0000-000000000042', '9a000000-0000-0000-0000-000000000031', 'attended'),
  ('9b000000-0000-0000-0000-000000000043', '9a000000-0000-0000-0000-000000000031', 'attended');
do $$ declare ids uuid[]; day boolean := (now() at time zone 'Asia/Bishkek')::time between '10:00' and '22:00'; begin
  ids := array(select claim_rating_invites());
  assert ('9b000000-0000-0000-0000-000000000041'::uuid = any(ids)) = day, ids::text;
  ids := array(select claim_rating_nudges());
  assert not ('9b000000-0000-0000-0000-000000000042'::uuid = any(ids)), 'no nudge on the day of a postponed invite';
  assert ('9b000000-0000-0000-0000-000000000043'::uuid = any(ids)) = day, ids::text;
end $$;

\echo '  helpers: stable, rsvp_closes_at and promote_waitlist closed to anon'
do $$ begin
  assert (select bool_and(provolatile = 's') from pg_proc
    where proname in ('game_end_at', 'rsvp_closes_at', 'board_link_open') and pronamespace = 'public'::regnamespace);
  assert not has_function_privilege('anon', 'public.rsvp_closes_at(date, time)', 'execute');
  assert not has_function_privilege('authenticated', 'public.promote_waitlist(uuid)', 'execute');
  assert not has_function_privilege('anon', 'public.promote_waitlist(uuid)', 'execute');
end $$;

rollback;
