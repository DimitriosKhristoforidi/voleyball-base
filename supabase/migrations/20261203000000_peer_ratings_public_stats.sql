-- Peer ratings after a game + public (no-login) stats.
-- Design: docs/superpowers/specs/2026-12-03-peer-ratings-and-public-stats-design.md
--
-- rating_submissions: one row per (game, rater) — the "rate once" guarantee.
-- player_ratings:     one row per rated player in a submission, 11 skills 1..5.
-- player_effective_skills(): peer average over 90 days when a player has
--   >= 3 ratings, otherwise the manual players.skill_* values.
-- Public RPCs (anon): get_rating_session, submit_ratings, get_public_stats,
--   get_public_player. They never expose payments, phones, notes, Telegram
--   handles or who rated whom.

create table if not exists public.rating_submissions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  rater_id uuid not null references public.players(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (game_id, rater_id)
);

create table if not exists public.player_ratings (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.rating_submissions(id) on delete cascade,
  game_id uuid not null references public.games(id) on delete cascade,
  ratee_id uuid not null references public.players(id) on delete cascade,
  skill_power smallint not null check (skill_power between 1 and 5),
  skill_speed smallint not null check (skill_speed between 1 and 5),
  skill_jumping smallint not null check (skill_jumping between 1 and 5),
  skill_technique smallint not null check (skill_technique between 1 and 5),
  skill_stamina smallint not null check (skill_stamina between 1 and 5),
  skill_intelligence smallint not null check (skill_intelligence between 1 and 5),
  skill_serve smallint not null check (skill_serve between 1 and 5),
  skill_block smallint not null check (skill_block between 1 and 5),
  skill_set smallint not null check (skill_set between 1 and 5),
  skill_attack smallint not null check (skill_attack between 1 and 5),
  skill_reception smallint not null check (skill_reception between 1 and 5),
  created_at timestamptz not null default now(),
  unique (submission_id, ratee_id)
);

create index if not exists player_ratings_ratee_idx on public.player_ratings (ratee_id);
create index if not exists player_ratings_game_idx on public.player_ratings (game_id);

alter table public.rating_submissions enable row level security;
alter table public.player_ratings enable row level security;

-- Admin (authenticated) may read and delete a mistaken submission; anon has no table access.
drop policy if exists rating_submissions_admin_read on public.rating_submissions;
create policy rating_submissions_admin_read on public.rating_submissions for select to authenticated using (true);
drop policy if exists rating_submissions_admin_delete on public.rating_submissions;
create policy rating_submissions_admin_delete on public.rating_submissions for delete to authenticated using (true);
drop policy if exists player_ratings_admin_read on public.player_ratings;
create policy player_ratings_admin_read on public.player_ratings for select to authenticated using (true);
drop policy if exists player_ratings_admin_delete on public.player_ratings;
create policy player_ratings_admin_delete on public.player_ratings for delete to authenticated using (true);
revoke all on public.rating_submissions, public.player_ratings from anon;
grant select, delete on public.rating_submissions, public.player_ratings to authenticated;

-- "Today" in the group's time zone (same zone as the reminder functions).
create or replace function public.bishkek_today()
returns date language sql stable as $$
  select (now() at time zone 'Asia/Bishkek')::date
$$;

-- open | not_yet | closed | cancelled. Open from game day to game day + 2.
create or replace function public.rating_window(p_game_date date, p_status game_status)
returns text language sql stable as $$
  select case
    when p_status = 'cancelled' then 'cancelled'
    when public.bishkek_today() < p_game_date then 'not_yet'
    when public.bishkek_today() > p_game_date + 2 then 'closed'
    else 'open'
  end
$$;

create or replace function public.player_effective_skills()
returns table (
  player_id uuid,
  skill_power numeric,
    skill_speed numeric,
    skill_jumping numeric,
    skill_technique numeric,
    skill_stamina numeric,
    skill_intelligence numeric,
    skill_serve numeric,
    skill_block numeric,
    skill_set numeric,
    skill_attack numeric,
    skill_reception numeric,
  peer_count int,
  source text
)
language sql stable security definer set search_path = public as $$
  with recent as (
    select r.*
    from player_ratings r
    join games g on g.id = r.game_id
    where g.game_date >= bishkek_today() - 90
  ),
  agg as (
    select ratee_id, count(*)::int as n,
      round(avg(skill_power), 1) as skill_power,
      round(avg(skill_speed), 1) as skill_speed,
      round(avg(skill_jumping), 1) as skill_jumping,
      round(avg(skill_technique), 1) as skill_technique,
      round(avg(skill_stamina), 1) as skill_stamina,
      round(avg(skill_intelligence), 1) as skill_intelligence,
      round(avg(skill_serve), 1) as skill_serve,
      round(avg(skill_block), 1) as skill_block,
      round(avg(skill_set), 1) as skill_set,
      round(avg(skill_attack), 1) as skill_attack,
      round(avg(skill_reception), 1) as skill_reception
    from recent
    group by ratee_id
  )
  select p.id,
    case when coalesce(a.n, 0) >= 3 then a.skill_power else p.skill_power::numeric end,
    case when coalesce(a.n, 0) >= 3 then a.skill_speed else p.skill_speed::numeric end,
    case when coalesce(a.n, 0) >= 3 then a.skill_jumping else p.skill_jumping::numeric end,
    case when coalesce(a.n, 0) >= 3 then a.skill_technique else p.skill_technique::numeric end,
    case when coalesce(a.n, 0) >= 3 then a.skill_stamina else p.skill_stamina::numeric end,
    case when coalesce(a.n, 0) >= 3 then a.skill_intelligence else p.skill_intelligence::numeric end,
    case when coalesce(a.n, 0) >= 3 then a.skill_serve else p.skill_serve::numeric end,
    case when coalesce(a.n, 0) >= 3 then a.skill_block else p.skill_block::numeric end,
    case when coalesce(a.n, 0) >= 3 then a.skill_set else p.skill_set::numeric end,
    case when coalesce(a.n, 0) >= 3 then a.skill_attack else p.skill_attack::numeric end,
    case when coalesce(a.n, 0) >= 3 then a.skill_reception else p.skill_reception::numeric end,
    coalesce(a.n, 0),
    case when coalesce(a.n, 0) >= 3 then 'peers' else 'manual' end
  from players p
  left join agg a on a.ratee_id = p.id
$$;

-- Supabase grants EXECUTE on new functions to anon directly, so revoke from
-- anon explicitly (revoking from PUBLIC alone does not remove that grant).
revoke all on function public.player_effective_skills() from public, anon;
grant execute on function public.player_effective_skills() to authenticated;

-- Prefill for the rating card: rounded, clamped to 1..5, unknown -> 3.
create or replace function public.rating_prefill(v numeric)
returns int language sql immutable as $$
  select case when v is null then 3 else least(5, greatest(1, round(v)))::int end
$$;

create or replace function public.get_rating_session(p_game_id uuid)
returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'game', json_build_object(
      'id', g.id, 'game_date', g.game_date, 'start_time', g.start_time,
      'end_time', g.end_time, 'status', g.status, 'venue_name', v.name
    ),
    'window', rating_window(g.game_date, g.status),
    'players', coalesce((
      select json_agg(json_build_object(
        'id', p.id,
        'full_name', p.full_name,
        'already_rated', exists (
          select 1 from rating_submissions s where s.game_id = g.id and s.rater_id = p.id
        ),
        'skills', json_build_object(
          'skill_power', rating_prefill(e.skill_power),
          'skill_speed', rating_prefill(e.skill_speed),
          'skill_jumping', rating_prefill(e.skill_jumping),
          'skill_technique', rating_prefill(e.skill_technique),
          'skill_stamina', rating_prefill(e.skill_stamina),
          'skill_intelligence', rating_prefill(e.skill_intelligence),
          'skill_serve', rating_prefill(e.skill_serve),
          'skill_block', rating_prefill(e.skill_block),
          'skill_set', rating_prefill(e.skill_set),
          'skill_attack', rating_prefill(e.skill_attack),
          'skill_reception', rating_prefill(e.skill_reception)
        )
      ) order by p.full_name)
      from game_participants gp
      join players p on p.id = gp.player_id
      join player_effective_skills() e on e.player_id = p.id
      where gp.game_id = g.id and gp.status = 'attended'
    ), '[]'::json)
  )
  from games g
  left join venues v on v.id = g.venue_id
  where g.id = p_game_id
$$;

create or replace function public.submit_ratings(p_game_id uuid, p_rater_id uuid, p_ratings jsonb)
returns json
language plpgsql security definer set search_path = public as $$
declare
  g games;
  sub_id uuid;
  item jsonb;
  ratee uuid;
  f text;
  v jsonb;
  seen uuid[] := '{}';
  fields text[] := array['skill_power', 'skill_speed', 'skill_jumping', 'skill_technique', 'skill_stamina', 'skill_intelligence', 'skill_serve', 'skill_block', 'skill_set', 'skill_attack', 'skill_reception'];
begin
  select * into g from games where id = p_game_id;
  if not found or rating_window(g.game_date, g.status) <> 'open' then
    raise exception 'rating_closed';
  end if;
  if not exists (
    select 1 from game_participants
    where game_id = p_game_id and player_id = p_rater_id and status = 'attended'
  ) then
    raise exception 'not_attended';
  end if;
  if p_ratings is null or jsonb_typeof(p_ratings) <> 'array' then
    raise exception 'invalid_rating';
  end if;

  for item in select * from jsonb_array_elements(p_ratings) loop
    begin
      ratee := (item->>'ratee_id')::uuid;
    exception when others then
      raise exception 'invalid_rating';
    end;
    if ratee is null or ratee = any(seen) then
      raise exception 'invalid_rating';
    end if;
    seen := seen || ratee;
    if ratee = p_rater_id then
      raise exception 'self_rating';
    end if;
    if not exists (
      select 1 from game_participants
      where game_id = p_game_id and player_id = ratee and status = 'attended'
    ) then
      raise exception 'not_attended';
    end if;
    foreach f in array fields loop
      v := item->f;
      if v is null or jsonb_typeof(v) <> 'number'
         or (v::text)::numeric not in (1, 2, 3, 4, 5) then
        raise exception 'invalid_rating';
      end if;
    end loop;
  end loop;

  begin
    insert into rating_submissions (game_id, rater_id)
    values (p_game_id, p_rater_id)
    returning id into sub_id;
  exception when unique_violation then
    raise exception 'already_rated';
  end;

  insert into player_ratings (submission_id, game_id, ratee_id,
    skill_power, skill_speed, skill_jumping, skill_technique, skill_stamina, skill_intelligence, skill_serve, skill_block, skill_set, skill_attack, skill_reception)
  select sub_id, p_game_id, (x->>'ratee_id')::uuid,
    (x->>'skill_power')::smallint, (x->>'skill_speed')::smallint, (x->>'skill_jumping')::smallint, (x->>'skill_technique')::smallint, (x->>'skill_stamina')::smallint, (x->>'skill_intelligence')::smallint, (x->>'skill_serve')::smallint, (x->>'skill_block')::smallint, (x->>'skill_set')::smallint, (x->>'skill_attack')::smallint, (x->>'skill_reception')::smallint
  from jsonb_array_elements(p_ratings) x;

  return json_build_object('ok', true);
end
$$;

-- One public row per player (active or not). Internal helper for the RPCs.
create or replace function public.public_player_stats()
returns table (player_id uuid, is_active boolean, data json)
language sql stable security definer set search_path = public as $$
  with eff as (select * from player_effective_skills()),
  att as (
    select gp.player_id,
      count(*) filter (where g.game_date >= bishkek_today() - 90) as a90,
      count(*) as total
    from game_participants gp
    join games g on g.id = gp.game_id
    where gp.status = 'attended' and g.status <> 'cancelled' and g.game_date <= bishkek_today()
    group by gp.player_id
  ),
  period as (
    select count(*) as n from games
    where status <> 'cancelled' and game_date between bishkek_today() - 90 and bishkek_today()
  )
  select p.id, p.is_active, json_build_object(
    'id', p.id,
    'full_name', p.full_name,
    'positions', coalesce(to_json(p.positions), '[]'::json),
    'skills', json_build_object(
      'skill_power', e.skill_power,
      'skill_speed', e.skill_speed,
      'skill_jumping', e.skill_jumping,
      'skill_technique', e.skill_technique,
      'skill_stamina', e.skill_stamina,
      'skill_intelligence', e.skill_intelligence,
      'skill_serve', e.skill_serve,
      'skill_block', e.skill_block,
      'skill_set', e.skill_set,
      'skill_attack', e.skill_attack,
      'skill_reception', e.skill_reception
    ),
    'rating', (
      select round(avg(x), 1) from unnest(array[e.skill_power, e.skill_speed, e.skill_jumping, e.skill_technique, e.skill_stamina, e.skill_intelligence, e.skill_serve, e.skill_block, e.skill_set, e.skill_attack, e.skill_reception]) x
    ),
    'peer_count', e.peer_count,
    'source', e.source,
    'attended_90', coalesce(a.a90, 0),
    'games_90', (select n from period),
    'games_total', coalesce(a.total, 0)
  )
  from players p
  join eff e on e.player_id = p.id
  left join att a on a.player_id = p.id
$$;

revoke all on function public.public_player_stats() from public, anon, authenticated;

create or replace function public.public_group_avg()
returns json language sql stable security definer set search_path = public as $$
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
  where p.is_active
$$;

revoke all on function public.public_group_avg() from public, anon, authenticated;

create or replace function public.get_public_stats()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'players', coalesce((
      select json_agg(s.data order by s.data->>'full_name')
      from public_player_stats() s where s.is_active
    ), '[]'::json),
    'group_avg', public_group_avg()
  )
$$;

create or replace function public.get_public_player(p_player_id uuid)
returns json language sql stable security definer set search_path = public as $$
  select (s.data::jsonb || jsonb_build_object(
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('game_date', r.game_date, 'attended', r.attended) order by r.game_date desc)
      from (
        select g.game_date, exists (
          select 1 from game_participants gp
          where gp.game_id = g.id and gp.player_id = p_player_id and gp.status = 'attended'
        ) as attended
        from games g
        where g.status <> 'cancelled' and g.game_date <= bishkek_today()
        order by g.game_date desc, g.start_time desc
        limit 12
      ) r
    ), '[]'::jsonb),
    'group_avg', public_group_avg()::jsonb
  ))::json
  from public_player_stats() s
  where s.player_id = p_player_id
$$;

revoke all on function public.get_rating_session(uuid), public.submit_ratings(uuid, uuid, jsonb),
  public.get_public_stats(), public.get_public_player(uuid) from public;
grant execute on function public.get_rating_session(uuid), public.submit_ratings(uuid, uuid, jsonb),
  public.get_public_stats(), public.get_public_player(uuid) to anon, authenticated;

-- Small helpers: only used inside the functions above.
revoke all on function public.bishkek_today(), public.rating_window(date, game_status),
  public.rating_prefill(numeric) from public, anon;
