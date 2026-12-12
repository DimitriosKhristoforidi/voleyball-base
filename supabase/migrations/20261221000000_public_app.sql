-- Players' app: a public list of games, and the public game page gets the
-- teams of the evening, its rounds (with the live score) and the rating window.
-- Also drops game_participants.team_id: membership lives in game_team_members.

-- A round counts as live only on its evening (game day or the night after);
-- one left «playing» on an older game is not shown as live and not polled.
-- Games tab: upcoming (from today in Bishkek, cancelled included) and the last 20 past.
create or replace function public.get_public_games()
returns json language sql stable security definer
set search_path = public, pg_temp as $$
  with cards as (
    select g.id, g.game_date, g.start_time, json_build_object(
      'id', g.id,
      'title', g.title,
      'game_date', g.game_date,
      'start_time', g.start_time,
      'end_time', g.end_time,
      'status', g.status,
      'venue_name', v.name,
      'going', (select count(*) from public.game_participants gp
        where gp.game_id = g.id and gp.status not in ('cancelled', 'absent', 'waitlist')),
      'max_players', g.max_players,
      'playing', (select json_build_object('team_a', ta.name, 'team_b', tb.name,
          'score_a', r.score_a, 'score_b', r.score_b)
        from public.game_rounds r
        join public.game_teams ta on ta.id = r.team_a_id
        join public.game_teams tb on tb.id = r.team_b_id
        where r.game_id = g.id and r.status = 'playing' and g.game_date >= public.bishkek_today() - 1
        limit 1)
    ) as card
    from public.games g left join public.venues v on v.id = g.venue_id
  )
  select json_build_object(
    'upcoming', coalesce((
      select json_agg(c.card order by c.game_date, c.start_time nulls last)
      from cards c where c.game_date >= public.bishkek_today()
    ), '[]'::json),
    'past', coalesce((
      select json_agg(p.card order by p.game_date desc, p.start_time desc nulls last)
      from (
        select * from cards c where c.game_date < public.bishkek_today()
        order by c.game_date desc, c.start_time desc nulls last
        limit 20
      ) p
    ), '[]'::json)
  )
$$;
revoke all on function public.get_public_games() from public;
grant execute on function public.get_public_games() to anon, authenticated;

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
    ), '[]'::json),
    -- Teams of the evening; only players marked «пришёл», in team order.
    'teams', coalesce((
      select json_agg(json_build_object(
        'id', t.id, 'name', t.name, 'color', t.color,
        'players', coalesce((
          select json_agg(json_build_object('full_name', pl.full_name) order by m.position)
          from public.game_team_members m
          join public.players pl on pl.id = m.player_id
          join public.game_participants gp on gp.game_id = g.id and gp.player_id = m.player_id
          where m.team_id = t.id and gp.status = 'attended'
        ), '[]'::json)
      ) order by t.sort_order, t.created_at)
      from public.game_teams t where t.game_id = g.id
    ), '[]'::json),
    'rounds', coalesce((
      select json_agg(json_build_object(
        'id', r.id, 'team_a_id', r.team_a_id, 'team_b_id', r.team_b_id,
        'score_a', r.score_a, 'score_b', r.score_b, 'status', r.status, 'started_at', r.started_at
      ) order by r.started_at)
      from public.game_rounds r
      where r.game_id = g.id and (r.status = 'finished' or g.game_date >= public.bishkek_today() - 1)
    ), '[]'::json),
    'rating_open', public.rating_window(g.game_date, g.status) = 'open'
  )
  from public.games g left join public.venues v on v.id = g.venue_id
  where g.id = p_game_id
$$;
revoke all on function public.get_public_game(uuid) from public;
grant execute on function public.get_public_game(uuid) to anon, authenticated;

-- Team membership moved to game_team_members (20261219000000).
drop index if exists public.game_participants_team_id_idx;
alter table public.game_participants drop column if exists team_id;
comment on table public.game_teams is 'Teams for a game; players are in game_team_members.';
