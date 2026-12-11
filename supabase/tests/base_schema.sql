-- Minimal stand-in for the production schema (created outside migrations).
-- Mirrors src/types/database.ts; used only by scripts/sql-test.sh.
create extension if not exists pgcrypto;

do $$ begin
  create role anon nologin;
exception when duplicate_object then null; end $$;
do $$ begin
  create role authenticated nologin;
exception when duplicate_object then null; end $$;
do $$ begin
  create role service_role nologin;
exception when duplicate_object then null; end $$;

-- Supabase auth stand-in: users table and auth.uid() from the JWT "sub" claim.
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated;

-- Supabase storage stand-in: buckets, objects (RLS on) and storage.foldername().
create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key, name text not null, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id), name text, owner uuid
);
alter table storage.objects enable row level security;
create or replace function storage.foldername(name text) returns text[]
language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;
grant usage on schema storage to anon, authenticated;
grant select, insert, update, delete on storage.objects to authenticated;

create type game_status as enum ('planned', 'completed', 'cancelled');
create type participant_status as enum ('invited', 'confirmed', 'attended', 'absent', 'cancelled');
create type payment_method as enum ('cash', 'bank_transfer', 'other');
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

create table players (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  is_active boolean not null default true,
  notes text, phone text, positions text[],
  telegram_url text, telegram_username text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table venues (
  id uuid primary key default gen_random_uuid(),
  name text not null, address text, map_url text,
  hourly_price numeric, currency text not null default 'KGS', notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table games (
  id uuid primary key default gen_random_uuid(),
  title text, game_date date not null,
  start_time time not null, end_time time,
  status game_status not null default 'planned',
  venue_id uuid references venues(id),
  total_cost numeric, cost_source text not null default 'manual' check (cost_source in ('manual', 'venue_auto')),
  max_players int, notes text, price_per_player numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table game_participants (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references games(id) on delete cascade,
  player_id uuid not null references players(id) on delete cascade,
  status participant_status not null default 'invited',
  has_paid boolean not null default false,
  paid_amount numeric, payment_method payment_method, payment_note text,
  is_billable boolean not null default true,
  played_minutes int, attendance_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint game_participants_unique unique (game_id, player_id)
);

alter table players enable row level security;
alter table games enable row level security;
alter table game_participants enable row level security;
alter table venues enable row level security;
grant usage on schema public to anon, authenticated;

-- Supabase's default privileges: every new function in public is executable
-- by anon and authenticated directly (revoking from PUBLIC is not enough).
alter default privileges in schema public grant execute on functions to anon, authenticated;
