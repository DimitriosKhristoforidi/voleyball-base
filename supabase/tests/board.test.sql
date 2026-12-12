-- Tests for 20261220000000_board.sql
\set QUIET on
begin;

\echo '  board: the link works from the game day until 06:00 the next day'
do $$ begin
  assert not board_link_open('2026-12-12', 'planned', '2026-12-11 23:59:00+06'), 'the day before';
  assert board_link_open('2026-12-12', 'planned', '2026-12-12 00:00:00+06'), 'game day start';
  assert board_link_open('2026-12-12', 'planned', '2026-12-13 05:59:00+06'), 'next morning';
  assert not board_link_open('2026-12-12', 'planned', '2026-12-13 06:00:00+06'), '06:00 closes';
  assert not board_link_open('2026-12-12', 'cancelled', '2026-12-12 20:00:00+06'), 'cancelled game';
end $$;

-- Game today: Синие (Аня, Бек — Бек not marked «пришёл»), Белые (Вика).
-- Another game today (Other) and an old game two days ago.
insert into players (id, full_name) values
  ('a7000000-0000-0000-0000-000000000001', 'Аня'),
  ('a7000000-0000-0000-0000-000000000002', 'Бек'),
  ('a7000000-0000-0000-0000-000000000003', 'Вика');
insert into games (id, game_date, start_time, end_time, status) values
  ('b7000000-0000-0000-0000-000000000001', bishkek_today(), '20:00', '22:00', 'planned'),
  ('b7000000-0000-0000-0000-000000000002', bishkek_today(), '18:00', '20:00', 'planned'),
  ('b7000000-0000-0000-0000-000000000003', bishkek_today() - 2, '20:00', '22:00', 'completed');
insert into game_teams (id, game_id, name, color, sort_order) values
  ('c7000000-0000-0000-0000-000000000001', 'b7000000-0000-0000-0000-000000000001', 'Синие', 'blue', 0),
  ('c7000000-0000-0000-0000-000000000002', 'b7000000-0000-0000-0000-000000000001', 'Белые', 'amber', 1),
  ('c7000000-0000-0000-0000-000000000003', 'b7000000-0000-0000-0000-000000000002', 'X', 'blue', 0),
  ('c7000000-0000-0000-0000-000000000004', 'b7000000-0000-0000-0000-000000000002', 'Y', 'red', 1);
insert into game_participants (game_id, player_id, status) values
  ('b7000000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001', 'attended'),
  ('b7000000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000002', 'confirmed'),
  ('b7000000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000003', 'attended');
insert into game_team_members (team_id, player_id) values
  ('c7000000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000001'),
  ('c7000000-0000-0000-0000-000000000001', 'a7000000-0000-0000-0000-000000000002'),
  ('c7000000-0000-0000-0000-000000000002', 'a7000000-0000-0000-0000-000000000003');

create temp table t_tok (name text primary key, token text);
create temp table t_round (name text primary key, id uuid);
grant all on t_tok, t_round to anon, authenticated;

set role authenticated;
set request.jwt.claim.sub = 'a1000000-0000-0000-0000-000000000001';

\echo '  board: a new link replaces the old one'
insert into t_tok values ('old', issue_board_link('b7000000-0000-0000-0000-000000000001'));
insert into t_tok values ('main', issue_board_link('b7000000-0000-0000-0000-000000000001'));
insert into t_tok values ('other', issue_board_link('b7000000-0000-0000-0000-000000000002'));
insert into t_tok values ('past', issue_board_link('b7000000-0000-0000-0000-000000000003'));
do $$ begin
  assert (select token from t_tok where name = 'old') <> (select token from t_tok where name = 'main'), 'new token';
  assert length((select token from t_tok where name = 'main')) >= 22, 'long enough';
  assert (select count(*) from game_board_links where game_id = 'b7000000-0000-0000-0000-000000000001') = 1, 'one link per game';
end $$;
reset role;

set role anon;

\echo '  board: anon reads the evening by token; only players marked «пришёл»'
do $$
declare v jsonb;
begin
  v := board_get((select token from t_tok where name = 'main'));
  assert v->'game'->>'id' = 'b7000000-0000-0000-0000-000000000001', 'the game';
  assert jsonb_array_length(v->'teams') = 2, 'two teams';
  assert (select jsonb_agg(p->>'full_name') from jsonb_array_elements(v->'teams'->0->'players') p) = '["Аня"]'::jsonb,
    'Бек is not marked «пришёл»';
  assert jsonb_array_length(v->'rounds') = 0, 'no rounds yet';
end $$;

\echo '  board: old, unknown and expired links are closed'
do $$ begin
  begin
    perform board_get((select token from t_tok where name = 'old'));
    assert false, 'old token must fail';
  exception when others then assert sqlerrm = 'board_closed', sqlerrm;
  end;
  begin
    perform board_get('nope');
    assert false, 'unknown token must fail';
  exception when others then assert sqlerrm = 'board_closed', sqlerrm;
  end;
  begin
    perform board_get((select token from t_tok where name = 'past'));
    assert false, 'two days ago must fail';
  exception when others then assert sqlerrm = 'board_closed', sqlerrm;
  end;
end $$;

\echo '  board: anon can do nothing else'
do $$ begin
  begin perform count(*) from game_board_links; assert false, 'links readable';
  exception when insufficient_privilege then null; end;
  begin perform start_round('b7000000-0000-0000-0000-000000000001',
    'c7000000-0000-0000-0000-000000000001', 'c7000000-0000-0000-0000-000000000002'); assert false, 'start_round';
  exception when insufficient_privilege then null; end;
  begin perform issue_board_link('b7000000-0000-0000-0000-000000000001'); assert false, 'issue';
  exception when insufficient_privilege then null; end;
  begin perform set_round_score(gen_random_uuid(), 1, 0); assert false, 'set_round_score';
  exception when insufficient_privilege then null; end;
  begin perform finish_round(gen_random_uuid(), 1, 0); assert false, 'finish_round';
  exception when insufficient_privilege then null; end;
end $$;

\echo '  board: a guest starts a round, keeps score (a draw is fine while playing) and finishes it'
insert into t_round values ('r1', board_start_round((select token from t_tok where name = 'main'),
  'c7000000-0000-0000-0000-000000000001', 'c7000000-0000-0000-0000-000000000002'));
select board_set_score((select token from t_tok where name = 'main'), (select id from t_round where name = 'r1'), 3, 3);
do $$ begin
  assert (board_get((select token from t_tok where name = 'main'))->'rounds'->0->>'score_a')::int = 3, 'score saved';
  begin
    perform board_finish_round((select token from t_tok where name = 'main'), (select id from t_round where name = 'r1'), 20, 20);
    assert false, 'a draw must not finish';
  exception when check_violation then null;
  end;
end $$;
select board_finish_round((select token from t_tok where name = 'main'), (select id from t_round where name = 'r1'), 25, 20);

\echo '  board: a guest cannot touch a finished round'
do $$ begin
  begin
    perform board_set_score((select token from t_tok where name = 'main'), (select id from t_round where name = 'r1'), 1, 0);
    assert false, 'set on finished';
  exception when others then assert sqlerrm = 'round not playing', sqlerrm;
  end;
  begin
    perform board_finish_round((select token from t_tok where name = 'main'), (select id from t_round where name = 'r1'), 25, 10);
    assert false, 'fix finished';
  exception when others then assert sqlerrm = 'round not playing', sqlerrm;
  end;
  begin
    perform board_cancel_round((select token from t_tok where name = 'main'), (select id from t_round where name = 'r1'));
    assert false, 'cancel finished';
  exception when others then assert sqlerrm = 'round not playing', sqlerrm;
  end;
end $$;

\echo '  board: another game''s token cannot reach this round'
insert into t_round values ('r2', board_start_round((select token from t_tok where name = 'main'),
  'c7000000-0000-0000-0000-000000000001', 'c7000000-0000-0000-0000-000000000002'));
do $$ begin
  begin
    perform board_set_score((select token from t_tok where name = 'other'), (select id from t_round where name = 'r2'), 1, 0);
    assert false, 'other game';
  exception when others then assert sqlerrm = 'round not playing', sqlerrm;
  end;
  begin
    perform board_start_round((select token from t_tok where name = 'other'),
      'c7000000-0000-0000-0000-000000000001', 'c7000000-0000-0000-0000-000000000002');
    assert false, 'teams of another game';
  exception when others then assert sqlerrm = 'team not in game', sqlerrm;
  end;
end $$;

\echo '  board: a guest cancels the playing round'
select board_cancel_round((select token from t_tok where name = 'main'), (select id from t_round where name = 'r2'));
reset role;
do $$ begin
  assert not exists (select 1 from game_rounds where id = (select id from t_round where name = 'r2')), 'cancelled';
  assert (select status from game_rounds where id = (select id from t_round where name = 'r1')) = 'finished', 'r1 kept';
  assert (select count(*) from game_round_players where round_id = (select id from t_round where name = 'r1')) = 2,
    'snapshot: Аня and Вика';
end $$;

\echo '  board: the admin keeps score of the playing round only'
grant select, insert, update, delete on game_rounds to authenticated;
set role authenticated;
insert into t_round values ('r3', start_round('b7000000-0000-0000-0000-000000000001',
  'c7000000-0000-0000-0000-000000000001', 'c7000000-0000-0000-0000-000000000002'));
update game_rounds set updated_at = '2000-01-01' where id = (select id from t_round where name = 'r3');
select set_round_score((select id from t_round where name = 'r3'), 7, 5);
do $$ begin
  assert (select score_a = 7 and score_b = 5 and updated_at > '2000-01-02' from game_rounds
    where id = (select id from t_round where name = 'r3')), 'score and updated_at';
  begin
    perform set_round_score((select id from t_round where name = 'r1'), 1, 0);
    assert false, 'finished';
  exception when others then assert sqlerrm = 'round not playing', sqlerrm;
  end;
end $$;
reset role;

rollback;
