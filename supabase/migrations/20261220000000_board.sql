-- Scoreboard: the score of a playing round is saved as it changes, and a
-- per-game link («Табло на вечер») lets anyone keep score without signing in.

-- A playing round may be level (0:0, 3:3); a finished one has no draw.
alter table public.game_rounds add column if not exists updated_at timestamptz not null default now();
alter table public.game_rounds drop constraint if exists game_rounds_score;
alter table public.game_rounds add constraint game_rounds_score check (
  (status = 'playing'
    and (score_a is null or score_a between 0 and 99)
    and (score_b is null or score_b between 0 and 99))
  or (status = 'finished'
    and score_a between 0 and 99 and score_b between 0 and 99 and score_a <> score_b)
);

create table if not exists public.game_board_links (
  game_id uuid primary key references public.games(id) on delete cascade,
  token text not null unique,
  created_at timestamptz not null default now()
);
alter table public.game_board_links enable row level security;
drop policy if exists game_board_links_admin_read on public.game_board_links;
create policy game_board_links_admin_read on public.game_board_links
  for select to authenticated using (true);
revoke all on public.game_board_links from anon;
grant select on public.game_board_links to authenticated;
grant select, insert, update, delete on public.game_board_links to service_role;
comment on table public.game_board_links is 'Scoreboard link of a game: works on the game day until 06:00 the next day.';

-- Open from 00:00 of the game day (Bishkek) until 06:00 the next day; never for a cancelled game.
create or replace function public.board_link_open(p_game_date date, p_status text, p_at timestamptz)
returns boolean language sql immutable
set search_path = public, pg_temp as $$
  select p_status <> 'cancelled'
    and (p_at at time zone 'Asia/Bishkek') >= p_game_date::timestamp
    and (p_at at time zone 'Asia/Bishkek') < p_game_date::timestamp + interval '1 day 6 hours'
$$;
revoke all on function public.board_link_open(date, text, timestamptz) from public, anon, authenticated;

-- Admin: a new link replaces the old one (the old one stops working).
create or replace function public.issue_board_link(p_game_id uuid)
returns text language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  v_token text := replace(gen_random_uuid()::text, '-', '');
begin
  if not exists (select 1 from public.games where id = p_game_id) then
    raise exception 'game not found';
  end if;
  insert into public.game_board_links (game_id, token) values (p_game_id, v_token)
    on conflict (game_id) do update set token = excluded.token, created_at = now();
  return v_token;
end $$;
revoke all on function public.issue_board_link(uuid) from public, anon;
grant execute on function public.issue_board_link(uuid) to authenticated, service_role;

-- Admin: the score of the playing round, as it changes.
create or replace function public.set_round_score(p_round_id uuid, p_score_a integer, p_score_b integer)
returns void language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  update public.game_rounds
    set score_a = p_score_a, score_b = p_score_b, updated_at = now()
    where id = p_round_id and status = 'playing';
  if not found then
    raise exception 'round not playing';
  end if;
end $$;
revoke all on function public.set_round_score(uuid, integer, integer) from public, anon;
grant execute on function public.set_round_score(uuid, integer, integer) to authenticated, service_role;

-- The game behind a token, if the link is open; otherwise 'board_closed'.
create or replace function public.board_game(p_token text)
returns uuid language plpgsql stable security definer
set search_path = public, pg_temp as $$
declare
  v_game uuid;
begin
  select g.id into v_game
    from public.game_board_links l join public.games g on g.id = l.game_id
    where l.token = p_token and public.board_link_open(g.game_date, g.status::text, now());
  if v_game is null then
    raise exception 'board_closed';
  end if;
  return v_game;
end $$;
revoke all on function public.board_game(text) from public, anon, authenticated;

-- A playing round of the token's game, locked; otherwise 'round not playing'.
create or replace function public.board_round(p_token text, p_round_id uuid)
returns public.game_rounds language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  v_game uuid := public.board_game(p_token);
  r public.game_rounds;
begin
  select * into r from public.game_rounds
    where id = p_round_id and game_id = v_game and status = 'playing' for update;
  if not found then
    raise exception 'round not playing';
  end if;
  return r;
end $$;
revoke all on function public.board_round(text, uuid) from public, anon, authenticated;

create or replace function public.board_get(p_token text)
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp as $$
declare
  v_game uuid := public.board_game(p_token);
begin
  return (
    select jsonb_build_object(
      'game', jsonb_build_object(
        'id', g.id, 'title', g.title, 'game_date', g.game_date,
        'start_time', g.start_time, 'end_time', g.end_time, 'status', g.status),
      'teams', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', t.id, 'name', t.name, 'color', t.color, 'sort_order', t.sort_order,
          'players', coalesce((
            select jsonb_agg(jsonb_build_object('player_id', p.id, 'full_name', p.full_name) order by m.position)
            from public.game_team_members m
            join public.players p on p.id = m.player_id
            join public.game_participants gp on gp.game_id = g.id and gp.player_id = m.player_id
            where m.team_id = t.id and gp.status = 'attended'
          ), '[]'::jsonb)
        ) order by t.sort_order, t.created_at)
        from public.game_teams t where t.game_id = g.id
      ), '[]'::jsonb),
      'rounds', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', r.id, 'game_id', r.game_id, 'team_a_id', r.team_a_id, 'team_b_id', r.team_b_id,
          'score_a', r.score_a, 'score_b', r.score_b, 'status', r.status,
          'started_at', r.started_at, 'finished_at', r.finished_at, 'updated_at', r.updated_at
        ) order by r.started_at)
        from public.game_rounds r where r.game_id = g.id
      ), '[]'::jsonb)
    )
    from public.games g where g.id = v_game
  );
end $$;

create or replace function public.board_start_round(p_token text, p_team_a uuid, p_team_b uuid)
returns uuid language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  return public.start_round(public.board_game(p_token), p_team_a, p_team_b);
end $$;

create or replace function public.board_set_score(p_token text, p_round_id uuid, p_score_a integer, p_score_b integer)
returns void language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  r public.game_rounds := public.board_round(p_token, p_round_id);
begin
  update public.game_rounds set score_a = p_score_a, score_b = p_score_b, updated_at = now() where id = r.id;
end $$;

create or replace function public.board_finish_round(p_token text, p_round_id uuid, p_score_a integer, p_score_b integer)
returns void language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  r public.game_rounds := public.board_round(p_token, p_round_id);
begin
  perform public.finish_round(r.id, p_score_a, p_score_b);
end $$;

create or replace function public.board_cancel_round(p_token text, p_round_id uuid)
returns void language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  r public.game_rounds := public.board_round(p_token, p_round_id);
begin
  delete from public.game_rounds where id = r.id;
end $$;

revoke all on function public.board_get(text) from public;
revoke all on function public.board_start_round(text, uuid, uuid) from public;
revoke all on function public.board_set_score(text, uuid, integer, integer) from public;
revoke all on function public.board_finish_round(text, uuid, integer, integer) from public;
revoke all on function public.board_cancel_round(text, uuid) from public;
grant execute on function public.board_get(text) to anon, authenticated;
grant execute on function public.board_start_round(text, uuid, uuid) to anon, authenticated;
grant execute on function public.board_set_score(text, uuid, integer, integer) to anon, authenticated;
grant execute on function public.board_finish_round(text, uuid, integer, integer) to anon, authenticated;
grant execute on function public.board_cancel_round(text, uuid) to anon, authenticated;

-- finish_round also stamps updated_at, so viewers see the final change.
create or replace function public.touch_round_updated_at()
returns trigger language plpgsql
set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists game_rounds_touch_updated_at on public.game_rounds;
create trigger game_rounds_touch_updated_at
  before update on public.game_rounds
  for each row execute function public.touch_round_updated_at();
