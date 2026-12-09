-- Newcomers from Telegram: «Иду» from someone who isn't in the players list
-- creates the player and signs them up; the admin then confirms or merges a
-- duplicate. Players are also matched by their permanent Telegram user id, so
-- people without a @nick (or who changed it) are recognised.

alter table public.players add column if not exists telegram_user_id bigint;
alter table public.players add column if not exists pending_review boolean not null default false;
create unique index if not exists players_telegram_user_id_key
  on public.players (telegram_user_id) where telegram_user_id is not null;

drop function if exists public.telegram_rsvp(uuid, text, boolean);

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
  -- Closes at the start of the game: after that the admin marks who came,
  -- and a late «Не иду» must not cancel someone who played.
  if not found or g.status = 'cancelled'
     or (g.game_date + g.start_time) at time zone 'Asia/Bishkek' <= now() then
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

revoke all on function public.telegram_rsvp(uuid, bigint, text, text, boolean) from public, anon, authenticated;
grant execute on function public.telegram_rsvp(uuid, bigint, text, text, boolean) to service_role;

-- Merge a duplicate (usually a newcomer from Telegram) into an existing player:
-- games, ratings and the Telegram link move over, the duplicate is deleted.
-- Where both have a row (same game, same submission) the target's row wins.
create or replace function public.merge_players(p_from uuid, p_into uuid)
returns void language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  src public.players%rowtype;
begin
  if p_from = p_into then
    raise exception 'cannot merge a player into itself';
  end if;
  perform 1 from public.players where id in (p_from, p_into) order by id for update;
  select * into src from public.players where id = p_from;
  if not found or not exists (select 1 from public.players where id = p_into) then
    raise exception 'player not found';
  end if;

  delete from public.game_participants s
    where s.player_id = p_from
      and exists (select 1 from public.game_participants t where t.game_id = s.game_id and t.player_id = p_into);
  update public.game_participants set player_id = p_into where player_id = p_from;

  -- Submissions written by the duplicate.
  delete from public.rating_submissions s
    where s.rater_id = p_from
      and exists (select 1 from public.rating_submissions t where t.game_id = s.game_id and t.rater_id = p_into);
  update public.rating_submissions set rater_id = p_into where rater_id = p_from;

  -- Ratings received by the duplicate; nobody rates themselves.
  delete from public.player_ratings r
    where r.ratee_id = p_from
      and (exists (select 1 from public.player_ratings t where t.submission_id = r.submission_id and t.ratee_id = p_into)
        or exists (select 1 from public.rating_submissions s where s.id = r.submission_id and s.rater_id = p_into));
  update public.player_ratings set ratee_id = p_into where ratee_id = p_from;
  delete from public.player_ratings r
    using public.rating_submissions s
    where s.id = r.submission_id and s.rater_id = p_into and r.ratee_id = p_into;

  delete from public.players where id = p_from;
  update public.players set
    telegram_user_id = coalesce(telegram_user_id, src.telegram_user_id),
    telegram_username = coalesce(nullif(btrim(telegram_username), ''), src.telegram_username),
    is_active = true,
    pending_review = false
  where id = p_into;
end $$;

revoke all on function public.merge_players(uuid, uuid) from public, anon;
grant execute on function public.merge_players(uuid, uuid) to authenticated, service_role;
