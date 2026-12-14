begin;
select plan(18);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, is_anonymous)
values
  ('10000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'one@test.invalid', '', now(), '{"provider":"anonymous","providers":["anonymous"]}', '{}', now(), now(), true),
  ('10000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'two@test.invalid', '', now(), '{"provider":"anonymous","providers":["anonymous"]}', '{}', now(), now(), true),
  ('10000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'three@test.invalid', '', now(), '{"provider":"anonymous","providers":["anonymous"]}', '{}', now(), now(), true);

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
select throws_ok($$select sync_push('[]'::jsonb)$$, 'P0001', 'consent required', 'sync requires logging consent');
select lives_ok($$select set_consent(true, false, 'test-v1')$$, 'logging consent can be granted by RPC');
select lives_ok($$select set_alias('One')$$, 'alias can be set by RPC');
select is(char_length(my_invite_code()), 10, 'invite codes have ten characters');
select ok(my_invite_code() ~ '^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{10}$', 'invite alphabet omits ambiguous characters');
select is((select count(*)::int from profiles), 1, 'authenticated user can select only own profile');
select throws_ok($$update profiles set alias = 'Edited' where user_id = auth.uid()$$, '42501', null, 'profile row cannot be edited directly');
select is(sync_push(jsonb_build_array(jsonb_build_object(
  'id', '10000000-0000-4000-8000-000000000011', 'preset_name', 'Private', 'format', 'bottle',
  'is_alcohol_free', false, 'quantity_consumed', 1, 'total_paid_minor', 200, 'currency_code', 'USD',
  'round_size', 1, 'is_private', false, 'logged_at', now()::text, 'queued_at', now()::text,
'tz', 'America/Panama', 'surface', 'orb', 'client_rev', 1, 'deleted_at', null
)))->0->>'status', 'ok', 'first user can push a log');
select lives_ok($$do $attempts$ begin for i in 1..10 loop perform add_friend('INVALID'); end loop; end $attempts$;$$, 'ten failed invite attempts are recorded');
select throws_ok($$select add_friend('INVALID')$$, 'P0001', 'too many invite attempts', 'invite attempts are capped per hour');

select is((select count(*)::int from fx_rates), 6, 'authenticated users can read FX rates');
select throws_ok($$update fx_rates set per_usd = 1 where currency_code = 'USD'$$, '42501', null, 'FX table is read-only');
select throws_ok($$insert into brands_catalog (brand_name) values ('test')$$, '42501', null, 'brand catalog is read-only');
select throws_ok($$insert into venues (name) values ('test')$$, '42501', null, 'venues table is read-only');

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select lives_ok($$select set_consent(true, false, 'test-v1')$$, 'second user can consent');
select is((select count(*)::int from profiles), 1, 'second user cannot see first user profile');
select is((select count(*)::int from beer_logs), 0, 'second user cannot see first user logs');
select ok((select user_id = auth.uid() from profiles), 'profile policy returns only current user');

reset role;
select * from finish();
rollback;
