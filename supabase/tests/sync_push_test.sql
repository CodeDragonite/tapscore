begin;
select plan(14);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, is_anonymous)
values ('20000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'sync@test.invalid', '', now(), '{"provider":"anonymous","providers":["anonymous"]}', '{}', now(), now(), true);
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select lives_ok($$select set_consent(true, false, 'test-v1')$$, 'consent is saved');

select is(
  sync_push(jsonb_build_array(jsonb_build_object(
    'id', '20000000-0000-4000-8000-000000000011', 'preset_name', 'Nacional', 'format', 'bottle',
    'is_alcohol_free', false, 'quantity_consumed', 1, 'total_paid_minor', 200, 'currency_code', 'USD',
    'round_size', 1, 'is_private', false, 'logged_at', now()::text, 'queued_at', now()::text,
    'tz', 'America/Panama', 'surface', 'orb', 'client_rev', 1, 'deleted_at', null
  )))->0->>'status', 'ok', 'first push is acknowledged');
select is(
  sync_push(jsonb_build_array(jsonb_build_object(
    'id', '20000000-0000-4000-8000-000000000011', 'preset_name', 'Nacional', 'format', 'bottle',
    'is_alcohol_free', false, 'quantity_consumed', 1, 'total_paid_minor', 200, 'currency_code', 'USD',
    'round_size', 1, 'is_private', false, 'logged_at', now()::text, 'queued_at', now()::text,
    'tz', 'America/Panama', 'surface', 'orb', 'client_rev', 1, 'deleted_at', null
  )))->0->>'status', 'stale', 'same revision is idempotently stale');
select is((select count(*)::int from beer_logs where id = '20000000-0000-4000-8000-000000000011'), 1, 're-push does not duplicate');

select is(
  sync_push(jsonb_build_array(jsonb_build_object(
    'id', '20000000-0000-4000-8000-000000000011', 'preset_name', 'Nacional', 'format', 'bottle',
    'is_alcohol_free', false, 'quantity_consumed', 1, 'total_paid_minor', 200, 'currency_code', 'USD',
    'round_size', 1, 'is_private', false, 'logged_at', now()::text, 'queued_at', now()::text,
    'tz', 'America/Panama', 'surface', 'orb', 'client_rev', 0, 'deleted_at', null
  )))->0->>'status', 'stale', 'lower client revision is stale');

select is(
  sync_push(jsonb_build_array(jsonb_build_object(
    'id', '20000000-0000-4000-8000-000000000011', 'preset_name', 'Nacional', 'format', 'bottle',
    'is_alcohol_free', false, 'quantity_consumed', 1, 'total_paid_minor', 200, 'currency_code', 'USD',
    'round_size', 1, 'is_private', false, 'logged_at', now()::text, 'queued_at', now()::text,
    'tz', 'America/Panama', 'surface', 'orb', 'client_rev', 3, 'deleted_at', now()::text
  )))->0->>'status', 'ok', 'tombstone update is accepted');
select is(
  sync_push(jsonb_build_array(jsonb_build_object(
    'id', '20000000-0000-4000-8000-000000000011', 'preset_name', 'Nacional', 'format', 'bottle',
    'is_alcohol_free', false, 'quantity_consumed', 1, 'total_paid_minor', 200, 'currency_code', 'USD',
    'round_size', 1, 'is_private', false, 'logged_at', now()::text, 'queued_at', now()::text,
    'tz', 'America/Panama', 'surface', 'orb', 'client_rev', 5, 'deleted_at', null
  )))->0->>'status', 'stale', 'a tombstone cannot be restored');

select is(
  sync_push(jsonb_build_array(
    jsonb_build_object('id', 'bad-row', 'quantity_consumed', 1),
    jsonb_build_object(
      'id', '20000000-0000-4000-8000-000000000012', 'preset_name', 'Nacional', 'format', 'bottle',
      'is_alcohol_free', false, 'quantity_consumed', 1, 'total_paid_minor', 200, 'currency_code', 'USD',
      'round_size', 1, 'is_private', false, 'logged_at', now()::text, 'queued_at', now()::text,
      'tz', 'America/Panama', 'surface', 'orb', 'client_rev', 1, 'deleted_at', null
    )
  ))->0->>'status', 'rejected', 'invalid row is isolated and rejected');
select is(
  sync_push(jsonb_build_array(
    jsonb_build_object('id', 'also-bad', 'quantity_consumed', 1),
    jsonb_build_object(
      'id', '20000000-0000-4000-8000-000000000014', 'preset_name', 'Nacional', 'format', 'bottle',
      'is_alcohol_free', false, 'quantity_consumed', 1, 'total_paid_minor', 200, 'currency_code', 'USD',
      'round_size', 1, 'is_private', false, 'logged_at', now()::text, 'queued_at', now()::text,
      'tz', 'America/Panama', 'surface', 'orb', 'client_rev', 1, 'deleted_at', null
    )
  ))->1->>'status', 'ok', 'good row succeeds in batch with bad row');
select is(
  sync_push(jsonb_build_array(jsonb_build_object(
  'id', '20000000-0000-4000-8000-000000000013', 'preset_name', 'Nacional', 'format', 'bottle',
  'is_alcohol_free', false, 'quantity_consumed', 1, 'total_paid_minor', 200, 'currency_code', 'USD',
  'round_size', 1, 'is_private', false, 'logged_at', (now() - interval '4 days')::text,
  'queued_at', (now() - interval '4 days' + interval '1 minute')::text,
  'tz', 'America/Panama', 'surface', 'orb', 'client_rev', 1, 'deleted_at', null
  )))->0->>'status', 'ok', 'offline delay within client queue age is accepted');
select is((select flagged from beer_logs where id = '20000000-0000-4000-8000-000000000013'), false, 'four days offline is not flagged');

select is(
  sync_push(jsonb_build_array(jsonb_build_object(
  'id', '20000000-0000-4000-8000-000000000014', 'preset_name', 'Nacional', 'format', 'bottle',
  'is_alcohol_free', false, 'quantity_consumed', 1, 'total_paid_minor', 200, 'currency_code', 'USD',
  'round_size', 1, 'is_private', false, 'logged_at', (now() - interval '10 days')::text,
  'queued_at', (now() - interval '10 days' + interval '1 minute')::text,
  'tz', 'America/Panama', 'surface', 'bogus', 'client_rev', 1, 'deleted_at', null
  )))->0->>'status', 'ok', 'stale queue claim is accepted');
select is((select flagged from beer_logs where id = '20000000-0000-4000-8000-000000000014'), true,
  'queued_at older than the 7-day offline window is flagged (client cannot backdate freely)');
select is((select surface from beer_logs where id = '20000000-0000-4000-8000-000000000014'), 'orb',
  'unknown surface is coerced to orb');

select * from finish();
rollback;
