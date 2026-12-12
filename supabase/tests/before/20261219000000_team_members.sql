-- Existing lineups (game_participants.team_id) that the migration must carry over.
-- (An old cancelled game, so attendance tests elsewhere are unaffected.)
insert into players (id, full_name, is_active) values
  ('a9000000-0000-0000-0000-000000000001', 'Перенос Один', false),
  ('a9000000-0000-0000-0000-000000000002', 'Перенос Два', false);
insert into games (id, game_date, start_time, end_time, status) values
  ('b9000000-0000-0000-0000-000000000001', '2020-01-01', '20:00', '22:00', 'cancelled');
insert into game_teams (id, game_id, name) values
  ('c9000000-0000-0000-0000-000000000001', 'b9000000-0000-0000-0000-000000000001', 'Старая');
-- «Два» signed up first: the carried-over order follows sign-up time.
insert into game_participants (game_id, player_id, status, team_id, created_at) values
  ('b9000000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-000000000001', 'attended', 'c9000000-0000-0000-0000-000000000001', '2020-01-01 10:00+00'),
  ('b9000000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-000000000002', 'attended', 'c9000000-0000-0000-0000-000000000001', '2020-01-01 09:00+00');
