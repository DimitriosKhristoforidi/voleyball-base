-- The reserve moves up when the admin raises or removes the game limit, not
-- only on the next «Иду / Не иду» in Telegram. Only while sign-up is open and
-- the game is not cancelled: after the start the reserve stays as it is (it
-- would become billable). The pinned message is redrawn by the participant
-- triggers (tg_dirty_at); the bot does not announce these moves.

create or replace function public.games_promote_waitlist_on_limit()
returns trigger language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  if new.status <> 'cancelled'
     and public.rsvp_closes_at(new.game_date, new.start_time) > now()
     and (new.max_players is null or new.max_players > coalesce(old.max_players, 0)) then
    perform public.promote_waitlist(new.id);
  end if;
  return null;
end $$;
revoke all on function public.games_promote_waitlist_on_limit() from public, anon, authenticated;

drop trigger if exists games_promote_waitlist on public.games;
create trigger games_promote_waitlist
  after update of max_players on public.games
  for each row
  when (old.max_players is distinct from new.max_players)
  execute function public.games_promote_waitlist_on_limit();
