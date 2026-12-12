-- Rounds inside a game: a match between two of the game's teams.
-- Current lineups stay in game_participants.team_id; finishing a round
-- snapshots the going players of both teams into game_round_players.

create table if not exists public.game_rounds (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  -- NO ACTION (not RESTRICT): a team that played can't be deleted on its own,
  -- but deleting the whole game cascades through rounds and teams together.
  team_a_id uuid not null references public.game_teams(id),
  team_b_id uuid not null references public.game_teams(id),
  score_a integer,
  score_b integer,
  status text not null default 'playing' check (status in ('playing', 'finished')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  constraint game_rounds_two_teams check (team_a_id <> team_b_id),
  constraint game_rounds_score check (
    status = 'playing'
    or (score_a between 0 and 99 and score_b between 0 and 99 and score_a <> score_b)
  )
);
create index if not exists game_rounds_game_id_idx on public.game_rounds(game_id);
create unique index if not exists game_rounds_one_playing
  on public.game_rounds(game_id) where status = 'playing';

create table if not exists public.game_round_players (
  round_id uuid not null references public.game_rounds(id) on delete cascade,
  -- Removing someone from the game drops them from its rounds too.
  participant_id uuid not null references public.game_participants(id) on delete cascade,
  team_id uuid not null references public.game_teams(id),
  primary key (round_id, participant_id)
);
create index if not exists game_round_players_participant_idx on public.game_round_players(participant_id);

alter table public.game_rounds enable row level security;
alter table public.game_round_players enable row level security;
drop policy if exists game_rounds_authenticated_all on public.game_rounds;
create policy game_rounds_authenticated_all on public.game_rounds
  for all to authenticated using (true) with check (true);
drop policy if exists game_round_players_authenticated_all on public.game_round_players;
create policy game_round_players_authenticated_all on public.game_round_players
  for all to authenticated using (true) with check (true);
revoke all on public.game_rounds, public.game_round_players from anon;
grant select, insert, update, delete on public.game_rounds, public.game_round_players to authenticated;

comment on table public.game_rounds is 'A match between two teams of a game; score and lineup snapshot once finished.';
comment on table public.game_round_players is 'Who played for which team in a finished round.';

create or replace function public.start_round(p_game_id uuid, p_team_a uuid, p_team_b uuid)
returns uuid language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  if (select count(*) from public.game_teams where id in (p_team_a, p_team_b) and game_id = p_game_id) <> 2 then
    raise exception 'team not in game';
  end if;
  insert into public.game_rounds (game_id, team_a_id, team_b_id)
    values (p_game_id, p_team_a, p_team_b) returning id into v_id;
  return v_id;
end $$;

-- Playing round: snapshot the going players of both teams, then the score.
-- Finished round: only the score changes.
create or replace function public.finish_round(p_round_id uuid, p_score_a integer, p_score_b integer)
returns void language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  r public.game_rounds%rowtype;
begin
  select * into r from public.game_rounds where id = p_round_id for update;
  if not found then
    raise exception 'round not found';
  end if;
  if r.status = 'playing' then
    insert into public.game_round_players (round_id, participant_id, team_id)
    select r.id, gp.id, gp.team_id
    from public.game_participants gp
    where gp.game_id = r.game_id
      and gp.team_id in (r.team_a_id, r.team_b_id)
      and gp.status not in ('cancelled', 'absent', 'waitlist');
  end if;
  update public.game_rounds
    set score_a = p_score_a, score_b = p_score_b, status = 'finished', finished_at = coalesce(finished_at, now())
    where id = r.id;
end $$;

revoke all on function public.start_round(uuid, uuid, uuid) from public, anon;
grant execute on function public.start_round(uuid, uuid, uuid) to authenticated, service_role;
revoke all on function public.finish_round(uuid, integer, integer) from public, anon;
grant execute on function public.finish_round(uuid, integer, integer) to authenticated, service_role;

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

  -- Round snapshots of the duplicate move to the kept player's participant in
  -- the same game (or go, if the kept one is already in that round).
  delete from public.game_round_players rp
    using public.game_participants s, public.game_participants t
    where rp.participant_id = s.id and s.player_id = p_from
      and t.game_id = s.game_id and t.player_id = p_into
      and exists (select 1 from public.game_round_players x where x.round_id = rp.round_id and x.participant_id = t.id);
  update public.game_round_players rp set participant_id = t.id
    from public.game_participants s, public.game_participants t
    where rp.participant_id = s.id and s.player_id = p_from
      and t.game_id = s.game_id and t.player_id = p_into;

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


-- Public player: rounds of the last 90 days (finished, games not cancelled).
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
        join public.game_participants gp on gp.id = rp.participant_id
        join public.game_rounds r on r.id = rp.round_id
        join public.games g on g.id = r.game_id
        where gp.player_id = p_player_id and r.status = 'finished'
          and g.status <> 'cancelled' and g.game_date > public.bishkek_today() - 90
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
            join public.game_participants gp2 on gp2.id = rp2.participant_id
            join public.players p on p.id = gp2.player_id
            where gp2.player_id <> p_player_id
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

