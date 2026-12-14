# Graph Report - tapscore  (2026-12-13)

## Corpus Check
- Corpus is ~38,511 words - fits in a single context window. You may not need a graph.

## Summary
- 415 nodes · 919 edges · 28 communities (17 shown, 11 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 19 edges (avg confidence: 0.84)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- App Shell & Onboarding
- Supabase Schema & RLS
- Backend Sync & Opt-in
- Agent Rules & Deferred Work
- Android App Config
- Domain Rules & Tests
- Tap Flash Fix & State
- Local DB & Outbox
- Totals & App Context
- Runtime Dependencies
- npm Scripts
- Lint & Dev Tooling
- Preset Editor & Types
- Package Manifest
- Seed Squad Script
- TypeScript Config
- Preset Persistence
- Expo Router Screens
- SQLite Module
- Task Manager Module
- GateGuard Hooks

## God Nodes (most connected - your core abstractions)
1. `getDb()` - 20 edges
2. `setSetting()` - 20 edges
3. `TapScreen()` - 18 edges
4. `AppProvider()` - 18 edges
5. `react-native` - 17 edges
6. `getSetting()` - 17 edges
7. `scripts` - 16 edges
8. `syncNow()` - 16 edges
9. `expo` - 15 edges
10. `react` - 15 edges

## Surprising Connections (you probably didn't know these)
- `syncEnabled() network gate` --references--> `syncEnabled()`  [INFERRED]
  docs/STATUS.md → src/data/sync.ts
- `resumeNightMode() (re-post sticky notification on launch)` --references--> `resumeNightMode()`  [INFERRED]
  docs/STATUS.md → src/nightMode/index.ts
- `Home-screen +1 widget (Android-first)` --semantically_similar_to--> `iOS Live Activity / Control (gated on week-4)`  [INFERRED] [semantically similar]
  docs/NEXT_RUN.md → README.md
- `Verification gate (tsc, expo lint, npm test)` --conceptually_related_to--> `AGENTS.md (agent instructions)`  [INFERRED]
  docs/STATUS.md → AGENTS.md
- `Hosted Supabase backend for testers` --references--> `Backend off by default (EXPO_PUBLIC_BACKEND=on)`  [EXTRACTED]
  docs/NEXT_RUN.md → README.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Backend opt-in / offline-only network gating** — readme_backend_opt_in, docs_status_syncenabled, src_data_sync, readme_offline_first, docs_status_pm_apk [EXTRACTED 1.00]
- **Tap flash fix (single visual update per tap)** — docs_status_tap_flash_fix, docs_status_undotoast, docs_status_applylog, docs_status_refresh [EXTRACTED 1.00]
- **Nights-only friends board (harm reduction)** — docs_status_board_ranks_by_nights, docs_status_board_rerank, readme_friends_board_rpc, supabase_migrations_20261213000100_hardening, readme_council_platform_verdict [EXTRACTED 1.00]

## Communities (28 total, 11 thin omitted)

### Community 0 - "App Shell & Onboarding"
Cohesion: 0.09
Nodes (46): expo-localization, expo-router, react, react-native, react-native-safe-area-context, Gate(), RootLayout(), COUNTRIES (+38 more)

### Community 1 - "Supabase Schema & RLS"
Cohesion: 0.07
Nodes (26): Friend-request accept step (add_friend is one-sided), Incognito audit (private logs excluded server-side), add_friend(), beer_logs, beer_logs_user_week, brands_catalog, delete_my_account(), friends_board() (+18 more)

### Community 2 - "Backend Sync & Opt-in"
Cohesion: 0.11
Nodes (36): Hosted Supabase backend for testers, syncEnabled() network gate, delete_my_account RPC, friends_board RPC, Local Supabase backend in Docker, db:seed sample squad (three anonymous friends), sync_push RPC (idempotent, per-row), submit() (+28 more)

### Community 3 - "Agent Rules & Deferred Work"
Cohesion: 0.08
Nodes (23): AGENTS.md (agent instructions), Development Build (Expo Go insufficient for native modules), EAS (build, submit, update), Full accessibility pass, ES/EN translation layer (Spanish-first), expo-system-ui install (userInterfaceStyle), Home-screen +1 widget (Android-first), NEXT_RUN.md plan (+15 more)

### Community 4 - "Android App Config"
Cohesion: 0.07
Nodes (28): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, package, permissions, predictiveBackGestureEnabled (+20 more)

### Community 5 - "Domain Rules & Tests"
Cohesion: 0.12
Nodes (23): RFC-9562, Domain rules (05:00 cutoff, Monday week, FX, Yo Invito, UUIDv7, age gate), saveLimit(), addLog(), deviceTimeZone(), today(), AGE_21, businessDay() (+15 more)

### Community 6 - "Tap Flash Fix & State"
Cohesion: 0.12
Nodes (23): AppProvider re-render split (settings/totals/sync contexts), Close out current branch (PM feedback, on-device check, pgTAP, PR), state.applyLog(log, +/-1), pgTAP tests (supabase/tests), state refresh(), resumeNightMode() (re-post sticky notification on launch), Tap flash fix (UndoToast finished check, applyLog, refresh skip), UndoToast component (+15 more)

### Community 7 - "Local DB & Outbox"
Cohesion: 0.16
Nodes (23): Claimed outbox rows + dead-letter queue (undo/sync race), Review blockers fixed (parseMoneyInput, age gate, atomic migration, outbox claim + dead-letter, consent RPC), 4-second undo window (erase vs tombstone), load(), remove(), deleteAllLocalData(), deletePreset(), getDb() (+15 more)

### Community 8 - "Totals & App Context"
Cohesion: 0.16
Nodes (18): PendingOutboxItem, Totals, totalsForDay(), totalsForWeek(), totalsWhere(), DrinkLog, onNightLog(), AppCtx (+10 more)

### Community 9 - "Runtime Dependencies"
Cohesion: 0.12
Nodes (16): dependencies, expo-constants@~58.0.16, expo-crypto@~58.0.9, expo-localization@~58.0.5, expo-notifications@~58.1.11, expo-router@~58.0.35, expo-status-bar@~58.0.6, react@19.3.0 (+8 more)

### Community 10 - "npm Scripts"
Cohesion: 0.12
Nodes (16): scripts, android, db:android, db:reset, db:seed, db:start, db:stop, db:test (+8 more)

### Community 11 - "Lint & Dev Tooling"
Cohesion: 0.15
Nodes (13): { defineConfig }, expoConfig, devDependencies, eslint@^9.0.0, eslint-config-expo@~58.0.4, supabase@^3.6.0, @types/react@~19.3.0, typescript@~6.0.3 (+5 more)

### Community 12 - "Preset Editor & Types"
Cohesion: 0.22
Nodes (12): FORMATS, Props, styles, Props, AddLogInput, DrinkFormat, LogSurface, Preset (+4 more)

### Community 13 - "Package Manifest"
Cohesion: 0.15
Nodes (12): expo@~58.1.2, expo-haptics@~58.0.8, expo-linking@~58.0.17, @react-native-community/datetimepicker@9.2.1, main, name, private, version (+4 more)

### Community 14 - "Seed Squad Script"
Cohesion: 0.20
Nodes (6): businessDate, friends, lastAvailableOffset, localDateMs, localParts, today

### Community 15 - "TypeScript Config"
Cohesion: 0.29
Nodes (6): expo/tsconfig.base, compilerOptions, allowImportingTsExtensions, strict, exclude, extends

### Community 16 - "Preset Persistence"
Cohesion: 0.33
Nodes (7): Form(), remove(), save(), newId(), seedPresetsIfEmpty(), upsertPreset(), uuidv7()

## Knowledge Gaps
- **19 isolated node(s):** `RFC-9562`, `expo/tsconfig.base`, `Expo Router (src/app routes)`, `db:seed sample squad (three anonymous friends)`, `Domain rules (05:00 cutoff, Monday week, FX, Yo Invito, UUIDv7, age gate)` (+14 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 141 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **11 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `sync_push RPC (idempotent, per-row)` connect `Backend Sync & Opt-in` to `Supabase Schema & RLS`?**
  _High betweenness centrality (0.088) - this node is a cross-community bridge._
- **What connects `RFC-9562`, `expo/tsconfig.base`, `Expo Router (src/app routes)` to the rest of the system?**
  _19 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `App Shell & Onboarding` be split into smaller, more focused modules?**
  _Cohesion score 0.09216589861751152 - nodes in this community are weakly interconnected._
- **Why does `friends_board RPC` connect `Backend Sync & Opt-in` to `Supabase Schema & RLS`?**
  _High betweenness centrality (0.084) - this node is a cross-community bridge._
- **Should `Supabase Schema & RLS` be split into smaller, more focused modules?**
  _Cohesion score 0.0730804810360777 - nodes in this community are weakly interconnected._
- **Should `Backend Sync & Opt-in` be split into smaller, more focused modules?**
  _Cohesion score 0.10526315789473684 - nodes in this community are weakly interconnected._
- **Should `Agent Rules & Deferred Work` be split into smaller, more focused modules?**
  _Cohesion score 0.07526881720430108 - nodes in this community are weakly interconnected._