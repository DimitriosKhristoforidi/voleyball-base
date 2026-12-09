-- A game without a time («время уточним») and one pinned, self-updating
-- Telegram message per game.
-- Design: docs/superpowers/specs/2026-12-09-pinned-reminder-design.md

alter table public.games alter column start_time drop not null;

-- The reminder message of the game in the group chat (the one with the buttons).
alter table public.games add column if not exists tg_message_id bigint;
alter table public.games add column if not exists tg_message_photo boolean not null default false;
alter table public.games add column if not exists tg_with_payment boolean not null default false;
alter table public.games add column if not exists tg_pinned boolean not null default false;
-- Set when something shown in the message changed; scheduled-tasks redraws it.
alter table public.games add column if not exists tg_dirty_at timestamptz;

-- RSVP: a game without a time stays open until the end of its day.
create or replace function public.rsvp_closes_at(p_date date, p_start time)
returns timestamptz language sql immutable as $$
  select case when p_start is null
    then (p_date + 1)::timestamp at time zone 'Asia/Bishkek'
    else (p_date + p_start) at time zone 'Asia/Bishkek' end
$$;

-- Same body as 20261213000000 except the closing moment.
create or replace function public.telegram_rsvp(
  p_game_id uuid,
  p_user_id bigint,
  p_username text,
  p_full_name text,
  p_going boolean
)
returns json language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  nick text := lower(ltrim(btrim(coalesce(p_username, '')), '@'));
  g public.games%rowtype;
  pl public.players%rowtype;
  gp public.game_participants%rowtype;
  going int;
  pos int;
  promo record;
  created boolean := false;
begin
  -- Lock the game: concurrent taps on the last place are serialized.
  select * into g from public.games where id = p_game_id for update;
  -- Closes at the start of the game (no time yet → end of the game day):
  -- after that the admin marks who came, and a late «Не иду» must not cancel
  -- someone who played.
  if not found or g.status = 'cancelled' or public.rsvp_closes_at(g.game_date, g.start_time) <= now() then
    return json_build_object('result', 'closed');
  end if;

  -- 1) by Telegram user id, 2) by nick (then remember the id), 3) «Иду» → new player.
  if p_user_id is not null then
    select * into pl from public.players where telegram_user_id = p_user_id;
  end if;
  if pl.id is null and nick <> '' then
    select * into pl from public.players
      where is_active and lower(ltrim(btrim(telegram_username), '@')) = nick
        -- a card already linked to another Telegram account is someone else
        and (telegram_user_id is null or p_user_id is null)
      order by created_at limit 1;
    if pl.id is not null and pl.telegram_user_id is null and p_user_id is not null then
      update public.players set telegram_user_id = p_user_id where id = pl.id;
    end if;
  end if;
  if pl.id is null then
    if not p_going or (p_user_id is null and nick = '') then
      return json_build_object('result', 'not_found');
    end if;
    insert into public.players (full_name, telegram_username, telegram_user_id, pending_review)
      values (
        coalesce(nullif(btrim(p_full_name), ''), '@' || nullif(nick, ''), 'Игрок из Telegram'),
        nullif(ltrim(btrim(coalesce(p_username, '')), '@'), ''),
        p_user_id,
        true)
      returning * into pl;
    created := true;
  elsif not pl.is_active and p_going then
    -- Came back: an inactive player who signs up is active again.
    update public.players set is_active = true where id = pl.id;
  end if;

  select * into gp from public.game_participants where game_id = g.id and player_id = pl.id;

  if p_going then
    if gp.status in ('confirmed', 'attended') then
      return json_build_object('result', 'already');
    elsif gp.status = 'waitlist' then
      select count(*) into pos from public.game_participants
        where game_id = g.id and status = 'waitlist' and waitlisted_at <= gp.waitlisted_at;
      return json_build_object('result', 'already', 'position', pos);
    elsif gp.status = 'absent' then
      return json_build_object('result', 'marked');
    elsif gp.status = 'invited' then
      -- Already holds a place in the list.
      update public.game_participants set status = 'confirmed', is_billable = true, waitlisted_at = null
        where id = gp.id;
      return json_build_object('result', 'joined');
    end if;

    select count(*) into going from public.game_participants
      where game_id = g.id and status not in ('cancelled', 'absent', 'waitlist');
    if g.max_players is null or going < g.max_players then
      insert into public.game_participants (game_id, player_id, status, is_billable)
        values (g.id, pl.id, 'confirmed', true)
      on conflict (game_id, player_id) do update set status = 'confirmed', is_billable = true, waitlisted_at = null;
      return json_build_object('result', 'joined', 'created', created);
    end if;
    insert into public.game_participants (game_id, player_id, status, is_billable, waitlisted_at)
      values (g.id, pl.id, 'waitlist', false, now())
    on conflict (game_id, player_id) do update set status = 'waitlist', is_billable = false, waitlisted_at = now();
    select count(*) into pos from public.game_participants where game_id = g.id and status = 'waitlist';
    return json_build_object('result', 'waitlist', 'position', pos, 'created', created);
  end if;

  -- «Не иду»
  if gp.status in ('attended', 'absent') then
    return json_build_object('result', 'marked');
  end if;
  insert into public.game_participants (game_id, player_id, status, is_billable)
    values (g.id, pl.id, 'cancelled', false)
  on conflict (game_id, player_id) do update set status = 'cancelled', is_billable = false, waitlisted_at = null;
  if gp.status is null or gp.status not in ('invited', 'confirmed') then
    return json_build_object('result', 'left');
  end if;

  -- A place in the main list was freed: the first in the reserve takes it.
  select count(*) into going from public.game_participants
    where game_id = g.id and status not in ('cancelled', 'absent', 'waitlist');
  if g.max_players is not null and going >= g.max_players then
    return json_build_object('result', 'left');
  end if;
  select w.id, p.full_name, p.telegram_username into promo
    from public.game_participants w join public.players p on p.id = w.player_id
    where w.game_id = g.id and w.status = 'waitlist'
    order by w.waitlisted_at, w.created_at limit 1;
  if not found then
    return json_build_object('result', 'left');
  end if;
  update public.game_participants set status = 'confirmed', is_billable = true, waitlisted_at = null
    where id = promo.id;
  return json_build_object('result', 'left',
    'promoted_name', promo.full_name,
    'promoted_username', nullif(ltrim(btrim(promo.telegram_username), '@'), ''));
end $$;

-- ---------- Mark the pinned message as outdated ----------

-- games: any change except the bookkeeping columns themselves.
create or replace function public.games_mark_tg_dirty()
returns trigger language plpgsql
set search_path = public, pg_temp as $$
declare
  skip constant text[] := array['tg_message_id', 'tg_message_photo', 'tg_with_payment', 'tg_pinned',
    'tg_dirty_at', 'updated_at', 'telegram_reminder_sent_at', 'rating_invite_sent_at', 'rating_nudge_sent_at'];
begin
  if new.tg_message_id is not null
     and (to_jsonb(new) - skip) is distinct from (to_jsonb(old) - skip) then
    new.tg_dirty_at := now();
  end if;
  return new;
end $$;
drop trigger if exists games_mark_tg_dirty on public.games;
create trigger games_mark_tg_dirty before update on public.games
  for each row execute function public.games_mark_tg_dirty();

-- Participants of a game with a message.
create or replace function public.participants_mark_tg_dirty()
returns trigger language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  update public.games set tg_dirty_at = now()
    where id in (
      select (case when tg_op = 'DELETE' then old.game_id else new.game_id end)
      union select (case when tg_op = 'UPDATE' then old.game_id end))
      and tg_message_id is not null;
  return null;
end $$;
drop trigger if exists participants_mark_tg_dirty on public.game_participants;
create trigger participants_mark_tg_dirty after insert or update or delete on public.game_participants
  for each row execute function public.participants_mark_tg_dirty();

-- Venue renamed / moved: recent messages of its games (pinned or not).
create or replace function public.venues_mark_tg_dirty()
returns trigger language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  if (new.name, new.address, new.map_url, new.currency)
     is distinct from (old.name, old.address, old.map_url, old.currency) then
    update public.games set tg_dirty_at = now()
      where venue_id = new.id and tg_message_id is not null and game_date >= public.bishkek_today() - 2;
  end if;
  return null;
end $$;
drop trigger if exists venues_mark_tg_dirty on public.venues;
create trigger venues_mark_tg_dirty after update on public.venues
  for each row execute function public.venues_mark_tg_dirty();

-- Player renamed / new nick: recent messages where they are listed.
create or replace function public.players_mark_tg_dirty()
returns trigger language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  if (new.full_name, new.telegram_username) is distinct from (old.full_name, old.telegram_username) then
    update public.games g set tg_dirty_at = now()
      where g.tg_message_id is not null and g.game_date >= public.bishkek_today() - 2
        and exists (select 1 from public.game_participants p where p.game_id = g.id and p.player_id = new.id);
  end if;
  return null;
end $$;
drop trigger if exists players_mark_tg_dirty on public.players;
create trigger players_mark_tg_dirty after update on public.players
  for each row execute function public.players_mark_tg_dirty();

-- ---------- Claims for scheduled-tasks ----------

-- Outdated messages of recent games; clears the mark (a failed edit sets it again).
create or replace function public.claim_reminder_refreshes()
returns table (game_id uuid, message_id bigint, photo boolean, with_payment boolean)
language sql security definer
set search_path = public, pg_temp as $$
  update public.games g set tg_dirty_at = null
  where g.id in (
    select x.id from public.games x
    where x.tg_dirty_at is not null and x.tg_message_id is not null
      and x.game_date >= public.bishkek_today() - 2
    for update skip locked)
  returning g.id, g.tg_message_id, g.tg_message_photo, g.tg_with_payment
$$;

-- Pinned messages of cancelled or finished games (no time → end of the day).
create or replace function public.claim_reminder_unpins()
returns table (game_id uuid, message_id bigint)
language sql security definer
set search_path = public, pg_temp as $$
  update public.games g set tg_pinned = false
  where g.id in (
    select x.id from public.games x
    where x.tg_pinned and x.tg_message_id is not null
      and (x.status = 'cancelled'
        or coalesce(public.game_end_at(x.game_date, x.start_time, x.end_time),
                    (x.game_date + 1)::timestamp at time zone 'Asia/Bishkek') <= now())
    for update skip locked)
  returning g.id, g.tg_message_id
$$;

revoke all on function public.telegram_rsvp(uuid, bigint, text, text, boolean) from public, anon, authenticated;
grant execute on function public.telegram_rsvp(uuid, bigint, text, text, boolean) to service_role;
revoke all on function public.claim_reminder_refreshes() from public, anon, authenticated;
revoke all on function public.claim_reminder_unpins() from public, anon, authenticated;
grant execute on function public.claim_reminder_refreshes() to service_role;
grant execute on function public.claim_reminder_unpins() to service_role;
revoke all on function public.participants_mark_tg_dirty() from public, anon, authenticated;
revoke all on function public.venues_mark_tg_dirty() from public, anon, authenticated;
revoke all on function public.players_mark_tg_dirty() from public, anon, authenticated;
