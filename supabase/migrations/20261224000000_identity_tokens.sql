-- «Кто ты?» confirmed through the Telegram bot.
-- The site starts a one-time link (challenge, 10 minutes) and keeps a device
-- secret; the bot checks that the Telegram account is this player, asks «Это ты?»
-- and confirms. A confirmed token lives 90 days; submit_ratings takes the rater
-- from it. Only sha256 of the secret is stored.

create table if not exists public.player_identity_tokens (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  challenge text not null unique,
  secret_hash text not null unique,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'declined')),
  asked_user_id bigint,
  reject_reason text,
  other_player_name text,
  created_at timestamptz default now(),
  confirmed_at timestamptz,
  expires_at timestamptz not null
);
create index if not exists player_identity_tokens_player_created_idx
  on public.player_identity_tokens (player_id, created_at);

alter table public.player_identity_tokens enable row level security;
revoke all on table public.player_identity_tokens from public, anon, authenticated;

-- Internal helpers: base64url without padding, sha256 hex.
create or replace function public.identity_b64url(p bytea)
returns text language sql immutable
set search_path = public, pg_temp as $$
  select translate(encode(p, 'base64'), E'+/=\n', '-_')
$$;

create or replace function public.identity_hash(p_secret text)
returns text language sql immutable
set search_path = public, pg_temp as $$
  select encode(sha256(convert_to(p_secret, 'UTF8')), 'hex')
$$;

revoke all on function public.identity_b64url(bytea), public.identity_hash(text) from public, anon, authenticated;

-- Normalized Telegram nick: trimmed, without «@», lower case; '' when none.
create or replace function public.identity_nick(p text)
returns text language sql immutable
set search_path = public, pg_temp as $$
  select lower(ltrim(btrim(coalesce(p, '')), '@'))
$$;

revoke all on function public.identity_nick(text) from public, anon, authenticated;

-- ── site ──────────────────────────────────────────────────────────────

create or replace function public.identity_start(p_player_id uuid)
returns json language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  p players%rowtype;
  v_challenge text;
  v_secret text;
begin
  delete from player_identity_tokens where expires_at < now() - interval '1 day';

  select * into p from players where id = p_player_id for update;
  if not found then
    return json_build_object('result', 'not_found');
  end if;
  if p.telegram_user_id is null and identity_nick(p.telegram_username) = '' then
    return json_build_object('result', 'no_telegram');
  end if;
  if (select count(*) from player_identity_tokens
      where player_id = p.id and created_at > now() - interval '10 minutes') >= 20 then
    return json_build_object('result', 'too_many');
  end if;

  v_challenge := identity_b64url(uuid_send(gen_random_uuid()));
  v_secret := identity_b64url(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()));
  insert into player_identity_tokens (player_id, challenge, secret_hash, expires_at)
  values (p.id, v_challenge, identity_hash(v_secret), now() + interval '10 minutes');

  return json_build_object('result', 'ok', 'challenge', v_challenge, 'secret', v_secret);
end $$;

create or replace function public.identity_status(p_challenge text, p_secret text)
returns json language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  t player_identity_tokens%rowtype;
begin
  select * into t from player_identity_tokens
  where challenge = p_challenge and secret_hash = identity_hash(p_secret);
  if not found then
    return json_build_object('status', 'expired');
  end if;
  if t.status = 'declined' then
    return json_build_object('status', 'declined');
  end if;
  if t.expires_at <= now() then
    return json_build_object('status', 'expired');
  end if;
  if t.status = 'confirmed' then
    return json_build_object('status', 'confirmed', 'player_id', t.player_id);
  end if;
  return json_strip_nulls(json_build_object('status', 'pending',
    'reject_reason', t.reject_reason, 'other_player_name', t.other_player_name));
end $$;

create or replace function public.identity_check(p_secret text)
returns json language sql stable security definer
set search_path = public, pg_temp as $$
  select json_build_object('player_id', player_id)
  from player_identity_tokens
  where secret_hash = identity_hash(p_secret) and status = 'confirmed' and expires_at > now()
$$;

create or replace function public.identity_forget(p_secret text)
returns void language sql security definer
set search_path = public, pg_temp as $$
  delete from player_identity_tokens where secret_hash = identity_hash(p_secret)
$$;

revoke all on function public.identity_start(uuid), public.identity_status(text, text),
  public.identity_check(text), public.identity_forget(text) from public;
grant execute on function public.identity_start(uuid), public.identity_status(text, text),
  public.identity_check(text), public.identity_forget(text) to anon, authenticated;

-- ── bot ───────────────────────────────────────────────────────────────

create or replace function public.telegram_check_identity(p_challenge text, p_user_id bigint, p_username text)
returns json language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  t player_identity_tokens%rowtype;
  p players%rowtype;
  v_other text;
  v_match boolean;
begin
  select * into t from player_identity_tokens
  where challenge = p_challenge and status = 'pending' and expires_at > now()
  for update;
  if not found then
    return json_build_object('result', 'expired');
  end if;
  select * into p from players where id = t.player_id;

  -- Once the owner was asked «Это ты?», taps by others are answered but not
  -- recorded: the site must not show «не твой» to the owner.
  select full_name into v_other from players where telegram_user_id = p_user_id and id <> p.id;
  if found then
    if t.asked_user_id is null then
      update player_identity_tokens set reject_reason = 'linked_to_other', other_player_name = v_other
      where id = t.id;
    end if;
    return json_build_object('result', 'linked_to_other', 'other_player_name', v_other);
  end if;

  if p_user_id is null then
    v_match := false;
  elsif p.telegram_user_id is not null then
    v_match := p.telegram_user_id = p_user_id;
  else
    v_match := identity_nick(p.telegram_username) <> ''
      and identity_nick(p.telegram_username) = identity_nick(p_username);
  end if;

  if not v_match then
    if t.asked_user_id is null then
      update player_identity_tokens set reject_reason = 'not_yours', other_player_name = null
      where id = t.id;
    end if;
    return json_build_object('result', 'not_yours');
  end if;

  update player_identity_tokens
  set asked_user_id = p_user_id, reject_reason = null, other_player_name = null
  where id = t.id;
  return json_build_object('result', 'ask', 'player_name', p.full_name);
end $$;

create or replace function public.telegram_answer_identity(p_challenge text, p_user_id bigint, p_yes boolean)
returns json language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  t player_identity_tokens%rowtype;
  p players%rowtype;
  v_other text;
begin
  select * into t from player_identity_tokens
  where challenge = p_challenge and status = 'pending' and expires_at > now()
    and asked_user_id = p_user_id
  for update;
  if not found then
    return json_build_object('result', 'expired');
  end if;

  if not coalesce(p_yes, false) then
    update player_identity_tokens set status = 'declined' where id = t.id;
    return json_build_object('result', 'declined');
  end if;

  select * into p from players where id = t.player_id for update;
  if p.telegram_user_id is null then
    select full_name into v_other from players where telegram_user_id = p_user_id and id <> p.id;
    if found then
      update player_identity_tokens set reject_reason = 'linked_to_other', other_player_name = v_other
      where id = t.id;
      return json_build_object('result', 'linked_to_other', 'other_player_name', v_other);
    end if;
    begin
      update players set telegram_user_id = p_user_id where id = p.id;
    exception when unique_violation then
      -- Someone (telegram_rsvp, an admin) gave this id to another player meanwhile.
      select full_name into v_other from players where telegram_user_id = p_user_id and id <> p.id;
      update player_identity_tokens set reject_reason = 'linked_to_other', other_player_name = v_other
      where id = t.id;
      return json_build_object('result', 'linked_to_other', 'other_player_name', v_other);
    end;
  elsif p.telegram_user_id <> p_user_id then
    -- The player got another Telegram id after «Это ты?» was asked.
    return json_build_object('result', 'expired');
  end if;

  update player_identity_tokens
  set status = 'confirmed', confirmed_at = now(), expires_at = now() + interval '90 days'
  where id = t.id;
  return json_build_object('result', 'confirmed', 'player_name', p.full_name);
end $$;

revoke all on function public.telegram_check_identity(text, bigint, text),
  public.telegram_answer_identity(text, bigint, boolean) from public, anon, authenticated;
grant execute on function public.telegram_check_identity(text, bigint, text),
  public.telegram_answer_identity(text, bigint, boolean) to service_role;

-- ── ratings: the rater comes from the confirmed device token ──────────

create or replace function public.submit_ratings(p_game_id uuid, p_secret text, p_ratings jsonb)
returns json
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  g games;
  v_rater uuid;
  sub_id uuid;
  item jsonb;
  ratee uuid;
  f text;
  v jsonb;
  seen uuid[] := '{}';
  fields text[] := array['skill_power', 'skill_speed', 'skill_jumping', 'skill_technique', 'skill_stamina', 'skill_intelligence', 'skill_serve', 'skill_block', 'skill_set', 'skill_attack', 'skill_reception'];
begin
  select player_id into v_rater from player_identity_tokens
  where secret_hash = identity_hash(p_secret) and status = 'confirmed' and expires_at > now();
  if v_rater is null then
    raise exception 'invalid_identity';
  end if;

  select * into g from games where id = p_game_id;
  if not found or rating_window(g.game_date, g.status) <> 'open' then
    raise exception 'rating_closed';
  end if;
  if not exists (
    select 1 from game_participants
    where game_id = p_game_id and player_id = v_rater and status = 'attended'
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
    if ratee = v_rater then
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
    values (p_game_id, v_rater)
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

revoke all on function public.submit_ratings(uuid, text, jsonb) from public;
grant execute on function public.submit_ratings(uuid, text, jsonb) to anon, authenticated;

-- The old signature trusted any player id from the client. Old cached pages
-- get a clear error instead of rating as someone else.
create or replace function public.submit_ratings(p_game_id uuid, p_rater_id uuid, p_ratings jsonb)
returns json
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'update_required';
end
$$;
