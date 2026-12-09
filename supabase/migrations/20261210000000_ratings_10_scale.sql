-- Ratings start over on a 1..10 scale, from peers only.
-- Design: docs/superpowers/specs/2026-12-09-ratings-10-scale-design.md
--
-- 1. Archive the admin's manual skills (players.skill_*, 0..5) and any peer
--    ratings (1..5), readable only from the SQL Editor.
-- 2. Wipe peer ratings; player_ratings checks become 1..10.
-- 3. Drop players.skill_*: skills now come only from peers (>= 3 ratings in
--    90 days), otherwise a player has no skills and no rating.

create table if not exists public.players_skills_archive (
  player_id uuid not null,
  skill_power smallint,
  skill_speed smallint,
  skill_jumping smallint,
  skill_technique smallint,
  skill_stamina smallint,
  skill_intelligence smallint,
  skill_serve smallint,
  skill_block smallint,
  skill_set smallint,
  skill_attack smallint,
  skill_reception smallint,
  archived_at timestamptz not null default now()
);
insert into public.players_skills_archive (player_id, skill_power, skill_speed, skill_jumping, skill_technique, skill_stamina, skill_intelligence, skill_serve, skill_block, skill_set, skill_attack, skill_reception)
select id, skill_power, skill_speed, skill_jumping, skill_technique, skill_stamina, skill_intelligence, skill_serve, skill_block, skill_set, skill_attack, skill_reception
from public.players
where coalesce(skill_power, skill_speed, skill_jumping, skill_technique, skill_stamina, skill_intelligence, skill_serve, skill_block, skill_set, skill_attack, skill_reception) is not null;

create table if not exists public.player_ratings_archive (
  id uuid not null,
  submission_id uuid not null,
  game_id uuid not null,
  rater_id uuid not null,
  ratee_id uuid not null,
  skill_power smallint,
  skill_speed smallint,
  skill_jumping smallint,
  skill_technique smallint,
  skill_stamina smallint,
  skill_intelligence smallint,
  skill_serve smallint,
  skill_block smallint,
  skill_set smallint,
  skill_attack smallint,
  skill_reception smallint,
  created_at timestamptz not null,
  archived_at timestamptz not null default now()
);
insert into public.player_ratings_archive (id, submission_id, game_id, rater_id, ratee_id, skill_power, skill_speed, skill_jumping, skill_technique, skill_stamina, skill_intelligence, skill_serve, skill_block, skill_set, skill_attack, skill_reception, created_at)
select r.id, r.submission_id, r.game_id, s.rater_id, r.ratee_id, r.skill_power, r.skill_speed, r.skill_jumping, r.skill_technique, r.skill_stamina, r.skill_intelligence, r.skill_serve, r.skill_block, r.skill_set, r.skill_attack, r.skill_reception, r.created_at
from public.player_ratings r
join public.rating_submissions s on s.id = r.submission_id;

alter table public.players_skills_archive enable row level security;
alter table public.player_ratings_archive enable row level security;
revoke all on public.players_skills_archive, public.player_ratings_archive from public, anon, authenticated;

delete from public.rating_submissions;

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.player_ratings'::regclass and contype = 'c'
  loop
    execute format('alter table public.player_ratings drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.player_ratings add constraint player_ratings_skill_power_range check (skill_power between 1 and 10);
alter table public.player_ratings add constraint player_ratings_skill_speed_range check (skill_speed between 1 and 10);
alter table public.player_ratings add constraint player_ratings_skill_jumping_range check (skill_jumping between 1 and 10);
alter table public.player_ratings add constraint player_ratings_skill_technique_range check (skill_technique between 1 and 10);
alter table public.player_ratings add constraint player_ratings_skill_stamina_range check (skill_stamina between 1 and 10);
alter table public.player_ratings add constraint player_ratings_skill_intelligence_range check (skill_intelligence between 1 and 10);
alter table public.player_ratings add constraint player_ratings_skill_serve_range check (skill_serve between 1 and 10);
alter table public.player_ratings add constraint player_ratings_skill_block_range check (skill_block between 1 and 10);
alter table public.player_ratings add constraint player_ratings_skill_set_range check (skill_set between 1 and 10);
alter table public.player_ratings add constraint player_ratings_skill_attack_range check (skill_attack between 1 and 10);
alter table public.player_ratings add constraint player_ratings_skill_reception_range check (skill_reception between 1 and 10);

alter table public.players
  drop column if exists skill_power,
  drop column if exists skill_speed,
  drop column if exists skill_jumping,
  drop column if exists skill_technique,
  drop column if exists skill_stamina,
  drop column if exists skill_intelligence,
  drop column if exists skill_serve,
  drop column if exists skill_block,
  drop column if exists skill_set,
  drop column if exists skill_attack,
  drop column if exists skill_reception;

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
language sql stable security definer set search_path = public, pg_temp as $$
  with recent as (
    select r.*
    from player_ratings r
    join games g on g.id = r.game_id
    where g.game_date >= bishkek_today() - 90
      and g.status <> 'cancelled'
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
    case when coalesce(a.n, 0) >= 3 then a.skill_power end,
    case when coalesce(a.n, 0) >= 3 then a.skill_speed end,
    case when coalesce(a.n, 0) >= 3 then a.skill_jumping end,
    case when coalesce(a.n, 0) >= 3 then a.skill_technique end,
    case when coalesce(a.n, 0) >= 3 then a.skill_stamina end,
    case when coalesce(a.n, 0) >= 3 then a.skill_intelligence end,
    case when coalesce(a.n, 0) >= 3 then a.skill_serve end,
    case when coalesce(a.n, 0) >= 3 then a.skill_block end,
    case when coalesce(a.n, 0) >= 3 then a.skill_set end,
    case when coalesce(a.n, 0) >= 3 then a.skill_attack end,
    case when coalesce(a.n, 0) >= 3 then a.skill_reception end,
    coalesce(a.n, 0),
    case when coalesce(a.n, 0) >= 3 then 'peers' else 'none' end
  from players p
  left join agg a on a.ratee_id = p.id
$$;

create or replace function public.rating_prefill(v numeric)
returns int language sql immutable as $$
  select case when v is null then 5 else least(10, greatest(1, round(v)))::int end
$$;

create or replace function public.get_rating_session(p_game_id uuid)
returns json
language sql stable security definer set search_path = public, pg_temp as $$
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
        'has_skills', e.source = 'peers',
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
language plpgsql security definer set search_path = public, pg_temp as $$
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
         or (v::text)::numeric not in (1, 2, 3, 4, 5, 6, 7, 8, 9, 10) then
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
    (x->>'skill_power')::numeric::smallint, (x->>'skill_speed')::numeric::smallint, (x->>'skill_jumping')::numeric::smallint, (x->>'skill_technique')::numeric::smallint, (x->>'skill_stamina')::numeric::smallint, (x->>'skill_intelligence')::numeric::smallint, (x->>'skill_serve')::numeric::smallint, (x->>'skill_block')::numeric::smallint, (x->>'skill_set')::numeric::smallint, (x->>'skill_attack')::numeric::smallint, (x->>'skill_reception')::numeric::smallint
  from jsonb_array_elements(p_ratings) x;

  return json_build_object('ok', true);
end
$$;
