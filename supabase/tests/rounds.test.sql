-- Tests for 20261217000000_game_rounds.sql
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

-- Players 1..7; game G (today) with teams T1, T2, T3.
insert into players (id, full_name) values
  ('a3000000-0000-0000-0000-000000000001', 'Аня'),
  ('a3000000-0000-0000-0000-000000000002', 'Бек'),
  ('a3000000-0000-0000-0000-000000000003', 'Вика'),
  ('a3000000-0000-0000-0000-000000000004', 'Дима'),
  ('a3000000-0000-0000-0000-000000000005', 'Женя'),
  ('a3000000-0000-0000-0000-000000000006', 'Зарина'),
  ('a3000000-0000-0000-0000-000000000007', 'Ильяс');
insert into games (id, game_date, start_time, end_time, status) values
  ('b3000000-0000-0000-0000-000000000001', bishkek_today(), '20:00', '22:00', 'planned'),
  ('b3000000-0000-0000-0000-000000000002', bishkek_today(), '20:00', '22:00', 'planned');
insert into game_teams (id, game_id, name, color, sort_order) values
  ('c3000000-0000-0000-0000-000000000001', 'b3000000-0000-0000-0000-000000000001', 'Синие', 'blue', 0),
  ('c3000000-0000-0000-0000-000000000002', 'b3000000-0000-0000-0000-000000000001', 'Красные', 'red', 1),
  ('c3000000-0000-0000-0000-000000000003', 'b3000000-0000-0000-0000-000000000001', 'Зелёные', 'green', 2),
  ('c3000000-0000-0000-0000-000000000009', 'b3000000-0000-0000-0000-000000000002', 'Чужие', 'blue', 0);
-- T1: Аня, Бек (confirmed, not here yet), Зарина (cancelled); T2: Вика, Дима; T3: Женя; Ильяс on the bench.
insert into game_participants (id, game_id, player_id, status) values
  ('d3000000-0000-0000-0000-000000000001', 'b3000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000001', 'attended'),
  ('d3000000-0000-0000-0000-000000000002', 'b3000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000002', 'confirmed'),
  ('d3000000-0000-0000-0000-000000000006', 'b3000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000006', 'cancelled'),
  ('d3000000-0000-0000-0000-000000000003', 'b3000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000003', 'attended'),
  ('d3000000-0000-0000-0000-000000000004', 'b3000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000004', 'attended'),
  ('d3000000-0000-0000-0000-000000000005', 'b3000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000005', 'attended'),
  ('d3000000-0000-0000-0000-000000000007', 'b3000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000007', 'attended');
insert into game_team_members (team_id, player_id) values
  ('c3000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000001'),
  ('c3000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000002'),
  ('c3000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000006'),
  ('c3000000-0000-0000-0000-000000000002', 'a3000000-0000-0000-0000-000000000003'),
  ('c3000000-0000-0000-0000-000000000002', 'a3000000-0000-0000-0000-000000000004'),
  ('c3000000-0000-0000-0000-000000000003', 'a3000000-0000-0000-0000-000000000005');

create temp table t_round (id uuid);
grant all on t_round to authenticated;

set role authenticated;
set request.jwt.claim.sub = 'a1000000-0000-0000-0000-000000000001';

\echo '  rounds: start_round opens one playing round per game'
insert into t_round select start_round('b3000000-0000-0000-0000-000000000001',
  'c3000000-0000-0000-0000-000000000001', 'c3000000-0000-0000-0000-000000000002');
do $$ begin
  assert (select status from game_rounds where id = (select id from t_round)) = 'playing', 'playing';
  assert (select count(*) from game_round_players) = 0, 'no snapshot while playing';
end $$;
select pg_temp.expect_error($q$select start_round('b3000000-0000-0000-0000-000000000001',
  'c3000000-0000-0000-0000-000000000002', 'c3000000-0000-0000-0000-000000000003')$q$, 'duplicate key');
select pg_temp.expect_error($q$select start_round('b3000000-0000-0000-0000-000000000002',
  'c3000000-0000-0000-0000-000000000009', 'c3000000-0000-0000-0000-000000000001')$q$, 'team not in game');

\echo '  rounds: scores must be 0-99 and not a draw'
select pg_temp.expect_error($q$select finish_round((select id from t_round), 25, 25)$q$, 'check');
select pg_temp.expect_error($q$select finish_round((select id from t_round), 100, 3)$q$, 'check');

\echo '  rounds: finish_round snapshots the going players of both teams'
select finish_round((select id from t_round), 25, 21);
do $$ begin
  assert (select status = 'finished' and score_a = 25 and score_b = 21 and finished_at is not null
    from game_rounds where id = (select id from t_round)), 'finished with score';
  assert (select array_agg(player_id::text order by player_id) from game_round_players) = array[
    'a3000000-0000-0000-0000-000000000001',
    'a3000000-0000-0000-0000-000000000003', 'a3000000-0000-0000-0000-000000000004'],
    'snapshot: only «пришёл» of T1 and T2 (no confirmed, no cancelled, no T3)';
  assert (select team_id from game_round_players where player_id = 'a3000000-0000-0000-0000-000000000003')
    = 'c3000000-0000-0000-0000-000000000002', 'team kept in snapshot';
end $$;

\echo '  rounds: fixing the score keeps the snapshot'
reset role;
delete from game_team_members where player_id = 'a3000000-0000-0000-0000-000000000001'
  and team_id = 'c3000000-0000-0000-0000-000000000001';
insert into game_team_members values ('c3000000-0000-0000-0000-000000000003', 'a3000000-0000-0000-0000-000000000001');
set role authenticated;
select finish_round((select id from t_round), 21, 25);
do $$ begin
  assert (select score_a = 21 and score_b = 25 from game_rounds where id = (select id from t_round)), 'score fixed';
  assert (select team_id from game_round_players where player_id = 'a3000000-0000-0000-0000-000000000001')
    = 'c3000000-0000-0000-0000-000000000001', 'snapshot untouched';
end $$;

reset role;

\echo '  rounds: a team that played cannot be deleted'
select pg_temp.expect_error($q$delete from game_teams where id = 'c3000000-0000-0000-0000-000000000002'$q$, 'foreign key');

\echo '  rounds: anon sees nothing and cannot start rounds'
set role anon;
select pg_temp.expect_error($q$select count(*) from game_rounds$q$, 'permission denied');
select pg_temp.expect_error($q$select start_round('b3000000-0000-0000-0000-000000000002',
  'c3000000-0000-0000-0000-000000000009', 'c3000000-0000-0000-0000-000000000009')$q$, 'permission denied');
reset role;

\echo '  rounds: removing someone from the game keeps them in played rounds'
delete from game_participants where id = 'd3000000-0000-0000-0000-000000000004';
do $$ begin
  assert (select count(*) from game_round_players where round_id = (select id from t_round)
    and player_id = 'a3000000-0000-0000-0000-000000000004') = 1, 'Дима still in the snapshot';
end $$;

\echo '  rounds: merging a duplicate moves its snapshot rows to the kept player'
-- Ильяс is a duplicate of Бек: both at game G; put Ильяс into a finished round alone.
insert into game_rounds (id, game_id, team_a_id, team_b_id, score_a, score_b, status, finished_at) values
  ('e3000000-0000-0000-0000-000000000001', 'b3000000-0000-0000-0000-000000000001',
   'c3000000-0000-0000-0000-000000000001', 'c3000000-0000-0000-0000-000000000003', 25, 10, 'finished', now());
insert into game_round_players values
  ('e3000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000007', 'c3000000-0000-0000-0000-000000000001');
-- and both in the first round: the duplicate row goes, the kept one stays.
insert into game_round_players values
  ((select id from t_round), 'a3000000-0000-0000-0000-000000000007', 'c3000000-0000-0000-0000-000000000001');
select merge_players('a3000000-0000-0000-0000-000000000007', 'a3000000-0000-0000-0000-000000000002');
do $$ begin
  assert (select player_id from game_round_players where round_id = 'e3000000-0000-0000-0000-000000000001')
    = 'a3000000-0000-0000-0000-000000000002', 'snapshot moved to Бек';
  assert (select count(*) from game_round_players where round_id = (select id from t_round)
    and player_id = 'a3000000-0000-0000-0000-000000000002') = 1, 'no double row';
  assert (select count(*) from game_round_players where player_id = 'a3000000-0000-0000-0000-000000000007') = 0;
end $$;

\echo '  rounds: deleting a game with rounds deletes them'
delete from games where id = 'b3000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from game_rounds) = 0, 'rounds gone';
  assert (select count(*) from game_round_players) = 0, 'snapshots gone';
end $$;

\echo '  rounds: public player stats count finished rounds of the last 90 days'
-- Game H (yesterday): Аня + Бек in team A every round; Вика with Аня in 2 rounds.
-- Аня wins 4 of 6. A cancelled game K adds a round that must not count.
insert into games (id, game_date, start_time, end_time, status) values
  ('b3000000-0000-0000-0000-000000000003', bishkek_today() - 1, '20:00', '22:00', 'completed'),
  ('b3000000-0000-0000-0000-000000000004', bishkek_today() - 2, '20:00', '22:00', 'cancelled');
insert into game_teams (id, game_id, name) values
  ('c3000000-0000-0000-0000-000000000031', 'b3000000-0000-0000-0000-000000000003', 'A'),
  ('c3000000-0000-0000-0000-000000000032', 'b3000000-0000-0000-0000-000000000003', 'B'),
  ('c3000000-0000-0000-0000-000000000041', 'b3000000-0000-0000-0000-000000000004', 'A'),
  ('c3000000-0000-0000-0000-000000000042', 'b3000000-0000-0000-0000-000000000004', 'B');
insert into game_participants (id, game_id, player_id, status) values
  ('d3000000-0000-0000-0000-000000000031', 'b3000000-0000-0000-0000-000000000003', 'a3000000-0000-0000-0000-000000000001', 'attended'),
  ('d3000000-0000-0000-0000-000000000032', 'b3000000-0000-0000-0000-000000000003', 'a3000000-0000-0000-0000-000000000002', 'attended'),
  ('d3000000-0000-0000-0000-000000000033', 'b3000000-0000-0000-0000-000000000003', 'a3000000-0000-0000-0000-000000000003', 'attended'),
  ('d3000000-0000-0000-0000-000000000041', 'b3000000-0000-0000-0000-000000000004', 'a3000000-0000-0000-0000-000000000001', 'attended');
insert into game_rounds (id, game_id, team_a_id, team_b_id, score_a, score_b, status, started_at, finished_at)
select ('e3000000-0000-0000-0000-00000000001' || n)::uuid, 'b3000000-0000-0000-0000-000000000003',
  'c3000000-0000-0000-0000-000000000031', 'c3000000-0000-0000-0000-000000000032',
  case when n <= 4 then 25 else 20 end, case when n <= 4 then 20 else 25 end, 'finished', now(), now()
from generate_series(1, 6) n;
insert into game_round_players
select ('e3000000-0000-0000-0000-00000000001' || n)::uuid, p, 'c3000000-0000-0000-0000-000000000031'
from generate_series(1, 6) n, unnest(array['a3000000-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000002']::uuid[]) p;
insert into game_round_players
select ('e3000000-0000-0000-0000-00000000001' || n)::uuid, 'a3000000-0000-0000-0000-000000000003',
  case when n <= 2 then 'c3000000-0000-0000-0000-000000000031' else 'c3000000-0000-0000-0000-000000000032' end::uuid
from generate_series(1, 6) n;
insert into game_rounds (id, game_id, team_a_id, team_b_id, score_a, score_b, status, finished_at) values
  ('e3000000-0000-0000-0000-000000000041', 'b3000000-0000-0000-0000-000000000004',
   'c3000000-0000-0000-0000-000000000041', 'c3000000-0000-0000-0000-000000000042', 25, 1, 'finished', now());
insert into game_round_players values
  ('e3000000-0000-0000-0000-000000000041', 'a3000000-0000-0000-0000-000000000001', 'c3000000-0000-0000-0000-000000000041');
set role anon;
do $$ declare r jsonb := (get_public_player('a3000000-0000-0000-0000-000000000001')::jsonb)->'rounds'; begin
  assert (r->>'played')::int = 6, 'played 6, got ' || r::text;
  assert (r->>'won')::int = 4, 'won 4';
  assert jsonb_array_length(r->'partners') = 1, 'only Бек has ≥5 together: ' || (r->'partners')::text;
  assert r->'partners'->0->>'full_name' = 'Бек' and (r->'partners'->0->>'played')::int = 6
    and (r->'partners'->0->>'won')::int = 4, 'Бек 4 of 6';
end $$;
do $$ declare r jsonb := (get_public_player('a3000000-0000-0000-0000-000000000004')::jsonb)->'rounds'; begin
  assert (r->>'played')::int = 0 and jsonb_array_length(r->'partners') = 0, 'no rounds: zeros';
end $$;
reset role;

rollback;
