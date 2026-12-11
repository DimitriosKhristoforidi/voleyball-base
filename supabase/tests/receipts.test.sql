-- Tests for 20261216000000_payment_receipts.sql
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

insert into auth.users (id, email) values ('a2000000-0000-0000-0000-000000000001', 'admin@example.test');
insert into players (id, full_name, telegram_username, telegram_user_id) values
  ('e2000000-0000-0000-0000-000000000001', 'Аня', 'anya', null),
  ('e2000000-0000-0000-0000-000000000002', 'Боря', 'borya', 222),
  ('e2000000-0000-0000-0000-000000000003', 'Вера', null, null);
insert into games (id, game_date, start_time, end_time, status, total_cost) values
  ('f2000000-0000-0000-0000-000000000001', bishkek_today() - 1, '20:00', '22:00', 'completed', 960);
insert into game_participants (id, game_id, player_id, status, is_billable) values
  ('d2000000-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000001', 'e2000000-0000-0000-0000-000000000001', 'attended', true),
  ('d2000000-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000001', 'e2000000-0000-0000-0000-000000000002', 'attended', true);

\echo '  receipts: player by Telegram id, then by nick (remembering the id), unknown → null'
do $$ declare before bigint := (select count(*) from players); begin
  assert receipt_player(222, null) = 'e2000000-0000-0000-0000-000000000002', 'by id';
  assert receipt_player(111, '@Anya') = 'e2000000-0000-0000-0000-000000000001', 'by nick';
  assert (select telegram_user_id from players where id = 'e2000000-0000-0000-0000-000000000001') = 111, 'id remembered';
  assert receipt_player(333, 'borya') is null, 'nick of a card linked to another account';
  assert receipt_player(444, 'nobody') is null, 'unknown';
  assert (select count(*) from players) = before, 'no players created';
end $$;

\echo '  receipts: same message twice is one receipt; same picture again is a duplicate'
do $$ declare r record; first uuid; begin
  select * into r from receipt_save(1, 10, 111, 'e2000000-0000-0000-0000-000000000001', 'file-a', 'uniq-a', 'image/jpeg');
  assert r.created and not r.duplicate, 'first save';
  first := r.id;
  select * into r from receipt_save(1, 10, 111, 'e2000000-0000-0000-0000-000000000001', 'file-a', 'uniq-a', 'image/jpeg');
  assert not r.created and r.id = first, 'webhook retry returns the same receipt';
  select * into r from receipt_save(1, 11, 222, 'e2000000-0000-0000-0000-000000000002', 'file-b', 'uniq-a', 'image/jpeg');
  assert r.created and r.duplicate, 'forwarded copy is a duplicate';
  assert (select count(*) from payment_receipts) = 2;
  assert (select status from payment_receipts where id = first) = 'new';
end $$;

\echo '  receipts: apply closes the debt once, as a bank transfer from a receipt'
do $$ declare rid uuid; begin
  select id into rid from payment_receipts where telegram_message_id = 10;
  assert receipt_apply(rid, '[{"participant_id":"d2000000-0000-0000-0000-000000000001","add":481,"close":true}]', 'auto_paid', 481);
  assert (select has_paid and paid_amount = 481 and payment_method = 'bank_transfer' and payment_note = 'Чек в Telegram'
    from game_participants where id = 'd2000000-0000-0000-0000-000000000001'), 'paid';
  assert (select status = 'auto_paid' and amount_paid = 481 and participant_ids = array['d2000000-0000-0000-0000-000000000001']::uuid[]
    and answered_at is not null from payment_receipts where id = rid), 'receipt updated';
  assert not receipt_apply(rid, '[{"participant_id":"d2000000-0000-0000-0000-000000000001","add":481,"close":true}]', 'auto_paid', 481), 'second apply refused';
  assert (select paid_amount from game_participants where id = 'd2000000-0000-0000-0000-000000000001') = 481, 'money not doubled';
end $$;

\echo '  receipts: paying an already paid share fails and changes nothing'
do $$ declare rid uuid; begin
  select id into rid from payment_receipts where telegram_message_id = 11;
  perform pg_temp.expect_error(format($q$select receipt_apply(%L,
    '[{"participant_id":"d2000000-0000-0000-0000-000000000002","add":100,"close":false},{"participant_id":"d2000000-0000-0000-0000-000000000001","add":5,"close":true}]',
    'paid_by_choice', 105)$q$, rid), 'already_paid');
  assert (select coalesce(paid_amount, 0) from game_participants where id = 'd2000000-0000-0000-0000-000000000002') = 0, 'rolled back';
  assert (select status from payment_receipts where id = rid) = 'new', 'receipt untouched';
end $$;

\echo '  receipts: partial payment keeps the debt open'
do $$ declare rid uuid; begin
  select id into rid from payment_receipts where telegram_message_id = 11;
  perform receipt_update(rid, 'awaiting_choice', null, 'Сумма 300', array[300]::numeric[], 300, '{"amount":300}'::jsonb, 77);
  assert (select status = 'awaiting_choice' and question_message_id = 77 and amount_shown = 300 from payment_receipts where id = rid);
  assert receipt_apply(rid, '[{"participant_id":"d2000000-0000-0000-0000-000000000002","add":300,"close":false}]', 'paid_by_choice', 300);
  assert (select not has_paid and paid_amount = 300 from game_participants where id = 'd2000000-0000-0000-0000-000000000002'), 'partial';
end $$;

\echo '  receipts: unanswered questions expire after 24 hours'
do $$ declare r record; old_id uuid; fresh_id uuid; begin
  select id into old_id from receipt_save(1, 20, 111, 'e2000000-0000-0000-0000-000000000001', 'f', 'u-20', 'image/png');
  select id into fresh_id from receipt_save(1, 21, 111, 'e2000000-0000-0000-0000-000000000001', 'f', 'u-21', 'image/png');
  perform receipt_update(old_id, 'awaiting_choice', null, null, null, null, null, 501);
  perform receipt_update(fresh_id, 'awaiting_choice', null, null, null, null, null, 502);
  update payment_receipts set created_at = now() - interval '25 hours' where id = old_id;
  select * into r from receipt_expire();
  assert r.id = old_id and r.question_message_id = 501 and r.telegram_chat_id = 1, 'old one expired';
  assert (select status = 'needs_review' and reason = 'Игрок не ответил на вопрос' from payment_receipts where id = old_id);
  assert (select status from payment_receipts where id = fresh_id) = 'awaiting_choice', 'fresh one waits';
  assert (select count(*) from receipt_expire()) = 0, 'claimed once';
end $$;

\echo '  receipts: a final status is never overwritten; null status keeps it'
do $$ declare rid uuid; begin
  insert into payment_receipts (telegram_chat_id, telegram_message_id, file_id, file_unique_id, status)
    values (1, 900, 'f900', 'u900', 'paid_by_choice') returning id into rid;
  perform receipt_update(rid, 'awaiting_choice', null, null, null, null, null, 901);
  assert (select status = 'paid_by_choice' and question_message_id is null from payment_receipts where id = rid), 'paid stays paid';
  update payment_receipts set status = 'awaiting_choice' where id = rid;
  perform receipt_update(rid, null, null, null, null, null, null, 902);
  assert (select status = 'awaiting_choice' and question_message_id = 902 from payment_receipts where id = rid), 'null keeps status';
  delete from payment_receipts where id = rid;
end $$;

\echo '  receipts: a receipt stuck in «new» goes to the admin after 10 minutes'
do $$ declare rid uuid; begin
  insert into payment_receipts (telegram_chat_id, telegram_message_id, file_id, file_unique_id, status, created_at)
    values (1, 910, 'f910', 'u910', 'new', now() - interval '11 minutes') returning id into rid;
  assert not exists (select 1 from receipt_expire() e where e.id = rid), 'no notice for a stuck one';
  assert (select status = 'needs_review' and reason = 'Бот не закончил разбор чека' from payment_receipts where id = rid);
  delete from payment_receipts where id = rid;
end $$;

\echo '  receipts: admin resolves, binding an unknown sender to a player'
do $$ declare unknown uuid; begin
  select id into unknown from receipt_save(1, 30, 999, null, 'f', 'u-30', 'image/jpeg');
  update payment_receipts set status = 'needs_review' where id = unknown;
  perform set_config('request.jwt.claim.sub', 'a2000000-0000-0000-0000-000000000001', true);
  set local role authenticated;
  assert (select count(*) from payment_receipts) >= 1, 'admins read receipts';
  perform resolve_receipt(unknown, 'resolved', 'e2000000-0000-0000-0000-000000000003', array['d2000000-0000-0000-0000-000000000002']::uuid[]);
  reset role;
  assert (select status = 'resolved' and player_id = 'e2000000-0000-0000-0000-000000000003'
    and resolved_by = 'a2000000-0000-0000-0000-000000000001' and resolved_at is not null
    and participant_ids = array['d2000000-0000-0000-0000-000000000002']::uuid[] from payment_receipts where id = unknown);
  assert (select telegram_user_id from players where id = 'e2000000-0000-0000-0000-000000000003') = 999, 'telegram id bound';
end $$;

\echo '  receipts: resolving never steals a Telegram id from another player'
do $$ declare r uuid; begin
  select id into r from receipt_save(1, 31, 222, null, 'f', 'u-31', 'image/jpeg');
  perform resolve_receipt(r, 'dismissed', 'e2000000-0000-0000-0000-000000000003');
  assert (select telegram_user_id from players where id = 'e2000000-0000-0000-0000-000000000003') = 999, 'kept own id';
  assert (select telegram_user_id from players where id = 'e2000000-0000-0000-0000-000000000002') = 222;
end $$;
select pg_temp.expect_error($q$select resolve_receipt((select id from payment_receipts limit 1), 'auto_paid')$q$, 'bad_status');

\echo '  receipts: anon sees nothing, admins cannot call bot functions'
set role anon;
select pg_temp.expect_error('select * from payment_receipts', 'permission denied');
select pg_temp.expect_error($q$select receipt_player(1, 'x')$q$, 'permission denied');
reset role;
set role authenticated;
select pg_temp.expect_error($q$select receipt_player(1, 'x')$q$, 'permission denied');
select pg_temp.expect_error($q$select * from receipt_expire()$q$, 'permission denied');
select pg_temp.expect_error($q$update payment_receipts set status = 'resolved'$q$, 'permission denied');
reset role;

\echo '  receipts: security definer functions pin search_path'
do $$ begin
  assert (select count(*) from pg_proc where proname in ('receipt_player', 'receipt_save', 'receipt_update',
    'receipt_apply', 'receipt_expire', 'resolve_receipt') and prosecdef
    and 'search_path=public, pg_temp' = any(proconfig)) = 6, 'six SECURITY DEFINER functions with search_path';
end $$;
rollback;
