-- Telegram bot: «Иду / Не иду» with a reserve, automatic rating invite and
-- next-morning nudge, public reserve list, monthly rating history.
-- Design: docs/superpowers/specs/2026-12-09-bot-and-extras-design.md
--
-- "Going" = every participant except cancelled / absent / waitlist, the same
-- as «Идут N» in the admin app. The bot functions are for the service role only.

alter table public.games add column if not exists rating_invite_sent_at timestamptz;
alter table public.games add column if not exists rating_nudge_sent_at timestamptz;

-- Local (Bishkek) end of a game as a moment in time. No end time → start + 2 h;
-- an end time before the start means the game ends after midnight.
create or replace function public.game_end_at(p_date date, p_start time, p_end time)
returns timestamptz language sql immutable as $$
  select (p_date + p_start + case
      when p_end is null then interval '2 hours'
      when p_end > p_start then p_end - p_start
      else p_end - p_start + interval '24 hours'
    end) at time zone 'Asia/Bishkek'
$$;

-- Games that already ended before this migration count as handled: the admin
-- may have sent the invite by hand, and the group must not get it twice.
update public.games set rating_invite_sent_at = now(), rating_nudge_sent_at = now()
  where rating_invite_sent_at is null
    and public.game_end_at(game_date, start_time, end_time) <= now();

create or replace function public.telegram_rsvp(p_game_id uuid, p_username text, p_going boolean)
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
begin
  if nick = '' then
    return json_build_object('result', 'not_found');
  end if;
  -- Lock the game: concurrent taps on the last place are serialized.
  select * into g from public.games where id = p_game_id for update;
  -- Closes at the start of the game: after that the admin marks who came,
  -- and a late «Не иду» must not cancel someone who played.
  if not found or g.status = 'cancelled'
     or (g.game_date + g.start_time) at time zone 'Asia/Bishkek' <= now() then
    return json_build_object('result', 'closed');
  end if;
  select * into pl from public.players
    where is_active and lower(ltrim(btrim(telegram_username), '@')) = nick
    order by created_at limit 1;
  if not found then
    return json_build_object('result', 'not_found');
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
      return json_build_object('result', 'joined');
    end if;
    insert into public.game_participants (game_id, player_id, status, is_billable, waitlisted_at)
      values (g.id, pl.id, 'waitlist', false, now())
    on conflict (game_id, player_id) do update set status = 'waitlist', is_billable = false, waitlisted_at = now();
    select count(*) into pos from public.game_participants where game_id = g.id and status = 'waitlist';
    return json_build_object('result', 'waitlist', 'position', pos);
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

-- Games whose rating invite is due: 30 min after the end, window open, someone
-- marked attended. Marks them as sent before returning, so a parallel or
-- repeated call never sends twice (release_rating_claim undoes a failed send).
create or replace function public.claim_rating_invites()
returns setof uuid language sql security definer
set search_path = public, pg_temp as $$
  update public.games g set rating_invite_sent_at = now()
  where g.id in (
    select x.id from public.games x
    where x.rating_invite_sent_at is null
      and public.rating_window(x.game_date, x.status) = 'open'
      and public.game_end_at(x.game_date, x.start_time, x.end_time) + interval '30 minutes' <= now()
      and exists (select 1 from public.game_participants p where p.game_id = x.id and p.status = 'attended')
    for update skip locked)
  returning g.id
$$;

-- Next-morning nudge: from 10:00 the day after the game, at least 2 h after the
-- invite, never at night (10:00–22:00 Bishkek).
create or replace function public.claim_rating_nudges()
returns setof uuid language sql security definer
set search_path = public, pg_temp as $$
  update public.games g set rating_nudge_sent_at = now()
  where g.id in (
    select x.id from public.games x
    where x.rating_invite_sent_at is not null
      and x.rating_invite_sent_at <= now() - interval '2 hours'
      and x.rating_nudge_sent_at is null
      and public.rating_window(x.game_date, x.status) = 'open'
      and ((x.game_date + 1) + time '10:00') at time zone 'Asia/Bishkek' <= now()
      -- Not at night: only between 10:00 and 22:00 Bishkek time.
      and (now() at time zone 'Asia/Bishkek')::time between time '10:00' and time '22:00'
    for update skip locked)
  returning g.id
$$;

create or replace function public.release_rating_claim(p_game_id uuid, p_kind text)
returns void language sql security definer
set search_path = public, pg_temp as $$
  update public.games set
    rating_invite_sent_at = case when p_kind = 'invite' then null else rating_invite_sent_at end,
    rating_nudge_sent_at = case when p_kind = 'nudge' then null else rating_nudge_sent_at end
  where id = p_game_id
$$;

revoke all on function public.telegram_rsvp(uuid, text, boolean), public.claim_rating_invites(),
  public.claim_rating_nudges(), public.release_rating_claim(uuid, text),
  public.game_end_at(date, time, time) from public, anon, authenticated;
grant execute on function public.telegram_rsvp(uuid, text, boolean), public.claim_rating_invites(),
  public.claim_rating_nudges(), public.release_rating_claim(uuid, text) to service_role;

-- Public game page: the going list without those who declined, plus the reserve in order.
create or replace function public.get_public_game(p_game_id uuid)
returns json language sql stable security definer
set search_path = public, pg_temp as $$
  select json_build_object(
    'id', g.id,
    'title', g.title,
    'game_date', g.game_date,
    'start_time', g.start_time,
    'end_time', g.end_time,
    'status', g.status,
    'max_players', g.max_players,
    'venue', case when v.id is not null then
      json_build_object('name', v.name, 'address', v.address, 'map_url', v.map_url) end,
    'players', coalesce((
      select json_agg(json_build_object('full_name', pl.full_name, 'telegram_username', pl.telegram_username)
        order by gp.created_at)
      from public.game_participants gp join public.players pl on pl.id = gp.player_id
      where gp.game_id = g.id and gp.status not in ('cancelled', 'absent', 'waitlist')
    ), '[]'::json),
    'reserve', coalesce((
      select json_agg(json_build_object('full_name', pl.full_name, 'telegram_username', pl.telegram_username)
        order by gp.waitlisted_at, gp.created_at)
      from public.game_participants gp join public.players pl on pl.id = gp.player_id
      where gp.game_id = g.id and gp.status = 'waitlist'
    ), '[]'::json)
  )
  from public.games g left join public.venues v on v.id = g.venue_id
  where g.id = p_game_id
$$;
revoke all on function public.get_public_game(uuid) from public;
grant execute on function public.get_public_game(uuid) to anon, authenticated;

-- Public player: + monthly rating history (by game date, last 12 months).
create or replace function public.get_public_player(p_player_id uuid)
returns json language sql stable security definer
set search_path = public, pg_temp as $$
  select (s.data::jsonb || jsonb_build_object(
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('game_date', r.game_date, 'attended', r.attended) order by r.game_date desc)
      from (
        select g.game_date, exists (
          select 1 from public.game_participants gp
          where gp.game_id = g.id and gp.player_id = p_player_id and gp.status = 'attended'
        ) as attended
        from public.games g
        where g.status <> 'cancelled' and g.game_date <= public.bishkek_today()
        order by g.game_date desc, g.start_time desc
        limit 12
      ) r
    ), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('month', m.month, 'rating', m.rating, 'count', m.cnt) order by m.month)
      from (
        select to_char(g.game_date, 'YYYY-MM') as month,
          round(avg((pr.skill_power + pr.skill_speed + pr.skill_jumping + pr.skill_technique + pr.skill_stamina
            + pr.skill_intelligence + pr.skill_serve + pr.skill_block + pr.skill_set + pr.skill_attack
            + pr.skill_reception) / 11.0), 1) as rating,
          count(*) as cnt
        from public.player_ratings pr join public.games g on g.id = pr.game_id
        where pr.ratee_id = p_player_id and g.status <> 'cancelled'
          and g.game_date > public.bishkek_today() - interval '12 months'
        group by 1
      ) m
      -- Same privacy rule as skills: nothing for «мало оценок», and a month
      -- needs ≥3 ratings so one rater's scores can't be read off the chart.
      where m.cnt >= 3 and s.data::jsonb->>'source' <> 'none'
    ), '[]'::jsonb),
    'group_avg', public.public_group_avg()::jsonb
  ))::json
  from public.public_player_stats() s
  where s.player_id = p_player_id
$$;
revoke all on function public.get_public_player(uuid) from public;
grant execute on function public.get_public_player(uuid) to anon, authenticated;

-- Pin search_path of the production-only notify_new_user_webhook(), if present.
do $$ declare f regprocedure; begin
  for f in select oid::regprocedure from pg_proc
    where proname = 'notify_new_user_webhook' and pronamespace = 'public'::regnamespace
  loop
    execute format('alter function %s set search_path = public, pg_temp', f);
  end loop;
end $$;
