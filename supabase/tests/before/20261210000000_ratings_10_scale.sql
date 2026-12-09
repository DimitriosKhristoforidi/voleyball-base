-- Data that exists on the old 1..5 scale right before the 1..10 migration:
-- it must end up in the archives and disappear from the live tables.
insert into players (id, full_name, is_active, skill_serve, skill_power) values
  ('00000000-0000-0000-0000-0000000000a1', 'Архив Один', false, 4, 2),
  ('00000000-0000-0000-0000-0000000000a2', 'Архив Два', false, null, null);
insert into games (id, game_date, start_time, status) values
  ('10000000-0000-0000-0000-0000000000a1', current_date - 200, '20:00', 'cancelled');
with s as (insert into rating_submissions (game_id, rater_id) values
  ('10000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2') returning id)
insert into player_ratings (submission_id, game_id, ratee_id, skill_power, skill_speed, skill_jumping, skill_technique,
  skill_stamina, skill_intelligence, skill_serve, skill_block, skill_set, skill_attack, skill_reception)
select id, '10000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', 3,3,3,3,3,3,5,3,3,3,3 from s;
