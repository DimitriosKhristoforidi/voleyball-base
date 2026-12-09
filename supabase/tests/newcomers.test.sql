-- Tests for 20261213000000_telegram_newcomers.sql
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

insert into players (id, full_name, telegram_username) values
  ('e1000000-0000-0000-0000-000000000001', 'Аня', 'anya'),
  ('e1000000-0000-0000-0000-000000000002', 'Боря', null);
insert into games (id, game_date, start_time, end_time, status, max_players) values
  ('f1000000-0000-0000-0000-000000000001', bishkek_today() + 1, '20:00', '22:00', 'planned', 2),
  ('f1000000-0000-0000-0000-000000000002', bishkek_today() + 2, '20:00', '22:00', 'planned', null);

\echo '  newcomer: «Иду» creates the player and signs them up'
do $$ declare r json; p players%rowtype; begin
  r := telegram_rsvp('f1000000-0000-0000-0000-000000000001', 777, '@NewGuy', 'Тимур Новый', true);
  assert r->>'result' = 'joined' and (r->>'created')::boolean, r::text;
  select * into p from players where telegram_user_id = 777;
  assert p.full_name = 'Тимур Новый' and p.telegram_username = 'NewGuy' and p.pending_review and p.is_active, row_to_json(p)::text;
  assert exists (select 1 from game_participants where player_id = p.id and status = 'confirmed' and is_billable);
  -- second tap: recognised by id, nothing new
  r := telegram_rsvp('f1000000-0000-0000-0000-000000000001', 777, 'newguy', 'Тимур Новый', true);
  assert r->>'result' = 'already' and (select count(*) from players where telegram_user_id = 777) = 1, r::text;
end $$;

\echo '  newcomer without a @nick; full game → reserve'
do $$ declare r json; begin
  perform telegram_rsvp('f1000000-0000-0000-0000-000000000001', null, 'anya', null, true);  -- 2/2 now
  r := telegram_rsvp('f1000000-0000-0000-0000-000000000001', 888, null, 'Без Ника', true);
  assert r->>'result' = 'waitlist' and (r->>'created')::boolean, r::text;
  assert (select telegram_username is null and pending_review from players where telegram_user_id = 888);
end $$;

\echo '  nick match remembers the Telegram id; later found by id after a nick change'
do $$ declare r json; begin
  r := telegram_rsvp('f1000000-0000-0000-0000-000000000002', 111, 'Anya', 'Anna', true);
  assert r->>'result' = 'joined' and not (r->>'created')::boolean, r::text;
  assert (select telegram_user_id from players where id = 'e1000000-0000-0000-0000-000000000001') = 111;
  r := telegram_rsvp('f1000000-0000-0000-0000-000000000002', 111, 'anya_new', 'Anna', false);
  assert r->>'result' = 'left', r::text;
  assert (select count(*) from players where full_name = 'Anna') = 0, 'no duplicate';
end $$;

\echo '  a nick already linked to another Telegram account is a different person'
do $$ declare r json; begin
  r := telegram_rsvp('f1000000-0000-0000-0000-000000000002', 222, 'anya', 'Другая Аня', true);
  assert (r->>'created')::boolean, r::text;
end $$;

\echo '  «Не иду» from a stranger creates nobody; inactive player who signs up is active again'
do $$ declare r json; begin
  r := telegram_rsvp('f1000000-0000-0000-0000-000000000002', 999, 'stranger', 'Чужой', false);
  assert r->>'result' = 'not_found' and not exists (select 1 from players where telegram_user_id = 999), r::text;
  update players set is_active = false, telegram_user_id = 333 where id = 'e1000000-0000-0000-0000-000000000002';
  r := telegram_rsvp('f1000000-0000-0000-0000-000000000002', 333, null, 'Боря', true);
  assert r->>'result' = 'joined' and (select is_active from players where id = 'e1000000-0000-0000-0000-000000000002'), r::text;
end $$;

\echo '  merge: games, ratings and Telegram link move to the existing card'
do $$ declare dup uuid; anya uuid := 'e1000000-0000-0000-0000-000000000001'; borya uuid := 'e1000000-0000-0000-0000-000000000002'; begin
  select id into dup from players where telegram_user_id = 777;
  -- dup and Аня both in game 1 → Аня's row wins; dup alone in game 2 would move
  insert into game_participants (game_id, player_id, status) values ('f1000000-0000-0000-0000-000000000002', dup, 'confirmed');
  delete from game_participants where game_id = 'f1000000-0000-0000-0000-000000000002' and player_id = anya;
  -- ratings: Боря rated dup; dup rated Аня (would become self-rating → dropped) and Боря
  insert into rating_submissions (id, game_id, rater_id) values
    ('a2000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', borya),
    ('a2000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', dup);
  insert into player_ratings (submission_id, game_id, ratee_id, skill_power, skill_speed, skill_jumping,
    skill_technique, skill_stamina, skill_intelligence, skill_serve, skill_block, skill_set, skill_attack, skill_reception) values
    ('a2000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001', dup, 7,7,7,7,7,7,7,7,7,7,7),
    ('a2000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', anya, 8,8,8,8,8,8,8,8,8,8,8),
    ('a2000000-0000-0000-0000-000000000002', 'f1000000-0000-0000-0000-000000000001', borya, 6,6,6,6,6,6,6,6,6,6,6);
  update players set telegram_user_id = null where id = anya;

  perform merge_players(dup, anya);

  assert not exists (select 1 from players where id = dup);
  assert (select telegram_user_id from players where id = anya) = 777;
  assert not (select pending_review from players where id = anya);
  assert (select count(*) from game_participants where game_id = 'f1000000-0000-0000-0000-000000000001' and player_id = anya) = 1;
  assert exists (select 1 from game_participants where game_id = 'f1000000-0000-0000-0000-000000000002' and player_id = anya and status = 'confirmed');
  assert exists (select 1 from player_ratings where submission_id = 'a2000000-0000-0000-0000-000000000001' and ratee_id = anya), 'received rating moved';
  assert (select rater_id from rating_submissions where id = 'a2000000-0000-0000-0000-000000000002') = anya, 'submission moved';
  assert not exists (select 1 from player_ratings where submission_id = 'a2000000-0000-0000-0000-000000000002' and ratee_id = anya), 'no self-rating';
  assert exists (select 1 from player_ratings where submission_id = 'a2000000-0000-0000-0000-000000000002' and ratee_id = borya);
end $$;
select pg_temp.expect_error($q$select merge_players('e1000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001')$q$, 'itself');

\echo '  permissions: merge for admins only, rsvp for the bot only'
set role anon;
select pg_temp.expect_error($q$select merge_players('e1000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000002')$q$, 'permission denied');
reset role;
set role authenticated;
select pg_temp.expect_error($q$select telegram_rsvp('f1000000-0000-0000-0000-000000000001', 1, 'x', 'x', true)$q$, 'permission denied');
reset role;

rollback;
