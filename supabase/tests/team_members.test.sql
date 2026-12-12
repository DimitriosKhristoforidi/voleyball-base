-- Tests for 20261219000000_team_members.sql
\set QUIET on
begin;

\echo '  team members: old lineups carried over'
do $$ begin
  assert (select count(*) from game_team_members where team_id = 'c9000000-0000-0000-0000-000000000001') = 1, 'one member';
  assert (select player_id from game_team_members where team_id = 'c9000000-0000-0000-0000-000000000001')
    = 'a9000000-0000-0000-0000-000000000001', 'the right one';
end $$;

-- Game G today: A (Аня, Бек, Вика), B (Вика, Дима); Бек not marked «пришёл».
insert into players (id, full_name) values
  ('a8000000-0000-0000-0000-000000000001', 'Аня'),
  ('a8000000-0000-0000-0000-000000000002', 'Бек'),
  ('a8000000-0000-0000-0000-000000000003', 'Вика'),
  ('a8000000-0000-0000-0000-000000000004', 'Дима');
insert into games (id, game_date, start_time, end_time, status) values
  ('b8000000-0000-0000-0000-000000000001', bishkek_today(), '20:00', '22:00', 'planned');
insert into game_teams (id, game_id, name, sort_order) values
  ('c8000000-0000-0000-0000-000000000001', 'b8000000-0000-0000-0000-000000000001', 'A', 0),
  ('c8000000-0000-0000-0000-000000000002', 'b8000000-0000-0000-0000-000000000001', 'B', 1);
insert into game_participants (id, game_id, player_id, status) values
  ('d8000000-0000-0000-0000-000000000001', 'b8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000001', 'attended'),
  ('d8000000-0000-0000-0000-000000000002', 'b8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000002', 'confirmed'),
  ('d8000000-0000-0000-0000-000000000003', 'b8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000003', 'attended'),
  ('d8000000-0000-0000-0000-000000000004', 'b8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000004', 'attended');
insert into game_team_members (team_id, player_id) values
  ('c8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000001'),
  ('c8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000002'),
  ('c8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-000000000003'),
  ('c8000000-0000-0000-0000-000000000002', 'a8000000-0000-0000-0000-000000000003'),
  ('c8000000-0000-0000-0000-000000000002', 'a8000000-0000-0000-0000-000000000004');

create temp table t_r (id uuid);
grant all on t_r to authenticated;
set role authenticated;
set request.jwt.claim.sub = 'a1000000-0000-0000-0000-000000000001';

\echo '  team members: admin edits members'
insert into game_team_members (team_id, player_id) values
  ('c8000000-0000-0000-0000-000000000002', 'a8000000-0000-0000-0000-000000000001');
delete from game_team_members where team_id = 'c8000000-0000-0000-0000-000000000002'
  and player_id = 'a8000000-0000-0000-0000-000000000001';

\echo '  team members: snapshot = «пришёл» members, minus anyone in both teams'
insert into t_r select start_round('b8000000-0000-0000-0000-000000000001',
  'c8000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000002');
select finish_round((select id from t_r), 25, 20);
do $$ begin
  assert (select array_agg(player_id::text || ':' || team_id::text order by player_id)
    from game_round_players where round_id = (select id from t_r)) = array[
    'a8000000-0000-0000-0000-000000000001:c8000000-0000-0000-0000-000000000001',
    'a8000000-0000-0000-0000-000000000004:c8000000-0000-0000-0000-000000000002'],
    'Аня for A, Дима for B; Бек not here; Вика in both';
end $$;
reset role;

\echo '  team members: anon sees nothing'
set role anon;
do $$ begin
  begin
    perform count(*) from game_team_members;
    raise exception 'anon could read';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

\echo '  team members: removing someone from the game drops them from its teams, not from rounds'
delete from game_participants where id = 'd8000000-0000-0000-0000-000000000004';
do $$ begin
  assert (select count(*) from game_team_members where player_id = 'a8000000-0000-0000-0000-000000000004') = 0, 'gone from teams';
  assert (select count(*) from game_round_players where player_id = 'a8000000-0000-0000-0000-000000000004') = 1, 'kept in round';
end $$;

\echo '  team members: merging a duplicate in the same team keeps one row'
select merge_players('a8000000-0000-0000-0000-000000000002', 'a8000000-0000-0000-0000-000000000001');
do $$ begin
  assert (select count(*) from game_team_members where team_id = 'c8000000-0000-0000-0000-000000000001'
    and player_id = 'a8000000-0000-0000-0000-000000000001') = 1, 'one Аня in A';
  assert (select count(*) from game_team_members where player_id = 'a8000000-0000-0000-0000-000000000002') = 0, 'dup gone';
end $$;

rollback;
