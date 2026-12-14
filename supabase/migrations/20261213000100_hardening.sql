-- Hardening for the Panama launch. RPCs are the only write path for profiles,
-- logs, and reference data. Keep domain rules mirrored in src/domain/index.ts.

create extension if not exists pgcrypto;

alter table public.fx_rates
  add column if not exists minor_units int not null default 100;
update public.fx_rates set minor_units = 1 where currency_code = 'COP';

alter table public.fx_rates enable row level security;
alter table public.brands_catalog enable row level security;
alter table public.venues enable row level security;

create policy authenticated_read_fx_rates on public.fx_rates
  for select to authenticated using (true);
create policy authenticated_read_brands on public.brands_catalog
  for select to authenticated using (true);
create policy authenticated_read_venues on public.venues
  for select to authenticated using (true);

revoke all on public.fx_rates, public.brands_catalog, public.venues from anon;
revoke insert, update, delete, truncate, references, trigger on public.fx_rates,
  public.brands_catalog, public.venues from authenticated;
grant select on public.fx_rates, public.brands_catalog, public.venues to authenticated;

alter table public.profiles add column if not exists consent_version text;
alter table public.profiles add column if not exists board_viewed_at timestamptz;
drop policy if exists own_profile on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete, truncate, references, trigger on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;

create or replace function public.tapscore_business_day(p_at timestamptz, p_tz text)
returns date
language sql
stable
as $$
  select ((p_at at time zone p_tz) - interval '5 hours')::date
$$;

create or replace function public.generate_invite_code()
returns text
language plpgsql
volatile
set search_path = public, extensions, pg_temp
as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  bytes bytea := gen_random_bytes(10);
  code text := '';
  i int;
begin
  for i in 0..9 loop
    code := code || substr(alphabet, (get_byte(bytes, i) % length(alphabet)) + 1, 1);
  end loop;
  return code;
end;
$$;

alter table public.profiles alter column invite_code set default public.generate_invite_code();
update public.profiles set invite_code = public.generate_invite_code()
  where char_length(invite_code) <> 10;

create table public.invite_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now(),
  succeeded boolean not null
);
create index invite_attempts_user_failed on public.invite_attempts (user_id, attempted_at desc)
  where not succeeded;
alter table public.invite_attempts enable row level security;
revoke all on public.invite_attempts from public, anon, authenticated;

create or replace function public.set_alias(p_alias text)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_alias is not null and btrim(p_alias) <> '' and char_length(btrim(p_alias)) not between 2 and 24 then
    raise exception 'alias must be 2 to 24 characters';
  end if;
  insert into public.profiles (user_id, alias)
  values (auth.uid(), nullif(btrim(p_alias), ''))
  on conflict (user_id) do update set alias = excluded.alias;
end;
$$;

create or replace function public.set_consent(p_logging boolean, p_telemetry boolean, p_version text)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into public.profiles as current_profile
    (user_id, consent_logging_at, consent_telemetry_at, consent_version)
  values (
    auth.uid(),
    case when p_logging then now() else null end,
    case when p_telemetry then now() else null end,
    nullif(btrim(p_version), '')
  )
  on conflict (user_id) do update set
    consent_logging_at = case when p_logging then coalesce(current_profile.consent_logging_at, now()) else null end,
    consent_telemetry_at = case when p_telemetry then coalesce(current_profile.consent_telemetry_at, now()) else null end,
    consent_version = nullif(btrim(p_version), ''),
    board_viewed_at = case when p_telemetry then current_profile.board_viewed_at else null end;
end;
$$;

create or replace function public.set_board_viewed_at(p_at timestamptz)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not exists (
    select 1 from public.profiles
    where user_id = auth.uid() and consent_telemetry_at is not null
  ) then
    raise exception 'telemetry consent required';
  end if;
  insert into public.profiles as current_profile (user_id, board_viewed_at)
  values (auth.uid(), p_at)
  on conflict (user_id) do update set
    board_viewed_at = greatest(coalesce(current_profile.board_viewed_at, '-infinity'::timestamptz), excluded.board_viewed_at);
end;
$$;

create or replace function public.my_invite_code()
returns text
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare code text;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into public.profiles (user_id) values (auth.uid()) on conflict do nothing;
  select invite_code into code from public.profiles where user_id = auth.uid();
  return code;
end;
$$;

drop function if exists public.add_friend(text);
create function public.add_friend(p_code text)
returns boolean
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  friend uuid;
  failed_attempts int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
  select count(*) into failed_attempts from public.invite_attempts
    where user_id = auth.uid() and not succeeded and attempted_at > now() - interval '1 hour';
  if failed_attempts >= 10 then raise exception 'too many invite attempts'; end if;

  select user_id into friend from public.profiles
    where invite_code = upper(btrim(p_code));
  if friend is null or friend = auth.uid() then
    insert into public.invite_attempts (user_id, succeeded) values (auth.uid(), false);
    return false;
  end if;

  insert into public.friendships (user_id, friend_id)
    values (auth.uid(), friend), (friend, auth.uid()) on conflict do nothing;
  insert into public.invite_attempts (user_id, succeeded) values (auth.uid(), true);
  return true;
end;
$$;

create or replace function public.remove_friend(p_friend uuid)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  delete from public.friendships
    where (user_id = auth.uid() and friend_id = p_friend)
       or (user_id = p_friend and friend_id = auth.uid());
end;
$$;

drop function if exists public.friends_board(date);
create function public.friends_board(p_week_key date)
returns table (friend_id uuid, alias text, nights int, is_me boolean)
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  with squad as (
    select auth.uid() as uid
    union
    select f.friend_id from public.friendships f where f.user_id = auth.uid()
  ), nightly as (
    select l.user_id, l.business_day,
           count(*) filter (where l.surface = 'notification') > 0
             or count(*) >= 2 as showed_up
    from public.beer_logs l
    where l.week_key = p_week_key
      and l.deleted_at is null
      and not l.flagged
      and not l.is_private
    group by l.user_id, l.business_day
  ), totals as (
    select n.user_id, (count(*) filter (where n.showed_up))::int as nights
    from nightly n
    group by n.user_id
  )
  select s.uid,
         coalesce(p.alias, 'Friend'),
         coalesce(t.nights, 0),
         s.uid = auth.uid()
  from squad s
  left join public.profiles p on p.user_id = s.uid
  left join totals t on t.user_id = s.uid
  order by 3 desc, 2 asc;
$$;

drop function if exists public.sync_push(jsonb);
create function public.sync_push(batch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  r jsonb;
  v_id uuid;
  v_owner uuid;
  v_at timestamptz;
  v_queued_at timestamptz;
  v_tz text;
  v_day date;
  v_minor int;
  v_rate numeric;
  v_recent int;
  v_quantity int;
  v_client_rev int;
  v_existing_rev int;
  v_existing_deleted_at timestamptz;
  v_status text;
  v_error text;
  v_results jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not exists (
    select 1 from public.profiles
    where user_id = auth.uid() and consent_logging_at is not null
  ) then
    raise exception 'consent required';
  end if;
  if jsonb_typeof(batch) <> 'array' then raise exception 'batch must be an array'; end if;

  for r in select value from jsonb_array_elements(batch) loop
    v_id := null;
    v_error := null;
    begin
      v_id := (r->>'id')::uuid;
      v_at := (r->>'logged_at')::timestamptz;
      -- queued_at is client-supplied: never let it be in the future (it would widen
      -- the backdating window); a claimed queue older than 7 days is flagged below.
      v_queued_at := least(coalesce((r->>'queued_at')::timestamptz, now()), now());
      v_tz := coalesce(nullif(r->>'tz', ''), 'UTC');
      if not exists (select 1 from pg_timezone_names where name = v_tz) then v_tz := 'UTC'; end if;
      v_day := public.tapscore_business_day(v_at, v_tz);
      v_quantity := (r->>'quantity_consumed')::int;
      v_client_rev := coalesce((r->>'client_rev')::int, 1);

      if v_quantity not between 0 and 10 then raise exception 'quantity_consumed must be 0 to 10'; end if;
      if (r->>'total_paid_minor')::bigint < 0 then raise exception 'total_paid_minor cannot be negative'; end if;

      select user_id, client_rev, deleted_at into v_owner, v_existing_rev, v_existing_deleted_at
        from public.beer_logs where id = (r->>'id')::uuid;
      if found then
        if v_owner <> auth.uid() then raise exception 'log id belongs to another user'; end if;
        if v_existing_deleted_at is not null and r->>'deleted_at' is null then
          v_results := v_results || jsonb_build_array(jsonb_build_object('id', v_id, 'status', 'stale', 'error', null));
          continue;
        end if;
        if v_existing_rev >= v_client_rev and r->>'deleted_at' is null then
          v_results := v_results || jsonb_build_array(jsonb_build_object('id', v_id, 'status', 'stale', 'error', null));
          continue;
        end if;
      end if;

      select minor_units, per_usd into v_minor, v_rate
        from public.fx_rates where currency_code = r->>'currency_code';
      if v_minor is null or v_minor < 1 then raise exception 'unsupported currency'; end if;

      select coalesce(sum(quantity_consumed), 0)::int into v_recent
        from public.beer_logs
        where user_id = auth.uid() and id <> (r->>'id')::uuid
          and deleted_at is null and logged_at between v_at - interval '1 hour' and v_at;

      insert into public.beer_logs as b (
        id, user_id, preset_name, format, is_alcohol_free, venue_name, quantity_consumed,
        total_paid_minor, currency_code, price_usd_cents, round_size, is_private, logged_at, tz,
        business_day, week_key, surface, latency_ms, client_rev, deleted_at, flagged
      ) values (
        (r->>'id')::uuid, auth.uid(), r->>'preset_name', r->>'format', coalesce((r->>'is_alcohol_free')::boolean, false),
        r->>'venue_name', v_quantity, (r->>'total_paid_minor')::bigint, r->>'currency_code',
        coalesce(round((((r->>'total_paid_minor')::numeric / v_minor) / nullif(v_rate, 0)) * 100), 0),
        coalesce((r->>'round_size')::int, 1), coalesce((r->>'is_private')::boolean, false), v_at, v_tz,
        v_day, date_trunc('week', v_day)::date, case when r->>'surface' in ('orb', 'notification', 'manual') then r->>'surface' else 'orb' end,
        nullif(r->>'latency_ms', '')::int, v_client_rev, nullif(r->>'deleted_at', '')::timestamptz,
        v_at > now() + interval '5 minutes'
          or v_at < v_queued_at - interval '72 hours'
          or v_queued_at < now() - interval '7 days' -- max trusted offline window
          or v_recent + v_quantity > 12
      )
      on conflict (id) do update set
        preset_name = excluded.preset_name,
        format = excluded.format,
        is_alcohol_free = excluded.is_alcohol_free,
        venue_name = excluded.venue_name,
        quantity_consumed = excluded.quantity_consumed,
        total_paid_minor = excluded.total_paid_minor,
        currency_code = excluded.currency_code,
        price_usd_cents = excluded.price_usd_cents,
        round_size = excluded.round_size,
        is_private = excluded.is_private,
        logged_at = excluded.logged_at,
        tz = excluded.tz,
        business_day = excluded.business_day,
        week_key = excluded.week_key,
        surface = excluded.surface,
        latency_ms = excluded.latency_ms,
        client_rev = greatest(b.client_rev, excluded.client_rev),
        deleted_at = coalesce(b.deleted_at, excluded.deleted_at),
        flagged = excluded.flagged
      where b.user_id = auth.uid()
        and (excluded.deleted_at is not null or excluded.client_rev > b.client_rev);

      get diagnostics v_recent = row_count;
      v_status := case when v_recent > 0 then 'ok' else 'stale' end;
      v_results := v_results || jsonb_build_array(jsonb_build_object('id', v_id, 'status', v_status, 'error', null));
    exception when others then
      v_error := left(sqlerrm, 240);
      v_results := v_results || jsonb_build_array(jsonb_build_object('id', v_id, 'status', 'rejected', 'error', v_error));
    end;
  end loop;
  return v_results;
end;
$$;

create or replace function public.delete_my_account()
returns void
language sql
security definer
set search_path = public, auth, pg_temp
as $$
  delete from auth.users where id = auth.uid();
$$;

revoke all on function public.sync_push(jsonb) from public, anon;
revoke all on function public.generate_invite_code() from public, anon;
revoke all on function public.my_invite_code() from public, anon;
revoke all on function public.set_alias(text) from public, anon;
revoke all on function public.set_consent(boolean, boolean, text) from public, anon;
revoke all on function public.set_board_viewed_at(timestamptz) from public, anon;
revoke all on function public.add_friend(text) from public, anon;
revoke all on function public.remove_friend(uuid) from public, anon;
revoke all on function public.friends_board(date) from public, anon;
revoke all on function public.delete_my_account() from public, anon;

grant execute on function public.sync_push(jsonb) to authenticated;
grant execute on function public.generate_invite_code() to authenticated;
grant execute on function public.my_invite_code() to authenticated;
grant execute on function public.set_alias(text) to authenticated;
grant execute on function public.set_consent(boolean, boolean, text) to authenticated;
grant execute on function public.set_board_viewed_at(timestamptz) to authenticated;
grant execute on function public.add_friend(text) to authenticated;
grant execute on function public.remove_friend(uuid) to authenticated;
grant execute on function public.friends_board(date) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
