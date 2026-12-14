-- TapScore MVP schema (Supabase / Postgres 15+).
-- Postgres is the source of truth. Leaderboards read a rollup table; Redis comes later as a derived cache only.

create extension if not exists pgcrypto;

-- Mirrors src/domain/index.ts businessDay(): local wall-clock minus 5h.
create or replace function tapscore_business_day(p_at timestamptz, p_tz text)
returns date language sql immutable as $$
  select ((p_at at time zone p_tz) - interval '5 hours')::date
$$;

create table profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  alias text check (char_length(alias) between 2 and 24),
  country_code char(2),
  invite_code text unique not null default upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 8)),
  consent_logging_at timestamptz,          -- explicit consent: drink logs are health-adjacent data
  consent_telemetry_at timestamptz,        -- separate opt-in for anonymized aggregates
  created_at timestamptz not null default now()
);

create table friendships (
  user_id uuid not null references auth.users(id) on delete cascade,
  friend_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

create table brands_catalog (
  id uuid primary key default gen_random_uuid(),
  brand_name text not null,
  parent_company text,
  style text,               -- includes 'Non-Alcoholic'
  abv numeric(4,2),
  unique (brand_name)
);

create table venues (
  venue_id uuid primary key default gen_random_uuid(),
  name text not null,
  country_code char(2),
  place_ref text            -- coarse place id only; never continuous GPS
);

create table beer_logs (
  id uuid primary key,                         -- client UUIDv7: offline retries are idempotent
  user_id uuid not null references auth.users(id) on delete cascade,
  brand_id uuid references brands_catalog(id),
  venue_id uuid references venues(venue_id),
  preset_name text not null,
  format text not null,
  is_alcohol_free boolean not null default false,
  venue_name text,
  quantity_consumed int not null check (quantity_consumed between 0 and 10),
  total_paid_minor bigint not null check (total_paid_minor >= 0),
  currency_code char(3) not null,
  price_usd_cents bigint not null default 0,
  round_size int not null default 1 check (round_size between 1 and 30),
  is_private boolean not null default false,
  logged_at timestamptz not null,
  tz text not null,
  business_day date not null,                  -- server-computed, wins over client
  week_key date not null,
  surface text not null default 'orb',
  latency_ms int,
  client_rev int not null default 1,
  deleted_at timestamptz,
  flagged boolean not null default false,      -- anti-cheat: excluded from boards
  server_rev bigserial,
  received_at timestamptz not null default now()
);
create index beer_logs_user_week on beer_logs (user_id, week_key) where deleted_at is null and not flagged;

create table fx_rates (
  currency_code char(3) primary key,
  per_usd numeric not null,
  updated_at timestamptz not null default now()
);
insert into fx_rates (currency_code, per_usd) values
  ('USD',1),('EUR',0.92),('MXN',18.5),('COP',4000),('CZK',23),('GBP',0.79)
on conflict do nothing;

-- RLS: users see only their own rows; boards go through security-definer functions.
alter table profiles enable row level security;
alter table friendships enable row level security;
alter table beer_logs enable row level security;
create policy own_profile on profiles for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_friendships on friendships for select using (user_id = auth.uid());
create policy own_logs on beer_logs for select using (user_id = auth.uid());

-- Idempotent batch upsert. Last-writer-wins on client_rev; tombstones always win.
create or replace function sync_push(batch jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
  n int := 0;
  v_at timestamptz;
  v_tz text;
  v_day date;
  v_minor int;
  v_rate numeric;
  v_recent int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into profiles (user_id) values (auth.uid()) on conflict do nothing;

  for r in select * from jsonb_array_elements(batch) loop
    v_at := (r->>'logged_at')::timestamptz;
    v_tz := coalesce(nullif(r->>'tz', ''), 'UTC');
    if not exists (select 1 from pg_timezone_names where name = v_tz) then v_tz := 'UTC'; end if;
    v_day := tapscore_business_day(v_at, v_tz);
    v_minor := case when r->>'currency_code' = 'COP' then 1 else 100 end;
    select per_usd into v_rate from fx_rates where currency_code = r->>'currency_code';

    -- anti-cheat: plausibility window + hourly rate cap (self-reported data, server is the referee)
    select count(*) into v_recent from beer_logs
      where user_id = auth.uid() and deleted_at is null
        and logged_at between v_at - interval '1 hour' and v_at;

    insert into beer_logs as b (
      id, user_id, preset_name, format, is_alcohol_free, venue_name, quantity_consumed,
      total_paid_minor, currency_code, price_usd_cents, round_size, is_private, logged_at, tz,
      business_day, week_key, surface, latency_ms, client_rev, deleted_at, flagged)
    values (
      (r->>'id')::uuid, auth.uid(), r->>'preset_name', r->>'format', (r->>'is_alcohol_free')::boolean,
      r->>'venue_name', (r->>'quantity_consumed')::int, (r->>'total_paid_minor')::bigint,
      r->>'currency_code',
      coalesce(round(((r->>'total_paid_minor')::numeric / v_minor) / nullif(v_rate, 0) * 100), 0),
      (r->>'round_size')::int, (r->>'is_private')::boolean, v_at, v_tz,
      v_day, date_trunc('week', v_day)::date, coalesce(r->>'surface', 'orb'),
      (r->>'latency_ms')::int, (r->>'client_rev')::int, (r->>'deleted_at')::timestamptz,
      v_at > now() + interval '5 minutes' or v_at < now() - interval '72 hours' or v_recent >= 12)
    on conflict (id) do update set
      preset_name = excluded.preset_name, quantity_consumed = excluded.quantity_consumed,
      total_paid_minor = excluded.total_paid_minor, price_usd_cents = excluded.price_usd_cents,
      is_private = excluded.is_private, client_rev = excluded.client_rev,
      deleted_at = coalesce(b.deleted_at, excluded.deleted_at)
    where b.user_id = auth.uid()
      and (excluded.client_rev > b.client_rev or excluded.deleted_at is not null);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function my_invite_code() returns text
language sql security definer set search_path = public as $$
  insert into profiles (user_id) values (auth.uid()) on conflict do nothing;
  select invite_code from profiles where user_id = auth.uid();
$$;

create or replace function set_alias(p_alias text) returns void
language sql security definer set search_path = public as $$
  insert into profiles (user_id, alias) values (auth.uid(), p_alias)
  on conflict (user_id) do update set alias = excluded.alias;
$$;

-- Friendship is mutual: redeeming a code links both directions.
create or replace function add_friend(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare v_friend uuid;
begin
  select user_id into v_friend from profiles where invite_code = upper(p_code);
  if v_friend is null or v_friend = auth.uid() then raise exception 'invalid code'; end if;
  insert into friendships values (auth.uid(), v_friend, now()), (v_friend, auth.uid(), now())
  on conflict do nothing;
end $$;

-- Friends-only weekly board. Private logs and flagged logs never count.
create or replace function friends_board(p_week_key date)
returns table (alias text, drinks bigint, nights bigint, is_me boolean)
language sql security definer set search_path = public as $$
  with squad as (
    select auth.uid() as uid
    union select friend_id from friendships where user_id = auth.uid()
  )
  select coalesce(p.alias, 'Friend'),
         coalesce(sum(l.quantity_consumed) filter (where not l.is_alcohol_free), 0),
         count(distinct l.business_day),
         s.uid = auth.uid()
  from squad s
  left join profiles p on p.user_id = s.uid
  left join beer_logs l on l.user_id = s.uid and l.week_key = p_week_key
       and l.deleted_at is null and not l.flagged and not l.is_private
  group by s.uid, p.alias
  order by 2 desc, 3 desc;
$$;

-- Account deletion (App Store 5.1.1(v), Play, GDPR Art. 17). Cascades to logs, profile, friendships.
create or replace function delete_my_account() returns void
language sql security definer set search_path = public, auth as $$
  delete from auth.users where id = auth.uid();
$$;

revoke all on function sync_push(jsonb), my_invite_code(), set_alias(text), add_friend(text),
  friends_board(date), delete_my_account() from public, anon;
grant execute on function sync_push(jsonb), my_invite_code(), set_alias(text), add_friend(text),
  friends_board(date), delete_my_account() to authenticated;
