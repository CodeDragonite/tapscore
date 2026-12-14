begin;
select plan(9);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, is_anonymous)
values
  ('30000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'board-one@test.invalid', '', now(), '{"provider":"anonymous","providers":["anonymous"]}', '{}', now(), now(), true),
  ('30000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'board-two@test.invalid', '', now(), '{"provider":"anonymous","providers":["anonymous"]}', '{}', now(), now(), true),
  ('30000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'board-three@test.invalid', '', now(), '{"provider":"anonymous","providers":["anonymous"]}', '{}', now(), now(), true),
  ('30000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'board-four@test.invalid', '', now(), '{"provider":"anonymous","providers":["anonymous"]}', '{}', now(), now(), true);
insert into profiles (user_id, alias, consent_logging_at)
values
  ('30000000-0000-4000-8000-000000000001', 'Me', now()),
  ('30000000-0000-4000-8000-000000000002', 'Alpha', now()),
  ('30000000-0000-4000-8000-000000000003', 'Beta', now()),
  ('30000000-0000-4000-8000-000000000004', 'Gamma', now());
insert into friendships (user_id, friend_id) values
  ('30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002'),
  ('30000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000003'),
  ('30000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000004'),
  ('30000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000001');

insert into beer_logs (id, user_id, preset_name, format, is_alcohol_free, quantity_consumed,
  total_paid_minor, currency_code, round_size, is_private, logged_at, tz, business_day, week_key, surface)
values
  ('30000000-0000-4000-8000-000000000101', '30000000-0000-4000-8000-000000000002', 'Nacional', 'bottle', false, 1, 200, 'USD', 1, false, now(), 'America/Panama', tapscore_business_day(now(), 'America/Panama'), date_trunc('week', tapscore_business_day(now(), 'America/Panama'))::date, 'orb'),
  ('30000000-0000-4000-8000-000000000102', '30000000-0000-4000-8000-000000000002', 'Sin alcohol', 'bottle', true, 1, 200, 'USD', 1, false, now() - interval '2 minutes', 'America/Panama', tapscore_business_day(now(), 'America/Panama'), date_trunc('week', tapscore_business_day(now(), 'America/Panama'))::date, 'orb'),
  ('30000000-0000-4000-8000-000000000103', '30000000-0000-4000-8000-000000000003', 'Nacional', 'bottle', false, 1, 200, 'USD', 1, false, now(), 'America/Panama', tapscore_business_day(now(), 'America/Panama'), date_trunc('week', tapscore_business_day(now(), 'America/Panama'))::date, 'notification'),
  ('30000000-0000-4000-8000-000000000104', '30000000-0000-4000-8000-000000000004', 'Nacional', 'bottle', false, 1, 200, 'USD', 1, false, now(), 'America/Panama', tapscore_business_day(now(), 'America/Panama'), date_trunc('week', tapscore_business_day(now(), 'America/Panama'))::date, 'orb');

select set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select ok(strpos(pg_get_function_result('public.friends_board(date)'::regprocedure), 'drinks') = 0, 'board RPC has no drinks column');
select is((select nights from friends_board(date_trunc('week', tapscore_business_day(now(), 'America/Panama'))::date) where friend_id = '30000000-0000-4000-8000-000000000002'), 1, 'two live logs including alcohol-free count as one night');
select is((select nights from friends_board(date_trunc('week', tapscore_business_day(now(), 'America/Panama'))::date) where friend_id = '30000000-0000-4000-8000-000000000003'), 1, 'one notification log counts as a night');
select is((select nights from friends_board(date_trunc('week', tapscore_business_day(now(), 'America/Panama'))::date) where friend_id = '30000000-0000-4000-8000-000000000004'), 0, 'one ordinary log does not count');
select is((select alias from friends_board(date_trunc('week', tapscore_business_day(now(), 'America/Panama'))::date) order by nights desc, alias limit 1), 'Alpha', 'board is ordered by nights then alias');
select lives_ok($$select remove_friend('30000000-0000-4000-8000-000000000002')$$, 'friend removal RPC succeeds');
select is((select count(*)::int from friendships where friend_id = '30000000-0000-4000-8000-000000000001' and user_id = '30000000-0000-4000-8000-000000000002'), 0, 'friend removal deletes both directions');
select lives_ok($$select delete_my_account()$$, 'account deletion RPC succeeds');
select is((select count(*)::int from profiles where user_id = '30000000-0000-4000-8000-000000000001'), 0, 'account deletion cascades to profile');

select * from finish();
rollback;
