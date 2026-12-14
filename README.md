# TapScore

Social drink counter, night-out spend tracker and friends-only weekly board.
Expo (React Native + TypeScript), Android-first, offline-first.

Platform decision and rationale: see the council verdict in
`/home/user/.claude/council/sessions/tapscore-platform/verdict.md`.

## Run it

```bash
npm install            # .npmrc sets legacy-peer-deps (react-dom peer conflict in SDK 58)
npm test               # domain rules: 05:00 cutoff, Monday week, FX, Yo Invito, UUIDv7, age gate
npm run typecheck
npm run lint

# Night Mode uses native notification actions + a headless task, so Expo Go is NOT enough.
npx eas-cli@latest build --profile development --platform android   # install the APK on your phone
npx expo start --dev-client
```

### Local backend

**The backend is off by default.** `npm start` (and the shared APK) run fully offline:
no Postgres, no network calls, and the Friends tab says the board isn't available.
Turn it on only when you want to test sync or the board:

```bash
npm run db:start        # start Postgres/Supabase in Docker
npm run db:seed         # optional: three sample friends with a week of logs
npm run start:backend   # Expo with EXPO_PUBLIC_BACKEND=on
npm run db:stop         # turn the backend off again
```

`npm run dev:backend` does `db:start` and `start:backend` in one step.

The Supabase stack runs locally in Docker. Copy `.env.example` to `.env`, then replace
the anon key with the value printed by `npx supabase status -o env`. The URL is
`http://127.0.0.1:54321` everywhere: on an Android emulator or USB-connected phone,
`npm run db:android` (`adb reverse tcp:54321 tcp:54321`) forwards that port to the host.
Avoid `10.0.2.2`: in Expo Go its requests can stall and block sync. Re-run
`db:android` after an emulator or phone restarts.

```bash
npm run db:start
npm run db:reset
npm run db:test
npm run db:seed
npm run db:android   # Android emulator / USB device only
```

The backend is optional. Unless `EXPO_PUBLIC_BACKEND=on`, logging stays on the device.
`npm run db:seed` creates three anonymous users, connects their friend graphs, and
adds a week of sample logs through the same consent and sync RPCs used by the app.

## Layout

| Path | What |
|---|---|
| `src/domain/` | Pure TS rules shared with the server SQL (business day, week key, FX, round split, UUIDv7, age gate, pacing). Tested with `node --test`. |
| `src/data/db.ts` | SQLite local store. Every log write also writes the outbox in one transaction. Undo inside 4 s erases locally; after that it tombstones. |
| `src/data/sync.ts` | Supabase sync over fetch: idempotent `sync_push`, friends board, invite codes, account deletion. No-op until configured. |
| `src/nightMode/` | Android ongoing notification `[+1 Same] [Undo]`, handled headlessly. Lock screen never shows count/spend. |
| `src/app/` | Expo Router screens: onboarding (age gate + consent), Tap, Board, You. |
| `supabase/migrations/` | Postgres schema, RLS, `sync_push` (server recomputes business day, flags future logs / logs queued over 72 h later / >12 drinks per hour), `friends_board`, `delete_my_account`. |

## What the friend test measures
Every log stores `surface` (`orb` / `notification`) and, for the first orb tap after opening the app,
`latency_ms` (foreground → tap). Week-4 gate (from the council): Night Mode median ≤ 3 s after drink #3,
≥ 50 % of night-2+ logs via Night Mode, ≥ 40 % of users logging 3+ nights.

## Not built yet (next steps)
- iOS Live Activity / Control (gated on week-4 results); Android Quick Settings tile fallback
  (Android 14+ lets users swipe away ongoing notifications).
- `eas.json` profiles, app icons/splash in brand colors.
- Real FX refresh from `fx_rates`; venue/brand catalog matching.
- Linking the anonymous account to email/Apple before any store release.
- Privacy policy (EN/ES/CS), DPIA, store data-safety forms.
