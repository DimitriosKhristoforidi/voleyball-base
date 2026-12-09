-- Tests for 20261211000000_rating_log_access.sql (who may read the rating log)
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

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'owner@x'),
  ('a0000000-0000-0000-0000-000000000002', 'bob@x'),
  ('a0000000-0000-0000-0000-000000000003', 'ann@x');
insert into rating_log_access (user_id, is_owner) values ('a0000000-0000-0000-0000-000000000001', true);

insert into players (id, full_name) values
  ('b0000000-0000-0000-0000-000000000001', 'Рейтер'),
  ('b0000000-0000-0000-0000-000000000002', 'Цель');
insert into games (id, game_date, start_time, status) values
  ('c0000000-0000-0000-0000-000000000001', bishkek_today(), '20:00', 'completed');
insert into rating_submissions (id, game_id, rater_id) values
  ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001');
insert into player_ratings (submission_id, game_id, ratee_id, skill_power, skill_speed, skill_jumping,
  skill_technique, skill_stamina, skill_intelligence, skill_serve, skill_block, skill_set, skill_attack, skill_reception)
values ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001',
  'b0000000-0000-0000-0000-000000000002', 7, 7, 7, 7, 7, 7, 9, 7, 7, 7, 7);

\echo '  rating log: only one owner'
select pg_temp.expect_error($q$insert into rating_log_access (user_id, is_owner)
  values ('a0000000-0000-0000-0000-000000000002', true)$q$, 'duplicate key');

\echo '  rating log: admin without access sees nothing'
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000002';
do $$ begin
  assert (select count(*) from player_ratings) = 0, 'no ratings without access';
  assert (select count(*) from rating_submissions) = 0, 'no submissions without access';
  assert not can_view_ratings();
  assert (select count(*) from rating_log_games()) = 0, 'no games without access';
  assert my_rating_access()::jsonb = '{"can_view": false, "is_owner": false}'::jsonb, my_rating_access()::text;
end $$;
select pg_temp.expect_error('select * from list_rating_access()', 'not_owner');
select pg_temp.expect_error($q$select set_rating_access('a0000000-0000-0000-0000-000000000002', true)$q$, 'not_owner');
select pg_temp.expect_error('select * from rating_log_access', 'permission denied');
delete from player_ratings; -- allowed, but RLS hides every row
reset role;
do $$ begin assert (select count(*) from player_ratings where game_id = 'c0000000-0000-0000-0000-000000000001') = 1, 'delete without access removed nothing'; end $$;

\echo '  rating log: owner sees everything and grants access'
set role authenticated;
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001';
do $$ declare r record; begin
  assert (select count(*) from player_ratings) = 1, 'owner sees ratings';
  assert (select raters from rating_log_games() where game_id = 'c0000000-0000-0000-0000-000000000001') = 1, 'games aggregated';
  assert my_rating_access()::jsonb = '{"can_view": true, "is_owner": true}'::jsonb, my_rating_access()::text;
  assert (select count(*) from list_rating_access()) = 3, 'all accounts listed';
  assert (select string_agg(email, ',' order by email) from list_rating_access()) = 'ann@x,bob@x,owner@x';
  select * into r from list_rating_access() where email = 'owner@x';
  assert r.can_view and r.is_owner;
  select * into r from list_rating_access() where email = 'bob@x';
  assert not r.can_view and not r.is_owner;
  perform set_rating_access('a0000000-0000-0000-0000-000000000002', true);
  perform set_rating_access('a0000000-0000-0000-0000-000000000002', true); -- idempotent
  assert (select can_view from list_rating_access() where email = 'bob@x');
end $$;
select pg_temp.expect_error($q$select set_rating_access('a0000000-0000-0000-0000-000000000001', false)$q$, 'owner_locked');

\echo '  rating log: granted admin sees ratings, revoked does not'
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000002';
do $$ begin
  assert (select count(*) from player_ratings) = 1, 'granted admin sees ratings';
  assert my_rating_access()::jsonb = '{"can_view": true, "is_owner": false}'::jsonb;
end $$;
select pg_temp.expect_error('select * from list_rating_access()', 'not_owner');
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000001';
select set_rating_access('a0000000-0000-0000-0000-000000000002', false);
set request.jwt.claim.sub = 'a0000000-0000-0000-0000-000000000002';
do $$ begin assert (select count(*) from player_ratings) = 0, 'revoked admin sees nothing'; end $$;
reset role;

\echo '  rating log: anon cannot call access functions, public RPCs still work'
set role anon;
select pg_temp.expect_error('select can_view_ratings()', 'permission denied');
select pg_temp.expect_error('select my_rating_access()', 'permission denied');
select pg_temp.expect_error('select * from rating_log_games()', 'permission denied');
select pg_temp.expect_error('select * from list_rating_access()', 'permission denied');
select pg_temp.expect_error($q$select set_rating_access('a0000000-0000-0000-0000-000000000002', true)$q$, 'permission denied');
do $$ begin assert get_public_stats() is not null; end $$;
reset role;

do $$ begin
  assert (select bool_and(array_to_string(proconfig, ',') like '%pg_temp%') from pg_proc
    where proname in ('can_view_ratings', 'my_rating_access', 'list_rating_access', 'set_rating_access', 'rating_log_games')
      and pronamespace = 'public'::regnamespace), 'pg_temp in search_path';
  assert (select count(*) from pg_proc where proname in ('can_view_ratings', 'my_rating_access',
    'list_rating_access', 'set_rating_access', 'rating_log_games') and prosecdef) = 5, 'all five are SECURITY DEFINER';
end $$;
rollback;
