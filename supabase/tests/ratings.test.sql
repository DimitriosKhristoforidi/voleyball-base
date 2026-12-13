-- Tests for the peer ratings migrations (20261203…, 20261209…, 20261210… 1..10 scale)
\set QUIET on
create or replace function pg_temp.expect_error(q text, code text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'expected error % but query succeeded: %', code, q;
exception when others then
  if sqlerrm <> code then
    raise exception 'expected error %, got "%" for: %', code, sqlerrm, q;
  end if;
end $$;

-- One rating row with every skill = v, serve = s.
create or replace function pg_temp.r(ratee uuid, v int, s int default null) returns jsonb language sql as $$
  select jsonb_build_object('ratee_id', ratee,
    'skill_power', v, 'skill_speed', v, 'skill_jumping', v, 'skill_technique', v,
    'skill_stamina', v, 'skill_intelligence', v, 'skill_serve', coalesce(s, v),
    'skill_block', v, 'skill_set', v, 'skill_attack', v, 'skill_reception', v)
$$;

-- Confirmed device token for a player (inserted directly, as if confirmed via Telegram).
create or replace function pg_temp.token_for(player uuid) returns text language plpgsql as $$
declare s text := md5(random()::text) || md5(random()::text);
begin
  insert into player_identity_tokens (player_id, challenge, secret_hash, status, confirmed_at, expires_at)
  values (player, md5(random()::text), encode(sha256(convert_to(s, 'UTF8')), 'hex'), 'confirmed', now(), now() + interval '90 days');
  return s;
end $$;

create temp table t_today as select (now() at time zone 'Asia/Bishkek')::date as d;

insert into players (id, full_name, phone, notes, telegram_username) values
  ('00000000-0000-0000-0000-000000000001', 'Алексей', '+996 555', 'секрет', 'alexey'),
  ('00000000-0000-0000-0000-000000000002', 'Марина', null, null, null),
  ('00000000-0000-0000-0000-000000000003', 'Данияр', null, null, null),
  ('00000000-0000-0000-0000-000000000004', 'Сергей', null, null, null);

\echo '  1..10 migration: old skills and ratings archived, columns dropped'
do $$ begin
  assert not exists (select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'players' and column_name like 'skill\_%'), 'players.skill_* dropped';
  assert (select count(*) from players_skills_archive) = 1, 'only players with a skill archived';
  assert (select skill_serve from players_skills_archive where player_id = '00000000-0000-0000-0000-0000000000a1') = 4, 'archived value';
  assert (select count(*) from player_ratings_archive) = 1, 'old ratings archived';
  assert (select rater_id from player_ratings_archive) = '00000000-0000-0000-0000-0000000000a2', 'archive keeps the rater';
  assert (select count(*) from rating_submissions) = 0 and (select count(*) from player_ratings) = 0, 'old ratings wiped';
  assert (select bool_and(relrowsecurity) from pg_class where relname in ('players_skills_archive', 'player_ratings_archive')), 'RLS on archives';
  assert not has_table_privilege('anon', 'players_skills_archive', 'select')
     and not has_table_privilege('authenticated', 'players_skills_archive', 'select')
     and not has_table_privilege('anon', 'player_ratings_archive', 'select')
     and not has_table_privilege('authenticated', 'player_ratings_archive', 'select'), 'archives closed';
end $$;

insert into games (id, game_date, start_time, status) select * from (values
  ('10000000-0000-0000-0000-000000000001'::uuid, (select d from t_today) - 1, '20:00'::time, 'completed'::game_status),
  ('10000000-0000-0000-0000-000000000002'::uuid, (select d from t_today) + 7, '20:00'::time, 'planned'::game_status),
  ('10000000-0000-0000-0000-000000000003'::uuid, (select d from t_today), '20:00'::time, 'cancelled'::game_status),
  ('10000000-0000-0000-0000-000000000004'::uuid, (select d from t_today) - 3, '20:00'::time, 'completed'::game_status),
  ('10000000-0000-0000-0000-000000000005'::uuid, (select d from t_today) - 100, '20:00'::time, 'completed'::game_status)
) v;

-- yesterday: 1,2,3 attended, 4 absent; 3 days ago: 1,2 attended, 3 absent; 100 days ago: 1,2,3 attended
insert into game_participants (game_id, player_id, status) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'attended'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'attended'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'attended'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', 'absent'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'confirmed'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'attended'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002', 'attended'),
  ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'attended'),
  ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000002', 'attended'),
  ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000003', 'absent'),
  ('10000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', 'attended'),
  ('10000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000003', 'attended');

\echo '  windows'
do $$ begin
  assert (get_rating_session('10000000-0000-0000-0000-000000000001')->>'window') = 'open', 'yesterday open';
  assert (get_rating_session('10000000-0000-0000-0000-000000000002')->>'window') = 'not_yet', 'next week not_yet';
  assert (get_rating_session('10000000-0000-0000-0000-000000000003')->>'window') = 'cancelled', 'cancelled';
  assert (get_rating_session('10000000-0000-0000-0000-000000000004')->>'window') = 'closed', '3 days ago closed';
  assert get_rating_session('10000000-0000-0000-0000-0000000000ff') is null, 'unknown game null';
end $$;

\echo '  session lists attended players, prefill 5 without ratings'
do $$ declare s json := get_rating_session('10000000-0000-0000-0000-000000000001'); begin
  assert json_array_length(s->'players') = 3, 'only attended listed';
  assert (s->'players'->0->>'full_name') = 'Алексей', 'sorted by name';
  assert (s->'players'->0->'skills'->>'skill_serve')::int = 5, 'no ratings → 5';
  assert (s->'players'->2->'skills'->>'skill_block')::int = 5, 'no ratings → 5';
  assert (s->'players'->0->>'has_skills')::boolean = false, 'has_skills false';
  assert (s->'players'->0->>'already_rated')::boolean = false;
end $$;

\echo '  submit validation'
select pg_temp.expect_error($q$select submit_ratings('10000000-0000-0000-0000-000000000002', pg_temp.token_for('00000000-0000-0000-0000-000000000001'), '[]')$q$, 'rating_closed');
select pg_temp.expect_error($q$select submit_ratings('10000000-0000-0000-0000-000000000004', pg_temp.token_for('00000000-0000-0000-0000-000000000001'), '[]')$q$, 'rating_closed');
select pg_temp.expect_error($q$select submit_ratings('10000000-0000-0000-0000-000000000003', pg_temp.token_for('00000000-0000-0000-0000-000000000001'), '[]')$q$, 'rating_closed');
select pg_temp.expect_error($q$select submit_ratings('10000000-0000-0000-0000-000000000001', pg_temp.token_for('00000000-0000-0000-0000-000000000004'), '[]')$q$, 'not_attended');
select pg_temp.expect_error($q$select submit_ratings('10000000-0000-0000-0000-000000000001', pg_temp.token_for('00000000-0000-0000-0000-000000000001'), jsonb_build_array(pg_temp.r('00000000-0000-0000-0000-000000000004', 3)))$q$, 'not_attended');
select pg_temp.expect_error($q$select submit_ratings('10000000-0000-0000-0000-000000000001', pg_temp.token_for('00000000-0000-0000-0000-000000000001'), jsonb_build_array(pg_temp.r('00000000-0000-0000-0000-000000000001', 3)))$q$, 'self_rating');
select pg_temp.expect_error($q$select submit_ratings('10000000-0000-0000-0000-000000000001', pg_temp.token_for('00000000-0000-0000-0000-000000000001'), jsonb_build_array(pg_temp.r('00000000-0000-0000-0000-000000000002', 11)))$q$, 'invalid_rating');
select pg_temp.expect_error($q$select submit_ratings('10000000-0000-0000-0000-000000000001', pg_temp.token_for('00000000-0000-0000-0000-000000000001'), jsonb_build_array(pg_temp.r('00000000-0000-0000-0000-000000000002', 0)))$q$, 'invalid_rating');
select pg_temp.expect_error($q$select submit_ratings('10000000-0000-0000-0000-000000000001', pg_temp.token_for('00000000-0000-0000-0000-000000000001'), jsonb_build_array(pg_temp.r('00000000-0000-0000-0000-000000000002', 3) - 'skill_block'))$q$, 'invalid_rating');
select pg_temp.expect_error($q$select submit_ratings('10000000-0000-0000-0000-000000000001', pg_temp.token_for('00000000-0000-0000-0000-000000000001'), jsonb_build_array(pg_temp.r('00000000-0000-0000-0000-000000000002', 3), pg_temp.r('00000000-0000-0000-0000-000000000002', 4)))$q$, 'invalid_rating');
select pg_temp.expect_error($q$select submit_ratings('10000000-0000-0000-0000-000000000001', pg_temp.token_for('00000000-0000-0000-0000-000000000001'), '[{"ratee_id":"nope"}]')$q$, 'invalid_rating');

\echo '  submit once, second time already_rated'
do $$ begin
  -- nothing was stored by the failed attempts
  assert (select count(*) from rating_submissions) = 0, 'failed submits left no rows';
  perform submit_ratings('10000000-0000-0000-0000-000000000001', pg_temp.token_for('00000000-0000-0000-0000-000000000001'),
    jsonb_build_array(pg_temp.r('00000000-0000-0000-0000-000000000002', 8), pg_temp.r('00000000-0000-0000-0000-000000000003', 8, 6)));
  assert (get_rating_session('10000000-0000-0000-0000-000000000001')->'players'->0->>'already_rated')::boolean, 'rater marked';
end $$;
select pg_temp.expect_error($q$select submit_ratings('10000000-0000-0000-0000-000000000001', pg_temp.token_for('00000000-0000-0000-0000-000000000001'), '[]')$q$, 'already_rated');

\echo '  threshold: 2 ratings → none, 3 → peers, older than 90 days ignored'
do $$ declare e record; begin
  perform submit_ratings('10000000-0000-0000-0000-000000000001', pg_temp.token_for('00000000-0000-0000-0000-000000000002'),
    jsonb_build_array(pg_temp.r('00000000-0000-0000-0000-000000000003', 8, 8)));
  -- 100 days ago (outside 90) — inserted directly, bypassing the window
  with s as (insert into rating_submissions (game_id, rater_id) values
    ('10000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001') returning id)
  insert into player_ratings (submission_id, game_id, ratee_id, skill_power, skill_speed, skill_jumping, skill_technique,
    skill_stamina, skill_intelligence, skill_serve, skill_block, skill_set, skill_attack, skill_reception)
  select id, '10000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000003', 2,2,2,2,2,2,2,2,2,2,2 from s;

  select * into e from player_effective_skills() where player_id = '00000000-0000-0000-0000-000000000003';
  assert e.source = 'none' and e.peer_count = 2, format('2 recent ratings → none, got %s/%s', e.source, e.peer_count);
  assert e.skill_serve is null, 'no skills without 3 ratings';
  assert (get_public_stats()->'group_avg'->>'skill_serve') is null, 'no group average while nobody is rated';

  -- third rating, 3 days ago (inside 90) — direct insert
  with s as (insert into rating_submissions (game_id, rater_id) values
    ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000002') returning id)
  insert into player_ratings (submission_id, game_id, ratee_id, skill_power, skill_speed, skill_jumping, skill_technique,
    skill_stamina, skill_intelligence, skill_serve, skill_block, skill_set, skill_attack, skill_reception)
  select id, '10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000003', 8,8,8,8,8,8,8,8,8,8,8 from s;

  select * into e from player_effective_skills() where player_id = '00000000-0000-0000-0000-000000000003';
  assert e.source = 'peers' and e.peer_count = 3, 'third rating → peers';
  assert e.skill_serve = 7.3, format('avg(6,8,8)=7.3, got %s', e.skill_serve);
  assert e.skill_block = 8, 'block avg 8';
end $$;

\echo '  public stats: attendance and no private fields'
do $$ declare s json := get_public_stats(); p json; t text; begin
  select x into p from json_array_elements(s->'players') x where x->>'full_name' = 'Данияр';
  assert (p->>'attended_90')::int = 1 and (p->>'games_90')::int = 2, format('Данияр 1/2, got %s', p);
  assert (p->>'games_total')::int = 2, 'Данияр total attended (non-cancelled, past)';
  assert (p->>'source') = 'peers' and (p->>'rating') is not null;
  assert json_array_length(s->'players') = 4, 'active players';
  assert (s->'group_avg'->>'skill_serve')::numeric = 7.3, 'group avg over rated players only';
  select x into p from json_array_elements(s->'players') x where x->>'full_name' = 'Сергей';
  assert (p->>'rating') is null and (p->>'source') = 'none', 'unrated: no rating';
  t := s::text || get_public_player('00000000-0000-0000-0000-000000000001')::text;
  assert t !~* '(phone|notes|telegram|paid|rater|\+996|секрет)', 'no private data in public json';
end $$;

do $$ declare p json := get_public_player('00000000-0000-0000-0000-000000000001'); begin
  assert json_array_length(p->'recent') = 3, format('3 past non-cancelled games, got %s', p->'recent');
  assert (p->'recent'->0->>'attended')::boolean, 'most recent first, attended';
  assert get_public_player('00000000-0000-0000-0000-0000000000ff') is null;
end $$;

\echo '  anon: tables closed, RPCs open'
-- token is minted before switching role: anon cannot write the tokens table
create temp table t_anon_tok as select pg_temp.token_for('00000000-0000-0000-0000-000000000003') as tok;
grant select on t_anon_tok to anon;
set role anon;
select pg_temp.expect_error('select * from player_ratings', 'permission denied for table player_ratings');
select pg_temp.expect_error('select * from rating_submissions', 'permission denied for table rating_submissions');
do $$ begin
  assert get_public_stats() is not null;
  assert get_rating_session('10000000-0000-0000-0000-000000000001') is not null;
end $$;
-- internal helpers are not callable by anon (Supabase grants new functions to anon by default)
select pg_temp.expect_error('select * from player_effective_skills()', 'permission denied for function player_effective_skills');
select pg_temp.expect_error('select * from public_player_stats()', 'permission denied for function public_player_stats');
select pg_temp.expect_error('select public_group_avg()', 'permission denied for function public_group_avg');
-- anon can submit (empty list = "rated nobody", still counts as rated)
do $$ begin
  perform submit_ratings('10000000-0000-0000-0000-000000000001', (select tok from t_anon_tok), '[]');
end $$;
reset role;

-- ── review fixes (20261209000000_ratings_review_fixes.sql) ──

\echo '  1.0 and 10.0 are valid scores, 2.5 is not'
insert into games (id, game_date, start_time, status) values
  ('10000000-0000-0000-0000-000000000006', (select d from t_today), '20:00', 'completed');
insert into game_participants (game_id, player_id, status) values
  ('10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001', 'attended'),
  ('10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000002', 'attended'),
  ('10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000003', 'attended');
select pg_temp.expect_error($q$select submit_ratings('10000000-0000-0000-0000-000000000006', pg_temp.token_for('00000000-0000-0000-0000-000000000001'),
  jsonb_build_array(pg_temp.r('00000000-0000-0000-0000-000000000002', 3) || '{"skill_power": 2.5}'))$q$, 'invalid_rating');
do $$ begin
  perform submit_ratings('10000000-0000-0000-0000-000000000006', pg_temp.token_for('00000000-0000-0000-0000-000000000001'),
    jsonb_build_array(pg_temp.r('00000000-0000-0000-0000-000000000002', 3) || '{"skill_power": 1.0, "skill_block": 10.00}'));
  assert (select skill_power from player_ratings where game_id = '10000000-0000-0000-0000-000000000006') = 1, '1.0 stored as 1';
  assert (select skill_block from player_ratings where game_id = '10000000-0000-0000-0000-000000000006') = 10, '10.00 stored as 10';
end $$;

\echo '  prefill = rounded effective skill'
do $$ declare d json; begin
  select x into d from json_array_elements(get_rating_session('10000000-0000-0000-0000-000000000006')->'players') x
  where x->>'full_name' = 'Данияр';
  assert (d->'skills'->>'skill_serve')::int = 7, format('7.3 → 7, got %s', d);
  assert (d->'skills'->>'skill_block')::int = 8, '8 → 8';
  assert (d->>'has_skills')::boolean, 'has_skills true';
end $$;

\echo '  ratings of a game cancelled later stop counting'
do $$ declare e record; begin
  select * into e from player_effective_skills() where player_id = '00000000-0000-0000-0000-000000000003';
  assert e.peer_count = 3, format('before cancel: 3, got %s', e.peer_count);
  update games set status = 'cancelled' where id = '10000000-0000-0000-0000-000000000004';
  select * into e from player_effective_skills() where player_id = '00000000-0000-0000-0000-000000000003';
  assert e.peer_count = 2 and e.source = 'none', format('after cancel: 2/none, got %s/%s', e.peer_count, e.source);
  update games set status = 'completed' where id = '10000000-0000-0000-0000-000000000004';
end $$;

\echo '  security definer functions pin search_path with pg_temp'
do $$ declare bad text; begin
  select string_agg(p.proname, ', ') into bad
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and not coalesce(p.proconfig @> array['search_path=public, pg_temp'], false);
  assert bad is null, format('without pg_temp: %s', bad);
end $$;
