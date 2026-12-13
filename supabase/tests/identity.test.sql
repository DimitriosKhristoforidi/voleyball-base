-- Tests for 20261224000000_identity_tokens.sql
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

-- One rating row with every skill = v.
create or replace function pg_temp.r(ratee uuid, v int) returns jsonb language sql as $$
  select jsonb_build_object('ratee_id', ratee,
    'skill_power', v, 'skill_speed', v, 'skill_jumping', v, 'skill_technique', v,
    'skill_stamina', v, 'skill_intelligence', v, 'skill_serve', v,
    'skill_block', v, 'skill_set', v, 'skill_attack', v, 'skill_reception', v)
$$;

-- name → challenge/secret of a started link
create temp table t_id (name text primary key, challenge text, secret text);
grant all on t_id to anon, authenticated;
create or replace function pg_temp.start(n text, p uuid) returns void language plpgsql as $$
declare r json;
begin
  r := identity_start(p);
  if r->>'result' <> 'ok' then raise exception 'start failed: %', r; end if;
  insert into t_id values (n, r->>'challenge', r->>'secret');
end $$;
create or replace function pg_temp.ch(n text) returns text language sql as $$ select challenge from t_id where name = n $$;
create or replace function pg_temp.sec(n text) returns text language sql as $$ select secret from t_id where name = n $$;

insert into players (id, full_name, telegram_user_id, telegram_username) values
  ('d1000000-0000-0000-0000-000000000001', 'Аня', null, '@AnYa'),
  ('d1000000-0000-0000-0000-000000000002', 'Боря', 501, null),
  ('d1000000-0000-0000-0000-000000000003', 'Вика', null, null),
  ('d1000000-0000-0000-0000-000000000004', 'Гена', 700, 'gena'),
  ('d1000000-0000-0000-0000-000000000005', 'Дима', null, '  '),
  ('d1000000-0000-0000-0000-000000000006', 'Женя', null, 'zhenya');

\echo '  start: no_telegram'
do $$ declare r json; begin
  r := identity_start('d1000000-0000-0000-0000-000000000003');
  assert r->>'result' = 'no_telegram', r::text;
  r := identity_start('d1000000-0000-0000-0000-000000000005');
  assert r->>'result' = 'no_telegram', 'blank nick = no Telegram: ' || r::text;
  r := identity_start('d1000000-0000-0000-0000-0000000000ff');
  assert r->>'result' = 'not_found', r::text;
  assert not exists (select 1 from player_identity_tokens), 'nothing stored';
end $$;

\echo '  start: format of challenge and secret'
do $$ declare r json; begin
  r := identity_start('d1000000-0000-0000-0000-000000000002');
  assert r->>'result' = 'ok', r::text;
  assert r->>'challenge' ~ '^[A-Za-z0-9_-]{22}$', 'challenge: ' || r::text;
  assert r->>'secret' ~ '^[A-Za-z0-9_-]{43}$', 'secret: ' || r::text;
  assert (select secret_hash from player_identity_tokens where challenge = r->>'challenge')
    = encode(sha256(convert_to(r->>'secret', 'UTF8')), 'hex'), 'only the hash is stored';
  assert (select expires_at from player_identity_tokens where challenge = r->>'challenge')
    between now() + interval '9 minutes' and now() + interval '11 minutes', 'link lives 10 minutes';
  assert (identity_status(r->>'challenge', r->>'secret')->>'status') = 'pending';
end $$;

\echo '  start: too_many'
do $$ declare r json; i int; begin
  delete from player_identity_tokens;
  for i in 1..20 loop
    r := identity_start('d1000000-0000-0000-0000-000000000004');
    assert r->>'result' = 'ok', format('call %s: %s', i, r);
  end loop;
  r := identity_start('d1000000-0000-0000-0000-000000000004');
  assert r->>'result' = 'too_many', r::text;
  -- older than 10 minutes do not count
  update player_identity_tokens set created_at = now() - interval '11 minutes'
    where player_id = 'd1000000-0000-0000-0000-000000000004';
  r := identity_start('d1000000-0000-0000-0000-000000000004');
  assert r->>'result' = 'ok', r::text;
  -- rows expired more than a day ago are cleaned up
  update player_identity_tokens set expires_at = now() - interval '2 days'
    where player_id = 'd1000000-0000-0000-0000-000000000004';
  perform identity_start('d1000000-0000-0000-0000-000000000002');
  assert not exists (select 1 from player_identity_tokens where player_id = 'd1000000-0000-0000-0000-000000000004'), 'old rows deleted';
  delete from player_identity_tokens;
end $$;

\echo '  by id: ask → yes → confirmed'
select pg_temp.start('boria', 'd1000000-0000-0000-0000-000000000002');
do $$ declare r json; begin
  r := telegram_check_identity(pg_temp.ch('boria'), 501, 'whatever');
  assert r->>'result' = 'ask' and r->>'player_name' = 'Боря', r::text;
  assert (identity_status(pg_temp.ch('boria'), pg_temp.sec('boria'))->>'status') = 'pending', 'still pending while asked';
  r := telegram_answer_identity(pg_temp.ch('boria'), 501, true);
  assert r->>'result' = 'confirmed' and r->>'player_name' = 'Боря', r::text;
  r := identity_status(pg_temp.ch('boria'), pg_temp.sec('boria'));
  assert r->>'status' = 'confirmed' and (r->>'player_id')::uuid = 'd1000000-0000-0000-0000-000000000002', r::text;
  assert (identity_check(pg_temp.sec('boria'))->>'player_id')::uuid = 'd1000000-0000-0000-0000-000000000002';
  assert (select expires_at from player_identity_tokens where challenge = pg_temp.ch('boria'))
    between now() + interval '89 days 23 hours' and now() + interval '90 days 1 hour', 'token lives 90 days';
  assert (select confirmed_at from player_identity_tokens where challenge = pg_temp.ch('boria')) is not null;
  -- a confirmed link cannot be used again
  r := telegram_check_identity(pg_temp.ch('boria'), 501, null);
  assert r->>'result' = 'expired', r::text;
end $$;

\echo '  by nick: id saved only after yes'
select pg_temp.start('anya', 'd1000000-0000-0000-0000-000000000001');
do $$ declare r json; begin
  r := telegram_check_identity(pg_temp.ch('anya'), 600, ' anya ');
  assert r->>'result' = 'ask' and r->>'player_name' = 'Аня', r::text;
  assert (select telegram_user_id from players where id = 'd1000000-0000-0000-0000-000000000001') is null, 'not saved on ask';
  r := telegram_answer_identity(pg_temp.ch('anya'), 600, true);
  assert r->>'result' = 'confirmed', r::text;
  assert (select telegram_user_id from players where id = 'd1000000-0000-0000-0000-000000000001') = 600, 'saved on yes';
end $$;

\echo '  not_yours keeps link'
select pg_temp.start('gena', 'd1000000-0000-0000-0000-000000000004');
do $$ declare r json; begin
  r := telegram_check_identity(pg_temp.ch('gena'), 999, 'gena');
  assert r->>'result' = 'not_yours', 'id wins over nick: ' || r::text;
  r := identity_status(pg_temp.ch('gena'), pg_temp.sec('gena'));
  assert r->>'status' = 'pending' and r->>'reject_reason' = 'not_yours', r::text;
  r := telegram_check_identity(pg_temp.ch('gena'), 700, null);
  assert r->>'result' = 'ask', r::text;
  r := identity_status(pg_temp.ch('gena'), pg_temp.sec('gena'));
  assert r->>'status' = 'pending' and r->>'reject_reason' is null, 'match clears the reason: ' || r::text;
  r := telegram_answer_identity(pg_temp.ch('gena'), 700, true);
  assert r->>'result' = 'confirmed', r::text;
  assert (identity_status(pg_temp.ch('gena'), pg_temp.sec('gena'))->>'status') = 'confirmed';
end $$;

\echo '  not_yours: wrong nick, no nick'
select pg_temp.start('zhenya', 'd1000000-0000-0000-0000-000000000006');
do $$ declare r json; begin
  assert telegram_check_identity(pg_temp.ch('zhenya'), 800, 'zhenya2')->>'result' = 'not_yours';
  assert telegram_check_identity(pg_temp.ch('zhenya'), 800, null)->>'result' = 'not_yours';
  assert telegram_check_identity(pg_temp.ch('zhenya'), 800, '')->>'result' = 'not_yours';
end $$;

\echo '  linked_to_other'
do $$ declare r json; begin
  -- Telegram 501 belongs to Боря; it tries to confirm as Женя (nick matches, but id is someone else's)
  r := telegram_check_identity(pg_temp.ch('zhenya'), 501, 'zhenya');
  assert r->>'result' = 'linked_to_other' and r->>'other_player_name' = 'Боря', r::text;
  r := identity_status(pg_temp.ch('zhenya'), pg_temp.sec('zhenya'));
  assert r->>'status' = 'pending' and r->>'reject_reason' = 'linked_to_other' and r->>'other_player_name' = 'Боря', r::text;
end $$;

\echo '  linked_to_other on yes: id taken between ask and answer'
do $$ declare r json; begin
  r := telegram_check_identity(pg_temp.ch('zhenya'), 801, 'zhenya');
  assert r->>'result' = 'ask', r::text;
  update players set telegram_user_id = 801 where id = 'd1000000-0000-0000-0000-000000000003';  -- Вика
  r := telegram_answer_identity(pg_temp.ch('zhenya'), 801, true);
  assert r->>'result' = 'linked_to_other' and r->>'other_player_name' = 'Вика', r::text;
  assert (select status from player_identity_tokens where challenge = pg_temp.ch('zhenya')) = 'pending';
  assert (select telegram_user_id from players where id = 'd1000000-0000-0000-0000-000000000006') is null;
  update players set telegram_user_id = null where id = 'd1000000-0000-0000-0000-000000000003';
end $$;

\echo '  linked_to_other on yes: unique_violation from a concurrent writer'
-- Simulates a writer that put the id on another player after our check:
-- the update of players hits unique_violation.
create function public.t_fake_conflict() returns trigger language plpgsql as $$
begin
  if new.telegram_user_id = 802 then
    raise exception using errcode = 'unique_violation', message = 'duplicate key value violates unique constraint "players_telegram_user_id_key"';
  end if;
  return new;
end $$;
create trigger t_fake_conflict before update on players for each row execute function public.t_fake_conflict();
do $$ declare r json; begin
  r := telegram_check_identity(pg_temp.ch('zhenya'), 802, 'zhenya');
  assert r->>'result' = 'ask', r::text;
  r := telegram_answer_identity(pg_temp.ch('zhenya'), 802, true);
  assert r->>'result' = 'linked_to_other', r::text;
  assert (select status from player_identity_tokens where challenge = pg_temp.ch('zhenya')) = 'pending', 'token stays pending';
  assert (select reject_reason from player_identity_tokens where challenge = pg_temp.ch('zhenya')) = 'linked_to_other';
  assert (select telegram_user_id from players where id = 'd1000000-0000-0000-0000-000000000006') is null;
end $$;
drop trigger t_fake_conflict on players;
drop function public.t_fake_conflict();

\echo '  after «Это ты?» a stranger tap is answered but not recorded'
do $$ declare r json; begin
  r := telegram_check_identity(pg_temp.ch('zhenya'), 803, 'zhenya');
  assert r->>'result' = 'ask', r::text;
  assert telegram_check_identity(pg_temp.ch('zhenya'), 999, 'stranger')->>'result' = 'not_yours';
  r := telegram_check_identity(pg_temp.ch('zhenya'), 501, 'zhenya');  -- Боря's id
  assert r->>'result' = 'linked_to_other' and r->>'other_player_name' = 'Боря', r::text;
  r := identity_status(pg_temp.ch('zhenya'), pg_temp.sec('zhenya'));
  assert r->>'status' = 'pending' and r->>'reject_reason' is null and r->>'other_player_name' is null, r::text;
  assert (select asked_user_id from player_identity_tokens where challenge = pg_temp.ch('zhenya')) = 803, 'owner still asked';
  r := telegram_answer_identity(pg_temp.ch('zhenya'), 803, true);
  assert r->>'result' = 'confirmed', r::text;
end $$;

\echo '  answer from other user'
select pg_temp.start('boria2', 'd1000000-0000-0000-0000-000000000002');
do $$ declare r json; begin
  assert telegram_check_identity(pg_temp.ch('boria2'), 501, null)->>'result' = 'ask';
  r := telegram_answer_identity(pg_temp.ch('boria2'), 502, true);
  assert r->>'result' = 'expired', r::text;
  assert (select status from player_identity_tokens where challenge = pg_temp.ch('boria2')) = 'pending';
  -- not asked yet → cannot answer
  perform pg_temp.start('boria3', 'd1000000-0000-0000-0000-000000000002');
  assert telegram_answer_identity(pg_temp.ch('boria3'), 501, true)->>'result' = 'expired';
end $$;

\echo '  no → declined'
do $$ declare r json; begin
  r := telegram_answer_identity(pg_temp.ch('boria2'), 501, false);
  assert r->>'result' = 'declined', r::text;
  assert (identity_status(pg_temp.ch('boria2'), pg_temp.sec('boria2'))->>'status') = 'declined';
  assert identity_check(pg_temp.sec('boria2')) is null, 'declined token is not an identity';
  assert telegram_check_identity(pg_temp.ch('boria2'), 501, null)->>'result' = 'expired';
  assert telegram_answer_identity(pg_temp.ch('boria2'), 501, true)->>'result' = 'expired';
end $$;

\echo '  expired challenge'
select pg_temp.start('old', 'd1000000-0000-0000-0000-000000000002');
do $$ declare r json; begin
  update player_identity_tokens set expires_at = now() - interval '1 second' where challenge = pg_temp.ch('old');
  assert telegram_check_identity(pg_temp.ch('old'), 501, null)->>'result' = 'expired';
  assert (identity_status(pg_temp.ch('old'), pg_temp.sec('old'))->>'status') = 'expired';
  assert telegram_check_identity('nope', 501, null)->>'result' = 'expired', 'unknown challenge';
  -- a confirmed token past 90 days is expired too
  update player_identity_tokens set expires_at = now() - interval '1 second' where challenge = pg_temp.ch('gena');
  assert (identity_status(pg_temp.ch('gena'), pg_temp.sec('gena'))->>'status') = 'expired';
  assert identity_check(pg_temp.sec('gena')) is null;
end $$;

\echo '  wrong secret'
do $$ declare r json; begin
  r := identity_status(pg_temp.ch('boria'), 'x');
  assert r->>'status' = 'expired' and r->>'player_id' is null, r::text;
  assert identity_check('x') is null;
  assert identity_check(null) is null;
  assert identity_check(pg_temp.ch('boria')) is null, 'challenge is not a secret';
end $$;

\echo '  two devices'
select pg_temp.start('dev1', 'd1000000-0000-0000-0000-000000000002');
select pg_temp.start('dev2', 'd1000000-0000-0000-0000-000000000002');
do $$ begin
  perform telegram_check_identity(pg_temp.ch('dev1'), 501, null);
  perform telegram_answer_identity(pg_temp.ch('dev1'), 501, true);
  perform telegram_check_identity(pg_temp.ch('dev2'), 501, null);
  perform telegram_answer_identity(pg_temp.ch('dev2'), 501, true);
  assert identity_check(pg_temp.sec('dev1')) is not null and identity_check(pg_temp.sec('dev2')) is not null;
  perform identity_forget(pg_temp.sec('dev1'));
  assert identity_check(pg_temp.sec('dev1')) is null, 'forgotten';
  assert (identity_check(pg_temp.sec('dev2'))->>'player_id')::uuid = 'd1000000-0000-0000-0000-000000000002', 'other device alive';
end $$;

\echo '  merge'
do $$ begin
  -- Аня (confirmed, id 600) is merged into Вика
  assert identity_check(pg_temp.sec('anya')) is not null;
  perform merge_players('d1000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000003');
  assert identity_check(pg_temp.sec('anya')) is null, 'token of the merged player is gone';
end $$;

\echo '  submit_ratings by token'
insert into games (id, game_date, start_time, status) values
  ('d2000000-0000-0000-0000-000000000001', bishkek_today() - 1, '20:00', 'completed');
insert into game_participants (game_id, player_id, status) values
  ('d2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000002', 'attended'),
  ('d2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000004', 'attended');
select pg_temp.expect_error($q$select submit_ratings('d2000000-0000-0000-0000-000000000001'::uuid, pg_temp.sec('gena'), '[]'::jsonb)$q$, 'invalid_identity');
select pg_temp.expect_error($q$select submit_ratings('d2000000-0000-0000-0000-000000000001'::uuid, pg_temp.sec('boria2'), '[]'::jsonb)$q$, 'invalid_identity');
select pg_temp.expect_error($q$select submit_ratings('d2000000-0000-0000-0000-000000000001'::uuid, 'x', '[]'::jsonb)$q$, 'invalid_identity');
-- the old (uuid, uuid, jsonb) signature that trusted the client is gone
select pg_temp.expect_error($q$select submit_ratings('d2000000-0000-0000-0000-000000000001'::uuid, 'd1000000-0000-0000-0000-000000000002'::uuid, '[]'::jsonb)$q$, 'does not exist');
do $$ begin
  perform submit_ratings('d2000000-0000-0000-0000-000000000001'::uuid, pg_temp.sec('dev2'),
    jsonb_build_array(pg_temp.r('d1000000-0000-0000-0000-000000000004', 7)));
  assert (select rater_id from rating_submissions where game_id = 'd2000000-0000-0000-0000-000000000001')
    = 'd1000000-0000-0000-0000-000000000002', 'rater taken from the token';
  assert (select ratee_id from player_ratings where game_id = 'd2000000-0000-0000-0000-000000000001')
    = 'd1000000-0000-0000-0000-000000000004';
end $$;

\echo '  grants'
do $$ begin
  assert (select relrowsecurity from pg_class where oid = 'public.player_identity_tokens'::regclass), 'RLS on';
  assert not has_table_privilege('anon', 'player_identity_tokens', 'select')
     and not has_table_privilege('authenticated', 'player_identity_tokens', 'select')
     and not has_table_privilege('authenticated', 'player_identity_tokens', 'insert'), 'table closed';
  assert has_function_privilege('service_role', 'telegram_check_identity(text, bigint, text)', 'execute');
  assert has_function_privilege('service_role', 'telegram_answer_identity(text, bigint, boolean)', 'execute');
  assert not has_function_privilege('authenticated', 'telegram_answer_identity(text, bigint, boolean)', 'execute');
  assert has_function_privilege('authenticated', 'identity_start(uuid)', 'execute');
end $$;
set role anon;
select pg_temp.expect_error($q$select telegram_check_identity('x', 1, null)$q$, 'permission denied');
select pg_temp.expect_error($q$select telegram_answer_identity('x', 1, true)$q$, 'permission denied');
select pg_temp.expect_error('select * from player_identity_tokens', 'permission denied');
do $$ declare r json; begin
  r := identity_start('d1000000-0000-0000-0000-000000000002');
  assert r->>'result' = 'ok', r::text;
  assert (identity_status(r->>'challenge', r->>'secret')->>'status') = 'pending';
  assert (identity_check(pg_temp.sec('dev2'))->>'player_id') is not null;
  perform identity_forget('x');
end $$;
reset role;
set role authenticated;
select pg_temp.expect_error($q$select telegram_check_identity('x', 1, null)$q$, 'permission denied');
reset role;

do $$ begin
  assert (select bool_and(array_to_string(proconfig, ',') like '%pg_temp%') from pg_proc
    where proname in ('identity_start', 'identity_status', 'identity_check', 'identity_forget',
                      'telegram_check_identity', 'telegram_answer_identity')
      and pronamespace = 'public'::regnamespace), 'pg_temp in search_path';
end $$;
rollback;
