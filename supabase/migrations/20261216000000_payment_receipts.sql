-- Payment receipts sent to the bot in a private chat (spec 2026-12-11-receipts-bot).
-- Files stay in Telegram (file_id); here only what the bot read and decided.
-- The bot writes through service_role functions; admins read and resolve.

create table if not exists public.payment_receipts (
  id uuid primary key default gen_random_uuid(),
  player_id uuid references public.players (id) on delete set null,
  telegram_user_id bigint,
  telegram_chat_id bigint not null,
  telegram_message_id bigint not null,
  file_id text not null,
  file_unique_id text not null,
  mime text,
  ocr_text text,
  amounts_found numeric[],
  amount_shown numeric,
  options jsonb,
  question_message_id bigint,
  status text not null default 'new' check (status in (
    'new', 'auto_paid', 'awaiting_choice', 'paid_by_choice', 'needs_review', 'no_debt', 'resolved', 'dismissed'
  )),
  reason text,
  participant_ids uuid[] not null default '{}',
  amount_paid numeric,
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null,
  resolved_at timestamptz,
  constraint payment_receipts_message_unique unique (telegram_chat_id, telegram_message_id)
);

create index if not exists payment_receipts_file_unique_idx on public.payment_receipts (file_unique_id);
create index if not exists payment_receipts_status_idx on public.payment_receipts (status);
create index if not exists payment_receipts_participants_idx on public.payment_receipts using gin (participant_ids);

alter table public.payment_receipts enable row level security;
revoke all on public.payment_receipts from anon, authenticated;
grant select on public.payment_receipts to authenticated;
drop policy if exists payment_receipts_admin_read on public.payment_receipts;
create policy payment_receipts_admin_read on public.payment_receipts for select to authenticated using (true);

-- Who sent it: Telegram id first, then the nick of a card not linked to another account
-- (the id is remembered). Never creates players.
create or replace function public.receipt_player(p_user_id bigint, p_username text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  nick text := lower(ltrim(btrim(coalesce(p_username, '')), '@'));
  found_id uuid;
begin
  if p_user_id is not null then
    select id into found_id from public.players where telegram_user_id = p_user_id;
    if found_id is not null then return found_id; end if;
  end if;
  if nick = '' then return null; end if;
  select id into found_id from public.players
    where is_active and lower(ltrim(btrim(telegram_username), '@')) = nick
      and (telegram_user_id is null or p_user_id is null)
    order by created_at limit 1;
  if found_id is not null and p_user_id is not null then
    update public.players set telegram_user_id = p_user_id where id = found_id and telegram_user_id is null;
  end if;
  return found_id;
end $$;

-- Saves a receipt once per Telegram message (webhook retries return the same row).
-- duplicate: the same picture (file_unique_id) came in another message before.
create or replace function public.receipt_save(
  p_chat_id bigint, p_message_id bigint, p_user_id bigint, p_player_id uuid,
  p_file_id text, p_file_unique_id text, p_mime text
)
returns table (id uuid, created boolean, duplicate boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_id uuid;
begin
  insert into public.payment_receipts as r
    (telegram_chat_id, telegram_message_id, telegram_user_id, player_id, file_id, file_unique_id, mime)
  values (p_chat_id, p_message_id, p_user_id, p_player_id, p_file_id, p_file_unique_id, p_mime)
  on conflict on constraint payment_receipts_message_unique do nothing
  returning r.id into new_id;

  if new_id is null then
    return query select r.id, false, false from public.payment_receipts r
      where r.telegram_chat_id = p_chat_id and r.telegram_message_id = p_message_id;
    return;
  end if;
  return query select new_id, true, exists (
    select 1 from public.payment_receipts r where r.file_unique_id = p_file_unique_id and r.id <> new_id
  );
end $$;

-- What the bot read and decided (no money moves here).
create or replace function public.receipt_update(
  p_id uuid, p_status text, p_reason text default null, p_ocr_text text default null,
  p_amounts numeric[] default null, p_amount_shown numeric default null,
  p_options jsonb default null, p_question_message_id bigint default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Only an open receipt changes: a late write never undoes a payment or a review.
  -- p_status null keeps the status (e.g. storing the question message id).
  update public.payment_receipts set
    status = coalesce(p_status, status),
    reason = coalesce(p_reason, reason),
    ocr_text = coalesce(p_ocr_text, ocr_text),
    amounts_found = coalesce(p_amounts, amounts_found),
    amount_shown = coalesce(p_amount_shown, amount_shown),
    options = coalesce(p_options, options),
    question_message_id = coalesce(p_question_message_id, question_message_id),
    answered_at = case when coalesce(p_status, status) in ('awaiting_choice', 'new') then answered_at else coalesce(answered_at, now()) end
  where id = p_id and status in ('new', 'awaiting_choice');
end $$;

-- Marks payments from a receipt, all or nothing. false: the receipt was already handled.
-- Raises already_paid when a share got paid in the meantime (nothing is written).
create or replace function public.receipt_apply(p_id uuid, p_items jsonb, p_status text, p_amount numeric)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  cur text;
  item jsonb;
  ids uuid[] := '{}';
begin
  if p_status not in ('auto_paid', 'paid_by_choice') then raise exception 'bad_status'; end if;
  select status into cur from public.payment_receipts where id = p_id for update;
  if cur is null or cur not in ('new', 'awaiting_choice') then return false; end if;

  for item in select * from jsonb_array_elements(p_items) loop
    update public.game_participants set
      paid_amount = coalesce(paid_amount, 0) + (item->>'add')::numeric,
      has_paid = has_paid or (item->>'close')::boolean,
      payment_method = 'bank_transfer',
      payment_note = 'Чек в Telegram'
    where id = (item->>'participant_id')::uuid and not has_paid;
    if not found then raise exception 'already_paid'; end if;
    ids := ids || (item->>'participant_id')::uuid;
  end loop;

  update public.payment_receipts set
    status = p_status, participant_ids = ids, amount_paid = p_amount, answered_at = now()
  where id = p_id;
  return true;
end $$;

-- Questions nobody answered for 24 hours go to the admin; returned once so the bot
-- can remove the buttons. Receipts the bot never finished (still «new» after 10
-- minutes: the worker died) go to the admin silently.
create or replace function public.receipt_expire()
returns table (id uuid, telegram_chat_id bigint, question_message_id bigint)
language sql
security definer
set search_path = public, pg_temp
as $$
  with stuck as (
    update public.payment_receipts s set
      status = 'needs_review', reason = 'Бот не закончил разбор чека', answered_at = now()
    where s.status = 'new' and s.created_at < now() - interval '10 minutes'
    returning s.id
  )
  update public.payment_receipts r set
    status = 'needs_review', reason = 'Игрок не ответил на вопрос', answered_at = now()
  where r.status = 'awaiting_choice' and r.created_at < now() - interval '24 hours'
  returning r.id, r.telegram_chat_id, r.question_message_id;
$$;

-- Admin closes a receipt. With a player: the receipt is theirs and their card learns
-- the sender's Telegram id (only if the card has none and nobody else has it).
create or replace function public.resolve_receipt(
  p_id uuid, p_status text, p_player_id uuid default null, p_participant_ids uuid[] default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  tg bigint;
begin
  if p_status not in ('resolved', 'dismissed') then raise exception 'bad_status'; end if;
  update public.payment_receipts set
    status = p_status,
    player_id = coalesce(p_player_id, player_id),
    participant_ids = coalesce(p_participant_ids, participant_ids),
    resolved_by = auth.uid(),
    resolved_at = now()
  where id = p_id
  returning telegram_user_id into tg;
  if not found then raise exception 'not_found'; end if;

  if p_player_id is not null and tg is not null
     and not exists (select 1 from public.players where telegram_user_id = tg) then
    update public.players set telegram_user_id = tg where id = p_player_id and telegram_user_id is null;
  end if;
end $$;

revoke all on function public.receipt_player(bigint, text) from public, anon, authenticated;
revoke all on function public.receipt_save(bigint, bigint, bigint, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.receipt_update(uuid, text, text, text, numeric[], numeric, jsonb, bigint) from public, anon, authenticated;
revoke all on function public.receipt_apply(uuid, jsonb, text, numeric) from public, anon, authenticated;
revoke all on function public.receipt_expire() from public, anon, authenticated;
revoke all on function public.resolve_receipt(uuid, text, uuid, uuid[]) from public, anon;
grant execute on function public.receipt_player(bigint, text) to service_role;
grant execute on function public.receipt_save(bigint, bigint, bigint, uuid, text, text, text) to service_role;
grant execute on function public.receipt_update(uuid, text, text, text, numeric[], numeric, jsonb, bigint) to service_role;
grant execute on function public.receipt_apply(uuid, jsonb, text, numeric) to service_role;
grant execute on function public.receipt_expire() to service_role;
grant execute on function public.resolve_receipt(uuid, text, uuid, uuid[]) to authenticated, service_role;
grant select, insert, update, delete on public.payment_receipts to service_role;
