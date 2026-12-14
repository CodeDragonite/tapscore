import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  businessDay, weekKey, toUsdCents, fromUsdCents, splitRound, uuidv7,
  legalDrinkingAge, ageFromBirthDate, isPlausibleLogTime, shouldNudge, parseMoneyInput,
} from './index.ts';

test('2 AM Saturday counts toward Friday night', () => {
  // 2026-12-12 is a Saturday. 02:00 in Mexico City (UTC-6) = 08:00Z.
  assert.equal(businessDay(new Date('2026-12-12T08:00:00Z'), 'America/Mexico_City'), '2026-12-11');
});

test('05:00 local starts the new day; 04:59 does not', () => {
  // Prague is UTC+1 in December.
  assert.equal(businessDay(new Date('2026-12-12T03:59:00Z'), 'Europe/Prague'), '2026-12-11');
  assert.equal(businessDay(new Date('2026-12-12T04:00:00Z'), 'Europe/Prague'), '2026-12-12');
});

test('Panama business-day cutoff at 04:59 and 05:00 (UTC−5, no DST)', () => {
  assert.equal(businessDay(new Date('2026-12-13T09:59:00Z'), 'America/Panama'), '2026-12-12');
  assert.equal(businessDay(new Date('2026-12-13T10:00:00Z'), 'America/Panama'), '2026-12-13');
});

test('business day uses the zone captured on the log, not the device', () => {
  const instant = new Date('2026-12-12T06:30:00Z');
  assert.equal(businessDay(instant, 'Europe/Madrid'), '2026-12-12'); // 07:30 local
  assert.equal(businessDay(instant, 'America/Bogota'), '2026-12-11'); // 01:30 local
});

test('DST night: wall-clock minus 5h (matches Postgres)', () => {
  // Europe/Prague springs forward 2026-03-29 02:00 -> 03:00. 03:30 local = 01:30Z.
  assert.equal(businessDay(new Date('2026-03-29T01:30:00Z'), 'Europe/Prague'), '2026-03-28');
});

test('weekly reset Monday 05:00: Sunday-night 03:00 Monday still in previous week', () => {
  // Monday 2026-12-14 03:00 Madrid (UTC+1) = 02:00Z -> business day Sunday 13th
  const bd = businessDay(new Date('2026-12-14T02:00:00Z'), 'Europe/Madrid');
  assert.equal(bd, '2026-12-13');
  assert.equal(weekKey(bd), '2026-12-07');
  assert.equal(weekKey('2026-12-14'), '2026-12-14');
});

test('currency normalization to USD cents', () => {
  assert.equal(toUsdCents(9250, 'MXN', { USD: 1, EUR: 0.92, MXN: 18.5, COP: 4000, CZK: 23, GBP: 0.79 }), 500);
  assert.equal(toUsdCents(12000, 'COP'), 300); // COP has no minor units
  assert.equal(fromUsdCents(500, 'CZK'), 11500);
});

test('money input respects currency precision and common separators', () => {
  assert.equal(parseMoneyInput('12.000', 'COP'), 12000);
  assert.equal(parseMoneyInput('12,000', 'COP'), 12000);
  assert.equal(parseMoneyInput('2.50', 'USD'), 250);
  assert.equal(parseMoneyInput('2,50', 'EUR'), 250);
  assert.equal(parseMoneyInput('1,234.50', 'USD'), 123450);
  assert.equal(parseMoneyInput('-2.50', 'USD'), null);
  assert.equal(parseMoneyInput('100000000.00', 'USD'), null);
});

test('Yo Invito: drink 1, pay for 4', () => {
  assert.deepEqual(splitRound(6000, 4), { quantityConsumed: 1, totalPaidMinor: 24000, roundSize: 4 });
  assert.equal(splitRound(6000, 0).totalPaidMinor, 6000);
});

test('uuidv7 shape and time ordering', () => {
  const r = new Uint8Array(10).fill(0xab);
  const a = uuidv7(1_765_000_000_000, r);
  const b = uuidv7(1_765_000_000_001, r);
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.ok(a < b);
});

test('age gate', () => {
  assert.equal(legalDrinkingAge('us'), 21);
  assert.equal(legalDrinkingAge('MX'), 18);
  assert.equal(legalDrinkingAge('PA'), 18);
  const today = new Date('2026-12-10T12:00:00Z');
  assert.equal(ageFromBirthDate('2008-12-10', today), 18);
  assert.equal(ageFromBirthDate('2008-12-11', today), 17);
  assert.equal(ageFromBirthDate('2008-12-11', today, 'Europe/Prague'), 17);
  assert.equal(ageFromBirthDate('2008-12-10', today, 'America/Panama'), 18);
  assert.equal(ageFromBirthDate('2027-01-01', today), null);
  assert.equal(ageFromBirthDate('1900-01-01', today), null);
  assert.equal(ageFromBirthDate('2001-02-30', today), null);
});

test('age calculation uses each local calendar date around 00:30', () => {
  // In Panama the device sees Dec 13 at 00:30; in Prague it reaches Dec 13
  // while UTC is still Dec 12. Both dates use the user's local birthday.
  assert.equal(ageFromBirthDate('2008-12-13', new Date('2026-12-13T05:30:00Z'), 'America/Panama'), 18);
  assert.equal(ageFromBirthDate('2008-12-13', new Date('2026-12-12T23:30:00Z'), 'Europe/Prague'), 18);
});

test('plausibility window and pacing nudge', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  assert.ok(isPlausibleLogTime(new Date('2026-12-10T11:00:00Z'), now));
  assert.ok(!isPlausibleLogTime(new Date('2026-12-06T11:00:00Z'), now));
  assert.ok(isPlausibleLogTime(
    new Date('2026-12-06T11:00:00Z'), now, new Date('2026-12-06T11:01:00Z'),
  )); // queued while offline four days later
  assert.ok(!isPlausibleLogTime(new Date('2026-12-10T13:00:00Z'), now));
  assert.ok(!shouldNudge(3));
  assert.ok(shouldNudge(4));
});
