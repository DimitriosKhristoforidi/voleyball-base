-- Tests for 20261214000000_pinned_reminder.sql
\set QUIET on
begin;
insert into venues (id, name) values ('d2000000-0000-0000-0000-000000000001', 'Зал');
insert into players (id, full_name, telegram_username) values
  ('e2000000-0000-0000-0000-000000000001', 'Аня', 'anya');
insert into games (id, game_date, start_time, end_time, status, venue_id) values
  ('f2000000-0000-0000-0000-000000000001', bishkek_today(), null, null, 'planned', null),
  ('f2000000-0000-0000-0000-000000000002', bishkek_today() + 3, '20:00', '22:00', 'planned', 'd2000000-0000-0000-0000-000000000001'),
  ('f2000000-0000-0000-0000-000000000003', bishkek_today() - 1, null, null, 'planned', null);

\echo '  no time: RSVP open until the end of the game day, no rating invite'
do $$ declare r json; begin
  r := telegram_rsvp('f2000000-0000-0000-0000-000000000001', 1, 'anya', 'Аня', true);
  assert r->>'result' = 'joined', r::text;
  assert telegram_rsvp('f2000000-0000-0000-0000-000000000003', 1, 'anya', 'Аня', true)->>'result' = 'closed';
  update game_participants set status = 'attended' where game_id = 'f2000000-0000-0000-0000-000000000003';
  insert into game_participants (game_id, player_id, status) values
    ('f2000000-0000-0000-0000-000000000003', 'e2000000-0000-0000-0000-000000000001', 'attended');
  assert not ('f2000000-0000-0000-0000-000000000003'::uuid in (select claim_rating_invites())), 'waits for a time';
end $$;

\echo '  changes mark the message outdated; bookkeeping columns do not'
do $$ declare d timestamptz; begin
  -- no message yet → nothing to mark
  update games set notes = 'x' where id = 'f2000000-0000-0000-0000-000000000002';
  assert (select tg_dirty_at from games where id = 'f2000000-0000-0000-0000-000000000002') is null;
  update games set tg_message_id = 100, tg_pinned = true where id = 'f2000000-0000-0000-0000-000000000002';
  assert (select tg_dirty_at from games where id = 'f2000000-0000-0000-0000-000000000002') is null, 'tg_* only';
  update games set start_time = '21:00' where id = 'f2000000-0000-0000-0000-000000000002';
  assert (select tg_dirty_at from games where id = 'f2000000-0000-0000-0000-000000000002') is not null, 'game edit';
end $$;
do $$ begin
  perform claim_reminder_refreshes();
  assert (select tg_dirty_at from games where id = 'f2000000-0000-0000-0000-000000000002') is null, 'claimed';
  insert into game_participants (game_id, player_id, status) values
    ('f2000000-0000-0000-0000-000000000002', 'e2000000-0000-0000-0000-000000000001', 'confirmed');
  assert (select tg_dirty_at from games where id = 'f2000000-0000-0000-0000-000000000002') is not null, 'participant';
  perform claim_reminder_refreshes();
  update venues set address = 'ул. Новая' where id = 'd2000000-0000-0000-0000-000000000001';
  assert (select tg_dirty_at from games where id = 'f2000000-0000-0000-0000-000000000002') is not null, 'venue';
  perform claim_reminder_refreshes();
  update players set full_name = 'Анна' where id = 'e2000000-0000-0000-0000-000000000001';
  assert (select tg_dirty_at from games where id = 'f2000000-0000-0000-0000-000000000002') is not null, 'player';
  perform claim_reminder_refreshes();
  update players set phone = '1' where id = 'e2000000-0000-0000-0000-000000000001';
  assert (select tg_dirty_at from games where id = 'f2000000-0000-0000-0000-000000000002') is null, 'phone is not shown';
  delete from game_participants where game_id = 'f2000000-0000-0000-0000-000000000002';
  assert (select tg_dirty_at from games where id = 'f2000000-0000-0000-0000-000000000002') is not null, 'delete';
end $$;

\echo '  refresh claim returns message details once'
do $$ declare n int; begin
  select count(*) into n from claim_reminder_refreshes() c
    where c.game_id = 'f2000000-0000-0000-0000-000000000002' and c.message_id = 100;
  assert n = 1;
  assert (select count(*) from claim_reminder_refreshes()) = 0;
end $$;

\echo '  unpin: cancelled and finished games, not upcoming ones'
do $$ declare ids uuid[]; begin
  update games set tg_message_id = 200, tg_pinned = true where id = 'f2000000-0000-0000-0000-000000000003';
  ids := array(select game_id from claim_reminder_unpins());
  assert ids = array['f2000000-0000-0000-0000-000000000003'::uuid], 'yesterday without a time is over: ' || ids::text;
  update games set status = 'cancelled' where id = 'f2000000-0000-0000-0000-000000000002';
  ids := array(select game_id from claim_reminder_unpins());
  assert ids = array['f2000000-0000-0000-0000-000000000002'::uuid], ids::text;
  assert (select count(*) from claim_reminder_unpins()) = 0, 'once';
end $$;

\echo '  bot-only functions'
set role authenticated;
do $$ begin
  begin perform claim_reminder_refreshes(); raise exception 'no error';
  exception when insufficient_privilege then null; end;
  begin perform claim_reminder_unpins(); raise exception 'no error';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

rollback;
