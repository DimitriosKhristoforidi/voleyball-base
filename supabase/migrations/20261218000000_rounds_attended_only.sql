-- Teams and rounds use only players marked «пришёл» (owner's rule): the
-- snapshot no longer takes players who are merely going.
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
    select r.id, gp.player_id, gp.team_id
    from public.game_participants gp
    where gp.game_id = r.game_id
      and gp.team_id in (r.team_a_id, r.team_b_id)
      and gp.status = 'attended';
  end if;
  update public.game_rounds
    set score_a = p_score_a, score_b = p_score_b, status = 'finished', finished_at = coalesce(finished_at, now())
    where id = r.id;
end $$;
