-- Audit fixes:
--  1. «Иду» in Telegram never jumps the reserve; free seats go to the reserve
--     first, in order (FIFO), also when the limit was raised or removed.
--  2. A Telegram nick also finds an inactive card (bot RSVP and receipts).
--  3. merge_players also moves payment receipts.
--  4. Rounds in the public player stats: same 90-day window as attendance.
--  5. start_round refuses a cancelled game.
--  6. Time helpers are stable, not immutable (they depend on the time zone
--     database); rsvp_closes_at is no longer callable by anon.
--  7. Unconfirmed Telegram newcomers (pending_review) are not listed in public stats.
--  8. The automatic rating invite is not sent at night (10:00–22:00 Bishkek).
--
-- Note on privacy: public RPCs (get_public_game, get_public_games) show
-- Telegram nicks of game rosters on purpose: the group sees them in the chat
-- anyway (owner's decision). Older header comments saying otherwise are outdated.

-- ---------- 6. Time helpers: stable ----------

create or replace function public.game_end_at(p_date date, p_start time, p_end time)
returns timestamptz language sql stable as $$
  select (p_date + p_start + case
      when p_end is null then interval '2 hours'
      when p_end > p_start then p_end - p_start
      else p_end - p_start + interval '24 hours'
    end) at time zone 'Asia/Bishkek'
$$;

create or replace function public.rsvp_closes_at(p_date date, p_start time)
returns timestamptz language sql stable as $$
  select case when p_start is null
    then (p_date + 1)::timestamp at time zone 'Asia/Bishkek'
    else (p_date + p_start) at time zone 'Asia/Bishkek' end
$$;
-- Only used inside SECURITY DEFINER functions (run as the owner).
revoke all on function public.rsvp_closes_at(date, time) from public, anon, authenticated;

create or replace function public.board_link_open(p_game_date date, p_status text, p_at timestamptz)
returns boolean language sql stable
set search_path = public, pg_temp as $$
  select p_status <> 'cancelled'
    and (p_at at time zone 'Asia/Bishkek') >= p_game_date::timestamp
    and (p_at at time zone 'Asia/Bishkek') < p_game_date::timestamp + interval '1 day 6 hours'
$$;

-- ---------- 1. Reserve: FIFO ----------

-- Moves the first ones of the reserve into the main list while there are free
-- places (all of them when the game has no limit). Returns who moved, in order.
-- The caller holds the game row lock (telegram_rsvp: select … for update).
create or replace function public.promote_waitlist(p_game_id uuid)
returns table (promoted_participant_id uuid, promoted_full_name text, promoted_username text, promoted_order bigint)
language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  v_max int;
  v_going int;
  v_free int;
begin
  select max_players into v_max from public.games where id = p_game_id;
  select count(*) into v_going from public.game_participants
    where game_id = p_game_id and status not in ('cancelled', 'absent', 'waitlist');
  -- null → no limit (limit null = everyone).
  v_free := case when v_max is null then null else greatest(v_max - v_going, 0) end;
  return query
    with picked as (
      select w.id, row_number() over (order by w.waitlisted_at, w.created_at) as ord
      from public.game_participants w
      where w.game_id = p_game_id and w.status = 'waitlist'
      order by w.waitlisted_at, w.created_at
      limit v_free
    ), moved as (
      update public.game_participants u
        set status = 'confirmed', is_billable = true, waitlisted_at = null
        from picked
        where u.id = picked.id
        returning u.id, u.player_id, picked.ord
    )
    select m.id, p.full_name, nullif(ltrim(btrim(p.telegram_username), '@'), ''), m.ord
    from moved m join public.players p on p.id = m.player_id
    order by m.ord;
end $$;
revoke all on function public.promote_waitlist(uuid) from public, anon, authenticated;

-- Latest body: 20261214000000_pinned_reminder.sql. Changes:
--  * nick lookup also finds inactive cards (active ones first); «Иду» reactivates;
--  * before anyone joins, free places go to the reserve in order: a newcomer
--    with a non-empty reserve goes to its end even if a place is free;
--  * «Иду» from the reserve: the reserve moves up in order; the presser gets
--    'joined' only if their turn came, otherwise 'already' + position;
--  * «Не иду»: every free place goes to the reserve (all of it with no limit).
-- promoted_name/promoted_username: the first one moved up (except the presser),
-- so the bot can announce them.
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
  promo_json jsonb := '{}'::jsonb;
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
      where lower(ltrim(btrim(telegram_username), '@')) = nick
        -- a card already linked to another Telegram account is someone else
        and (telegram_user_id is null or p_user_id is null)
      order by is_active desc, created_at limit 1;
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
    elsif gp.status = 'absent' then
      return json_build_object('result', 'marked');
    elsif gp.status = 'invited' then
      -- Already holds a place in the list.
      update public.game_participants set status = 'confirmed', is_billable = true, waitlisted_at = null
        where id = gp.id;
      return json_build_object('result', 'joined');
    end if;

    -- Free places go to the reserve first, in order.
    select * into promo from public.promote_waitlist(g.id)
      where promoted_participant_id is distinct from gp.id
      order by promoted_order limit 1;
    if found then
      promo_json := jsonb_build_object('promoted_name', promo.promoted_full_name,
        'promoted_username', promo.promoted_username);
    end if;

    if gp.status = 'waitlist' then
      if (select status from public.game_participants where id = gp.id) = 'confirmed' then
        return (jsonb_build_object('result', 'joined') || promo_json)::json;
      end if;
      select count(*) into pos from public.game_participants
        where game_id = g.id and status = 'waitlist' and waitlisted_at <= gp.waitlisted_at;
      return (jsonb_build_object('result', 'already', 'position', pos) || promo_json)::json;
    end if;

    select count(*) into going from public.game_participants
      where game_id = g.id and status not in ('cancelled', 'absent', 'waitlist');
    if (g.max_players is null or going < g.max_players)
       and not exists (select 1 from public.game_participants where game_id = g.id and status = 'waitlist') then
      insert into public.game_participants (game_id, player_id, status, is_billable)
        values (g.id, pl.id, 'confirmed', true)
      on conflict (game_id, player_id) do update set status = 'confirmed', is_billable = true, waitlisted_at = null;
      return (jsonb_build_object('result', 'joined', 'created', created) || promo_json)::json;
    end if;
    insert into public.game_participants (game_id, player_id, status, is_billable, waitlisted_at)
      values (g.id, pl.id, 'waitlist', false, now())
    on conflict (game_id, player_id) do update set status = 'waitlist', is_billable = false, waitlisted_at = now();
    select count(*) into pos from public.game_participants where game_id = g.id and status = 'waitlist';
    return (jsonb_build_object('result', 'waitlist', 'position', pos, 'created', created) || promo_json)::json;
  end if;

  -- «Не иду»
  if gp.status in ('attended', 'absent') then
    return json_build_object('result', 'marked');
  end if;
  insert into public.game_participants (game_id, player_id, status, is_billable)
    values (g.id, pl.id, 'cancelled', false)
  on conflict (game_id, player_id) do update set status = 'cancelled', is_billable = false, waitlisted_at = null;

  -- Free places (this one, or more if the limit was raised/removed) go to the
  -- reserve in order.
  select * into promo from public.promote_waitlist(g.id) order by promoted_order limit 1;
  if not found then
    return json_build_object('result', 'left');
  end if;
  return json_build_object('result', 'left',
    'promoted_name', promo.promoted_full_name,
    'promoted_username', promo.promoted_username);
end $$;
revoke all on function public.telegram_rsvp(uuid, bigint, text, text, boolean) from public, anon, authenticated;
grant execute on function public.telegram_rsvp(uuid, bigint, text, text, boolean) to service_role;

-- ---------- 2. Receipts: inactive cards are found too ----------

-- Latest body: 20261216000000_payment_receipts.sql; the nick lookup no longer
-- requires is_active (active cards first). The card is not reactivated here.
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
    where lower(ltrim(btrim(telegram_username), '@')) = nick
      and (telegram_user_id is null or p_user_id is null)
    order by is_active desc, created_at limit 1;
  if found_id is not null and p_user_id is not null then
    update public.players set telegram_user_id = p_user_id where id = found_id and telegram_user_id is null;
  end if;
  return found_id;
end $$;
revoke all on function public.receipt_player(bigint, text) from public, anon, authenticated;
grant execute on function public.receipt_player(bigint, text) to service_role;

-- ---------- 3. merge_players: receipts move too ----------

-- Latest body: 20261219000000_team_members.sql. New: payment receipts of the
-- duplicate become the kept player's; receipt.participant_ids pointing to a
-- participant row that the merge deletes (both were in the same game) now point
-- to the kept player's row of that game, so the admin still finds the receipt
-- from that row.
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

  -- Round snapshots of the duplicate move to the kept player (or go, if the
  -- kept one is already in that round).
  delete from public.game_round_players rp
    where rp.player_id = p_from
      and exists (select 1 from public.game_round_players x where x.round_id = rp.round_id and x.player_id = p_into);
  update public.game_round_players set player_id = p_into where player_id = p_from;

  -- Team memberships of the duplicate move to the kept player (before the
  -- participant rows go: deleting a participant drops its memberships).
  insert into public.game_team_members (team_id, player_id)
    select team_id, p_into from public.game_team_members where player_id = p_from
    on conflict do nothing;
  delete from public.game_team_members where player_id = p_from;

  -- Receipts: remap participant rows about to be deleted to the kept row of
  -- the same game (duplicates in the array removed, order kept).
  update public.payment_receipts r set participant_ids = (
      select coalesce(array_agg(x.pid order by x.first_ord), '{}')
      from (
        select coalesce(t.id, u.pid) as pid, min(u.ord) as first_ord
        from unnest(r.participant_ids) with ordinality u(pid, ord)
        left join public.game_participants s on s.id = u.pid and s.player_id = p_from
        left join public.game_participants t on t.game_id = s.game_id and t.player_id = p_into
        group by 1
      ) x)
    where exists (
      select 1 from public.game_participants s
      join public.game_participants t on t.game_id = s.game_id and t.player_id = p_into
      where s.player_id = p_from and s.id = any (r.participant_ids));
  update public.payment_receipts set player_id = p_into where player_id = p_from;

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

-- ---------- 5. start_round: not for a cancelled game ----------

create or replace function public.start_round(p_game_id uuid, p_team_a uuid, p_team_b uuid)
returns uuid language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  if exists (select 1 from public.games where id = p_game_id and status = 'cancelled') then
    raise exception 'game cancelled';
  end if;
  if (select count(*) from public.game_teams where id in (p_team_a, p_team_b) and game_id = p_game_id) <> 2 then
    raise exception 'team not in game';
  end if;
  insert into public.game_rounds (game_id, team_a_id, team_b_id)
    values (p_game_id, p_team_a, p_team_b) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.start_round(uuid, uuid, uuid) from public, anon;
grant execute on function public.start_round(uuid, uuid, uuid) to authenticated, service_role;

-- ---------- 7. Public stats without unconfirmed newcomers ----------
-- A player created by «Иду» in Telegram (pending_review) is not listed in
-- public stats and not counted in the group average until the admin confirms
-- or merges them. Their own page (/stats/:id, /me) still opens, and the rating
-- of a game they attended is unchanged (get_rating_session lists everyone who
-- came, so they can rate and be rated): the ratings count once confirmed.

create or replace function public.public_group_avg()
returns json language sql stable security definer
set search_path = public, pg_temp as $$
  select json_build_object(
    'skill_power', round(avg(e.skill_power), 1),
    'skill_speed', round(avg(e.skill_speed), 1),
    'skill_jumping', round(avg(e.skill_jumping), 1),
    'skill_technique', round(avg(e.skill_technique), 1),
    'skill_stamina', round(avg(e.skill_stamina), 1),
    'skill_intelligence', round(avg(e.skill_intelligence), 1),
    'skill_serve', round(avg(e.skill_serve), 1),
    'skill_block', round(avg(e.skill_block), 1),
    'skill_set', round(avg(e.skill_set), 1),
    'skill_attack', round(avg(e.skill_attack), 1),
    'skill_reception', round(avg(e.skill_reception), 1)
  )
  from player_effective_skills() e
  join players p on p.id = e.player_id
  where p.is_active and not p.pending_review
$$;
revoke all on function public.public_group_avg() from public, anon, authenticated;

create or replace function public.get_public_stats()
returns json language sql stable security definer
set search_path = public, pg_temp as $$
  select json_build_object(
    'players', coalesce((
      select json_agg(s.data order by s.data->>'full_name')
      from public_player_stats() s
      join players p on p.id = s.player_id
      where s.is_active and not p.pending_review
    ), '[]'::json),
    'group_avg', public_group_avg()
  )
$$;
revoke all on function public.get_public_stats() from public;
grant execute on function public.get_public_stats() to anon, authenticated;

-- ---------- 4 + 7. Public player: rounds window, partners ----------
-- Latest body: 20261217000000_game_rounds.sql. Rounds: games from
-- today − 90 to today (as attendance); partners: no unconfirmed newcomers.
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
    'group_avg', public.public_group_avg()::jsonb,
    'rounds', (
      with mine as (
        select r.id, rp.team_id,
          case when rp.team_id = r.team_a_id then r.score_a > r.score_b else r.score_b > r.score_a end as won
        from public.game_round_players rp
        join public.game_rounds r on r.id = rp.round_id
        join public.games g on g.id = r.game_id
        where rp.player_id = p_player_id and r.status = 'finished'
          and g.status <> 'cancelled'
          and g.game_date >= public.bishkek_today() - 90 and g.game_date <= public.bishkek_today()
      )
      select jsonb_build_object(
        'played', (select count(*) from mine),
        'won', (select count(*) from mine where won),
        'partners', coalesce((
          select jsonb_agg(jsonb_build_object('player_id', t.player_id, 'full_name', t.full_name,
            'played', t.played, 'won', t.won) order by t.won::numeric / t.played desc, t.played desc)
          from (
            select p.id as player_id, p.full_name, count(*) as played, count(*) filter (where m.won) as won
            from mine m
            join public.game_round_players rp2 on rp2.round_id = m.id and rp2.team_id = m.team_id
            join public.players p on p.id = rp2.player_id
            where rp2.player_id <> p_player_id and not p.pending_review
            group by p.id, p.full_name
            having count(*) >= 5
            order by count(*) filter (where m.won)::numeric / count(*) desc, count(*) desc
            limit 3
          ) t
        ), '[]'::jsonb)
      )
    )
  ))::json
  from public.public_player_stats() s
  where s.player_id = p_player_id
$$;
revoke all on function public.get_public_player(uuid) from public;
grant execute on function public.get_public_player(uuid) to anon, authenticated;

-- ---------- 8. Rating invite: not at night ----------

-- Latest body: 20261212000100_bot_features.sql + only 10:00–22:00 Bishkek.
-- An invite due at night waits for 10:00 (the window is open until the end of
-- game day + 2, so the next morning is always inside it).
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
      and (now() at time zone 'Asia/Bishkek')::time between time '10:00' and time '22:00'
    for update skip locked)
  returning g.id
$$;

-- Nudge: from 10:00 of the day after the invite (and after the game), so an
-- invite postponed to the next morning is not followed by a nudge the same day
-- (it comes the morning after, still inside the window). ≥2 h after the invite,
-- never at night.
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
      and ((greatest(x.game_date, (x.rating_invite_sent_at at time zone 'Asia/Bishkek')::date) + 1)
           + time '10:00') at time zone 'Asia/Bishkek' <= now()
      -- Not at night: only between 10:00 and 22:00 Bishkek time.
      and (now() at time zone 'Asia/Bishkek')::time between time '10:00' and time '22:00'
    for update skip locked)
  returning g.id
$$;
revoke all on function public.claim_rating_invites(), public.claim_rating_nudges() from public, anon, authenticated;
grant execute on function public.claim_rating_invites(), public.claim_rating_nudges() to service_role;
