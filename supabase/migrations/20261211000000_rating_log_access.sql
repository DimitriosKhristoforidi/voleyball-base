-- Rating log access: only the owner and admins the owner picked may read who
-- rated whom. Until now every authenticated admin could read both tables.
-- Design: docs/superpowers/specs/2026-12-09-rating-log-design.md
--
-- The owner is NOT set here: it is assigned on production by a separate
-- command (by the owner's login email, which stays out of the repository).

create table if not exists public.rating_log_access (
  user_id uuid primary key references auth.users (id) on delete cascade,
  is_owner boolean not null default false,
  granted_at timestamptz not null default now()
);
create unique index if not exists rating_log_access_one_owner
  on public.rating_log_access (is_owner) where is_owner;

-- No policies: the table is reachable only through the functions below.
alter table public.rating_log_access enable row level security;
revoke all on public.rating_log_access from public, anon, authenticated;

create or replace function public.can_view_ratings()
returns boolean language sql stable security definer
set search_path = public, pg_temp as $$
  select exists (select 1 from public.rating_log_access where user_id = auth.uid())
$$;

create or replace function public.my_rating_access()
returns json language sql stable security definer
set search_path = public, pg_temp as $$
  select json_build_object(
    'can_view', exists (select 1 from public.rating_log_access a where a.user_id = auth.uid()),
    'is_owner', exists (select 1 from public.rating_log_access a where a.user_id = auth.uid() and a.is_owner))
$$;

create or replace function public.list_rating_access()
returns table (user_id uuid, email text, can_view boolean, is_owner boolean)
language plpgsql stable security definer
set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.rating_log_access a where a.user_id = auth.uid() and a.is_owner) then
    raise exception 'not_owner';
  end if;
  return query
    select u.id, u.email::text, a.user_id is not null, coalesce(a.is_owner, false)
    from auth.users u
    left join public.rating_log_access a on a.user_id = u.id
    order by u.email;
end $$;

create or replace function public.set_rating_access(p_user_id uuid, p_can_view boolean)
returns void language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.rating_log_access a where a.user_id = auth.uid() and a.is_owner) then
    raise exception 'not_owner';
  end if;
  if exists (select 1 from public.rating_log_access a where a.user_id = p_user_id and a.is_owner) then
    if not p_can_view then raise exception 'owner_locked'; end if;
    return;
  end if;
  if p_can_view then
    insert into public.rating_log_access (user_id) values (p_user_id) on conflict (user_id) do nothing;
  else
    delete from public.rating_log_access where user_id = p_user_id;
  end if;
end $$;

-- Games that have submissions, newest first (aggregated here: PostgREST caps
-- plain selects at 1000 rows). Empty for admins without log access.
create or replace function public.rating_log_games()
returns table (game_id uuid, game_date date, start_time time, venue_name text, raters integer)
language sql stable security definer
set search_path = public, pg_temp as $$
  select g.id, g.game_date, g.start_time, v.name::text, count(*)::integer
  from public.rating_submissions s
  join public.games g on g.id = s.game_id
  left join public.venues v on v.id = g.venue_id
  where public.can_view_ratings()
  group by g.id, g.game_date, g.start_time, v.name
  order by g.game_date desc, g.start_time desc
$$;

-- Supabase grants EXECUTE on new functions to anon directly: revoke it explicitly.
revoke all on function public.can_view_ratings(), public.my_rating_access(),
  public.list_rating_access(), public.set_rating_access(uuid, boolean), public.rating_log_games()
  from public, anon;
grant execute on function public.can_view_ratings(), public.my_rating_access(),
  public.list_rating_access(), public.set_rating_access(uuid, boolean), public.rating_log_games()
  to authenticated;

-- Ratings: readable (and deletable) only with log access. Public RPCs and
-- player_effective_skills() are SECURITY DEFINER and are not affected.
drop policy if exists rating_submissions_admin_read on public.rating_submissions;
create policy rating_submissions_admin_read on public.rating_submissions
  for select to authenticated using ((select public.can_view_ratings()));
drop policy if exists rating_submissions_admin_delete on public.rating_submissions;
create policy rating_submissions_admin_delete on public.rating_submissions
  for delete to authenticated using ((select public.can_view_ratings()));
drop policy if exists player_ratings_admin_read on public.player_ratings;
create policy player_ratings_admin_read on public.player_ratings
  for select to authenticated using ((select public.can_view_ratings()));
drop policy if exists player_ratings_admin_delete on public.player_ratings;
create policy player_ratings_admin_delete on public.player_ratings
  for delete to authenticated using ((select public.can_view_ratings()));
