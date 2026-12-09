-- Fixes from the peer-ratings review.
-- 1. submit_ratings: a score sent as 1.0 / 5.00 passed validation but failed the
--    smallint cast with a generic error; now cast via numeric.
-- 2. player_effective_skills: ratings of a game cancelled after rating no longer count.
-- 3. Every SECURITY DEFINER function from our migrations pins search_path to public, pg_temp.
-- create or replace keeps the existing grants.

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
    (x->>'skill_power')::numeric::smallint, (x->>'skill_speed')::numeric::smallint, (x->>'skill_jumping')::numeric::smallint, (x->>'skill_technique')::numeric::smallint, (x->>'skill_stamina')::numeric::smallint, (x->>'skill_intelligence')::numeric::smallint, (x->>'skill_serve')::numeric::smallint, (x->>'skill_block')::numeric::smallint, (x->>'skill_set')::numeric::smallint, (x->>'skill_attack')::numeric::smallint, (x->>'skill_reception')::numeric::smallint
  from jsonb_array_elements(p_ratings) x;

  return json_build_object('ok', true);
end
$$;

alter function public.get_rating_session(uuid) set search_path = public, pg_temp;
alter function public.public_player_stats() set search_path = public, pg_temp;
alter function public.public_group_avg() set search_path = public, pg_temp;
alter function public.get_public_stats() set search_path = public, pg_temp;
alter function public.get_public_player(uuid) set search_path = public, pg_temp;
alter function public.get_public_game(uuid) set search_path = public, pg_temp;
