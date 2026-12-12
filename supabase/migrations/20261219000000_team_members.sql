-- Teams become standalone lineups ("варианты"): any size, and one player may
-- be in several teams of the same game. Membership moves from
-- game_participants.team_id to game_team_members. The old column stays for now
-- (the deployed bot still reads it) and is dropped in a later migration.

create table public.game_team_members (
  team_id uuid not null references public.game_teams(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  created_at timestamptz not null default now(),
  -- Order inside a team: grows with every row, so rows written in one go
  -- (a split, the carry-over below) keep a stable order.
  position bigint generated always as identity,
  primary key (team_id, player_id)
);
create index game_team_members_player_idx on public.game_team_members (player_id);

alter table public.game_team_members enable row level security;
create policy game_team_members_admin on public.game_team_members
  for all to authenticated using (true) with check (true);
revoke all on public.game_team_members from anon;
grant select, insert, update, delete on public.game_team_members to authenticated, service_role;

comment on table public.game_team_members is 'Players of a team (a lineup variant of a game); a player may be in several teams.';

-- Old lineups, numbered in sign-up order (as the old board listed them).
insert into public.game_team_members (team_id, player_id)
  select gp.team_id, gp.player_id from public.game_participants gp
  where gp.team_id is not null
  order by gp.created_at, gp.id
  on conflict do nothing;

-- New teams with their players in one transaction: all or nothing, so a lost
-- connection can't leave empty teams behind. Runs with the caller's rights (RLS).
create or replace function public.create_teams(p_game_id uuid, p_teams jsonb)
returns setof public.game_teams language plpgsql
set search_path = public, pg_temp as $$
declare
  t jsonb;
  new_team public.game_teams;
  pid text;
begin
  for t in select value from jsonb_array_elements(p_teams) loop
    insert into public.game_teams (game_id, name, color, sort_order)
      values (p_game_id, t->>'name', coalesce(t->>'color', 'blue'), (t->>'sort_order')::int)
      returning * into new_team;
    for pid in select value from jsonb_array_elements_text(coalesce(t->'member_ids', '[]'::jsonb)) loop
      insert into public.game_team_members (team_id, player_id)
        values (new_team.id, pid::uuid) on conflict do nothing;
    end loop;
    return next new_team;
  end loop;
end $$;
revoke all on function public.create_teams(uuid, jsonb) from public, anon;
grant execute on function public.create_teams(uuid, jsonb) to authenticated, service_role;

-- Leaving the game means leaving its teams; played rounds keep their snapshot.
create or replace function public.drop_team_memberships()
returns trigger language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  delete from public.game_team_members m
    using public.game_teams t
    where t.id = m.team_id and t.game_id = old.game_id and m.player_id = old.player_id;
  return old;
end $$;
revoke all on function public.drop_team_memberships() from public, anon;

create trigger game_participants_drop_team_memberships
  after delete on public.game_participants
  for each row execute function public.drop_team_memberships();

-- Snapshot: members of both teams marked «пришёл»; someone in both teams
-- counts for neither (they can't be their own opponent in the stats).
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
    insert into public.game_round_players (round_id, player_id, team_id)
    select r.id, m.player_id, m.team_id
    from public.game_team_members m
    join public.game_participants gp on gp.game_id = r.game_id and gp.player_id = m.player_id
    where m.team_id in (r.team_a_id, r.team_b_id)
      and gp.status = 'attended'
      and not exists (
        select 1 from public.game_team_members o
        where o.player_id = m.player_id
          and o.team_id in (r.team_a_id, r.team_b_id)
          and o.team_id <> m.team_id
      );
  end if;
  update public.game_rounds
    set score_a = p_score_a, score_b = p_score_b, status = 'finished', finished_at = coalesce(finished_at, now())
    where id = r.id;
end $$;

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
