-- Tests for 20261221000000_public_app.sql
\set QUIET on
begin;

-- Today: game T (venue, 4 going, a playing round 18:15, a finished round),
-- game C (cancelled, today). Yesterday onwards: 22 past games.
insert into venues (id, name) values ('e8000000-0000-0000-0000-000000000001', 'СК «Динамо»');
insert into players (id, full_name, phone) values
  ('a8100000-0000-0000-0000-000000000001', 'Аня', '+996555000001'),
  ('a8100000-0000-0000-0000-000000000002', 'Бек', null),
  ('a8100000-0000-0000-0000-000000000003', 'Вика', null),
  ('a8100000-0000-0000-0000-000000000004', 'Гуля', null),
  ('a8100000-0000-0000-0000-000000000005', 'Дима', null),
  ('a8100000-0000-0000-0000-000000000006', 'Ержан', null);
insert into games (id, game_date, start_time, end_time, status, venue_id, max_players) values
  ('b8100000-0000-0000-0000-000000000001', bishkek_today(), '20:00', '22:00', 'planned',
    'e8000000-0000-0000-0000-000000000001', 14),
  ('b8100000-0000-0000-0000-000000000002', bishkek_today(), '18:00', '20:00', 'cancelled', null, null);
insert into games (game_date, start_time, status)
  select bishkek_today() - n, '20:00', 'completed' from generate_series(1, 22) n;
insert into game_participants (game_id, player_id, status) values
  ('b8100000-0000-0000-0000-000000000001', 'a8100000-0000-0000-0000-000000000001', 'attended'),
  ('b8100000-0000-0000-0000-000000000001', 'a8100000-0000-0000-0000-000000000002', 'confirmed'),
  ('b8100000-0000-0000-0000-000000000001', 'a8100000-0000-0000-0000-000000000003', 'confirmed'),
  ('b8100000-0000-0000-0000-000000000001', 'a8100000-0000-0000-0000-000000000004', 'confirmed'),
  ('b8100000-0000-0000-0000-000000000001', 'a8100000-0000-0000-0000-000000000005', 'waitlist'),
  ('b8100000-0000-0000-0000-000000000001', 'a8100000-0000-0000-0000-000000000006', 'cancelled');
insert into game_teams (id, game_id, name, color, sort_order) values
  ('c8100000-0000-0000-0000-000000000001', 'b8100000-0000-0000-0000-000000000001', 'Синие', 'blue', 0),
  ('c8100000-0000-0000-0000-000000000002', 'b8100000-0000-0000-0000-000000000001', 'Белые', 'amber', 1);
-- Бек is in Синие but not marked «пришёл».
insert into game_team_members (team_id, player_id) values
  ('c8100000-0000-0000-0000-000000000001', 'a8100000-0000-0000-0000-000000000001'),
  ('c8100000-0000-0000-0000-000000000001', 'a8100000-0000-0000-0000-000000000002');
insert into game_rounds (game_id, team_a_id, team_b_id, score_a, score_b, status, started_at, finished_at) values
  ('b8100000-0000-0000-0000-000000000001', 'c8100000-0000-0000-0000-000000000001',
    'c8100000-0000-0000-0000-000000000002', 25, 21, 'finished', now() - interval '1 hour', now() - interval '40 minutes'),
  ('b8100000-0000-0000-0000-000000000001', 'c8100000-0000-0000-0000-000000000001',
    'c8100000-0000-0000-0000-000000000002', 18, 15, 'playing', now() - interval '10 minutes', null);

-- A round left «playing» on a game three days ago (nobody pressed «Завершить»).
insert into games (id, game_date, start_time, status) values
  ('b8100000-0000-0000-0000-000000000003', bishkek_today() - 3, '20:00', 'completed');
insert into game_teams (id, game_id, name, color, sort_order) values
  ('c8100000-0000-0000-0000-000000000003', 'b8100000-0000-0000-0000-000000000003', 'A', 'blue', 0),
  ('c8100000-0000-0000-0000-000000000004', 'b8100000-0000-0000-0000-000000000003', 'B', 'red', 1);
insert into game_rounds (game_id, team_a_id, team_b_id, score_a, score_b, status) values
  ('b8100000-0000-0000-0000-000000000003', 'c8100000-0000-0000-0000-000000000003',
    'c8100000-0000-0000-0000-000000000004', 0, 0, 'playing');

set role anon;

\echo '  public app: games list splits by Bishkek date, past keeps the last 20'
do $$
declare
  v jsonb := get_public_games()::jsonb;
  t jsonb;
begin
  select c into t from jsonb_array_elements(v->'upcoming') c where c->>'id' = 'b8100000-0000-0000-0000-000000000001';
  assert t is not null, 'today''s game is upcoming';
  assert exists (select 1 from jsonb_array_elements(v->'upcoming') c
    where c->>'id' = 'b8100000-0000-0000-0000-000000000002' and c->>'status' = 'cancelled'), 'cancelled shown with status';
  assert jsonb_array_length(v->'past') = 20, 'past is limited to 20';
  assert (v->'past'->0->>'game_date')::date = (now() at time zone 'Asia/Bishkek')::date - 1, 'freshest past game first';
  assert not exists (select 1 from jsonb_array_elements(v->'past') c where (c->>'game_date')::date >= (now() at time zone 'Asia/Bishkek')::date),
    'no today in past';

  assert (t->>'going')::int = 4, 'going: 1 attended + 3 confirmed, not waitlist or cancelled';
  assert (t->>'max_players')::int = 14, 'limit';
  assert t->>'venue_name' = 'СК «Динамо»', 'venue';
  assert t->'playing' = '{"team_a":"Синие","team_b":"Белые","score_a":18,"score_b":15}'::jsonb, t->>'playing';
  assert (select c->'playing' from jsonb_array_elements(v->'upcoming') c
    where c->>'id' = 'b8100000-0000-0000-0000-000000000002') = 'null'::jsonb, 'no round → null';

  assert v::text not like '%phone%' and v::text not like '%+996%'
    and v::text not like '%telegram_user_id%' and v::text not like '%token%', 'no private fields';
end $$;

\echo '  public app: a round forgotten «playing» on an old game is not live any more'
do $$
declare
  v jsonb := get_public_games()::jsonb;
  g jsonb := get_public_game('b8100000-0000-0000-0000-000000000003')::jsonb;
begin
  assert (select c->'playing' from jsonb_array_elements(v->'past') c
    where c->>'id' = 'b8100000-0000-0000-0000-000000000003') = 'null'::jsonb, 'old game card: no «идёт партия»';
  assert not exists (select 1 from jsonb_array_elements(g->'rounds') r where r->>'status' = 'playing'),
    'old game page: no live round';
end $$;

\echo '  public app: game page has teams of «пришёл», rounds and the rating window'
do $$
declare v jsonb := get_public_game('b8100000-0000-0000-0000-000000000001')::jsonb;
begin
  assert jsonb_array_length(v->'teams') = 2, 'two teams';
  assert v->'teams'->0->>'name' = 'Синие', 'sort order';
  assert v->'teams'->0->'players' = '[{"full_name":"Аня"}]'::jsonb, 'only «пришёл»: ' || (v->'teams'->0->>'players');
  assert v->'teams'->1->'players' = '[]'::jsonb, 'empty team';
  assert jsonb_array_length(v->'rounds') = 2, 'both rounds';
  assert v->'rounds'->0->>'status' = 'finished' and v->'rounds'->1->>'status' = 'playing', 'by start time';
  assert (v->'rounds'->1->>'score_a')::int = 18, 'live score';
  assert (v->>'rating_open')::boolean, 'rating open on game day';
  assert jsonb_array_length(v->'players') = 4 and jsonb_array_length(v->'reserve') = 1, 'old fields kept';
  assert not (get_public_game('b8100000-0000-0000-0000-000000000002')::jsonb->>'rating_open')::boolean,
    'cancelled: rating closed';
end $$;

reset role;

\echo '  public app: game_participants.team_id is gone and nothing refers to it'
do $$ begin
  assert not exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'game_participants' and column_name = 'team_id'), 'column dropped';
  assert not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and pg_get_functiondef(p.oid) ~* '(gp|game_participants)\.team_id'),
    'no function reads game_participants.team_id';
end $$;

\echo '  public app: create_teams and merge_players still work'
-- The test DB lacks Supabase's default table grants (prod has them).
grant select, insert, update, delete on game_teams to authenticated;
set role authenticated;
set request.jwt.claim.sub = 'a1000000-0000-0000-0000-000000000001';
select count(*) from create_teams('b8100000-0000-0000-0000-000000000001',
  '[{"name":"Новые","color":"red","sort_order":5,"member_ids":["a8100000-0000-0000-0000-000000000003"]}]'::jsonb);
reset role;
select merge_players('a8100000-0000-0000-0000-000000000003', 'a8100000-0000-0000-0000-000000000004');
do $$ begin
  assert exists (select 1 from game_team_members m join game_teams t on t.id = m.team_id
    where t.name = 'Новые' and m.player_id = 'a8100000-0000-0000-0000-000000000004'), 'membership moved by merge';
end $$;

rollback;
