# TapScore: project status

_Last updated: 2026-12-13 · branch `feat/panama-hardening` (merged into `master`, no remote yet) · Expo SDK 58_

## What TapScore is
A one-tap drink logger built mobile-first and offline-first. Every log goes to local SQLite
first. Sync to Supabase is optional. Friends see a weekly board ranked by **nights showed
up**, never by drink count.

## Current state

### Done on `feat/panama-hardening` (merged into `master`, no remote yet)
- **Panama-first market.** PA is the default country and currency (USD); MX/CO/CZ/ES/US/UK stay selectable.
  The PA presets are Nacional, Importada and Sin alcohol.
- **Review blockers fixed.** Money parsing (`parseMoneyInput`), a local-date age gate with a
  date picker, an atomic SQLite migration, claimed outbox rows plus a dead-letter queue
  (undo/sync race), a sync client with per-row results, and a consent RPC.
- **Database hardening** (`supabase/migrations/20261213000100_hardening.sql`): RLS on the
  reference tables, write access to profiles only through RPCs, per-row `sync_push`,
  invite-code rate limits, `remove_friend`, and a `friends_board` that returns nights only.
- **Board re-rank.** Seven dots per friend, a "Regular" tag at 4+ nights, and no drink counts visible to friends.
- **Local Docker backend.** Supabase CLI config, a seed script and pgTAP tests in `supabase/tests/`.
- **Backend OFF by default** (2026-12-13). Sync runs only when `EXPO_PUBLIC_BACKEND=on`
  (`src/data/sync.ts` `syncEnabled()`). All network traffic goes through `sync.ts`, so
  `npm start` and the shared APK make no network calls at all.
- **Tap "flash" fixed** (2026-12-13):
  - `UndoToast`: an interrupted slide-out no longer hides a freshly created toast (it checks `finished`).
  - `state.applyLog(log, ±1)` updates the totals immediately from the row just written, so one
    tap is one visual update; `refresh()` then reconciles to the same numbers.
  - `refresh()` skips state updates when the day/week, presets or totals haven't changed.
  - The pending-sync badge and the online dot are hidden while the backend is off.
- **Night Mode resume** (2026-12-13): on launch, `resumeNightMode()` re-posts the sticky
  notification (it is lost after a reboot or force-stop). If notification permission was
  revoked, it switches the setting off.
- **Incognito audit**: OK. Private logs are excluded server-side
  (`hardening.sql:218`), and the notification never shows counts or spend.

### Verified
- `npx tsc --noEmit` passes · `npx expo lint`: 0 errors, 1 warning (an unused eslint-disable) · `npm test`: 13/13 pass.
- **Not run this session**: `npm run db:test` (pgTAP; needs Docker) and on-device checks of
  the flash fix and Night Mode resume.

### APK for the product manager
- Built locally with `./gradlew assembleRelease` from a freshly prebuilt `android/`.
  It is an **offline build** (backend off) and is signed with the **debug keystore**: fine
  for sideloading, not for the Play Store.
- **Send this file:** `dist/TapScore-1.0.0-offline-2026-12-13.apk` (82 MB, built 2026-12-13 21:28). It is a copy, because `prebuild --clean` wipes `android/`. `dist/` is gitignored.
- The friends board shows "not available in this build". This is expected, because there is no hosted backend yet.

## How to run

```bash
npm start               # offline (default): no backend, no network
npm run android         # dev build on emulator/device (expo run:android)

# Backend only when you want it:
npm run db:start        # Postgres/Supabase in Docker
npm run db:seed         # sample squad
npm run start:backend   # Expo with EXPO_PUBLIC_BACKEND=on
npm run db:stop
npm run db:test         # pgTAP suite

npx tsc --noEmit && npx expo lint && npm test   # gate before "done"
```

Build an APK again (local, no EAS login needed):
```bash
CI=1 npx expo prebuild --platform android --clean --no-install
cd android && ANDROID_HOME=$HOME/Library/Android/sdk ./gradlew assembleRelease
```

## Key decisions (and why)
| Decision | Why |
|---|---|
| Board ranks by nights, never drinks | Store-rejection risk and harm reduction (council verdict). |
| Panama first | Launch market. Balboa is pegged 1:1 to USD, so prices are shown in $. |
| Backend opt-in (`EXPO_PUBLIC_BACKEND=on`) | There is no hosted backend for tests yet; it must be possible to test fully offline and to turn Postgres on at will. |
| Local Gradle build, not EAS | EAS isn't logged in on this machine; a local build needs no account. |
| Night Mode is Android-only | It relies on sticky notification actions with a headless task. |

## Knowledge graph (graphify)
- `graphify-out/graph.json`, `GRAPH_REPORT.md` and `graph.html` (open it in a browser): 415 nodes, 919 edges, 28 communities,
  covering code, SQL migrations and these docs. The most connected nodes are `getDb()`, `setSetting()`, `TapScreen()`, `AppProvider()` and `syncNow()`.
- Query: `graphify query "how does a tap reach the friends board?"`. Refresh it after changes with `/graphify . --update`.
- Needs the SQL extra (`uv tool install 'graphifyy[sql]'`) so that migrations are parsed.

## Tooling notes
- **Codex** (`codex:rescue`) **can't run on this account.** The ChatGPT login rejects
  `gpt-5.4`, `gpt-5.3-codex` and `gpt-5.3-codex-spark`. Fix it with API-key auth or a supported
  model in `~/.codex/config.toml`. Until then, Claude makes the changes directly.
- Hooks in this setup (GateGuard) ask for facts before the first Bash command and the first edit of each file.
