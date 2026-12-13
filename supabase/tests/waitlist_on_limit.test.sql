-- Tests for 20261223000000_waitlist_on_limit.sql
\set QUIET on
begin;
create or replace function pg_temp.st(g uuid, p uuid) returns text language sql as $$
  select status::text from game_participants where game_id = g and player_id = p
$$;

insert into players (id, full_name) values
  ('9c000000-0000-0000-0000-000000000001', 'Идёт'),
  ('9c000000-0000-0000-0000-000000000002', 'Резерв1'),
  ('9c000000-0000-0000-0000-000000000003', 'Резерв2'),
  ('9c000000-0000-0000-0000-000000000004', 'Резерв3');
insert into games (id, game_date, start_time, end_time, status, max_players) values
  ('9d000000-0000-0000-0000-000000000001', bishkek_today() + 1, '20:00', '22:00', 'planned', 1),
  ('9d000000-0000-0000-0000-000000000002', bishkek_today() - 1, '20:00', '22:00', 'planned', 1),
  ('9d000000-0000-0000-0000-000000000003', bishkek_today() + 1, '20:00', '22:00', 'cancelled', 1);
insert into game_participants (game_id, player_id, status, is_billable, waitlisted_at)
  select g, p, s::participant_status, s <> 'waitlist', w
  from (values
    ('9c000000-0000-0000-0000-000000000001'::uuid, 'confirmed', null::timestamptz),
    ('9c000000-0000-0000-0000-000000000002'::uuid, 'waitlist', now() - interval '3 hours'),
    ('9c000000-0000-0000-0000-000000000003'::uuid, 'waitlist', now() - interval '2 hours'),
    ('9c000000-0000-0000-0000-000000000004'::uuid, 'waitlist', now() - interval '1 hour')
  ) v(p, s, w)
  cross join (values ('9d000000-0000-0000-0000-000000000001'::uuid), ('9d000000-0000-0000-0000-000000000002'::uuid),
    ('9d000000-0000-0000-0000-000000000003'::uuid)) gg(g);

\echo '  limit: raising it moves the reserve up in order; lowering moves nobody'
do $$ declare g uuid := '9d000000-0000-0000-0000-000000000001'; begin
  update games set max_players = 2 where id = g;
  assert pg_temp.st(g, '9c000000-0000-0000-0000-000000000002') = 'confirmed';
  assert pg_temp.st(g, '9c000000-0000-0000-0000-000000000003') = 'waitlist';
  assert (select is_billable and waitlisted_at is null from game_participants
    where game_id = g and player_id = '9c000000-0000-0000-0000-000000000002');
  update games set max_players = 1 where id = g;
  assert pg_temp.st(g, '9c000000-0000-0000-0000-000000000002') = 'confirmed';
  assert pg_temp.st(g, '9c000000-0000-0000-0000-000000000003') = 'waitlist';
  update games set venue_id = venue_id where id = g;  -- other columns: nothing
  assert pg_temp.st(g, '9c000000-0000-0000-0000-000000000003') = 'waitlist';
  update games set max_players = null where id = g;   -- no limit: the whole reserve
  assert not exists (select 1 from game_participants where game_id = g and status = 'waitlist');
end $$;

\echo '  limit: a game already started or cancelled keeps its reserve'
do $$ begin
  update games set max_players = 5 where id in ('9d000000-0000-0000-0000-000000000002', '9d000000-0000-0000-0000-000000000003');
  assert (select count(*) from game_participants
    where game_id in ('9d000000-0000-0000-0000-000000000002', '9d000000-0000-0000-0000-000000000003')
      and status = 'waitlist') = 6;
end $$;

\echo '  limit: the trigger function is closed to clients'
do $$ begin
  assert not has_function_privilege('anon', 'public.games_promote_waitlist_on_limit()', 'execute');
  assert not has_function_privilege('authenticated', 'public.games_promote_waitlist_on_limit()', 'execute');
end $$;

rollback;
