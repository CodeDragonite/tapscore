# Graph Report - tapscore  (2026-12-14)

## Corpus Check
- 39 files · ~19,947 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 4 file(s) not represented in the graph (top: (none) 2, .example 1, .jsonc 1)

## Summary
- 417 nodes · 922 edges · 20 communities (11 shown, 9 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 19 edges (avg confidence: 0.84)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `4ca55b05`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- App Shell & Onboarding
- Supabase Schema & RLS
- Backend Sync & Opt-in
- Agent Rules & Deferred Work
- Android App Config
- Domain Rules & Tests
- db.ts
- package.json
- npm Scripts
- Seed Squad Script
- TypeScript Config
- Expo Router Screens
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
- **Nights-only friends board (harm reduction)** — docs_status_board_ranks_by_nights, docs_status_board_rerank, readme_friends_board_rpc, supabase_migrations_20261213000100_hardening, readme_council_platform_verdict [EXTRACTED 1.00]
- **Tap flash fix (single visual update per tap)** — docs_status_tap_flash_fix, docs_status_undotoast, docs_status_applylog, docs_status_refresh [EXTRACTED 1.00]

## Communities (20 total, 9 thin omitted)

### Community 0 - "App Shell & Onboarding"
Cohesion: 0.09
Nodes (49): expo-router, react, react-native, react-native-safe-area-context, Gate(), RootLayout(), COUNTRIES, styles (+41 more)

### Community 1 - "Supabase Schema & RLS"
Cohesion: 0.07
Nodes (26): Friend-request accept step (add_friend is one-sided), Incognito audit (private logs excluded server-side), add_friend(), beer_logs, beer_logs_user_week, brands_catalog, delete_my_account(), friends_board() (+18 more)

### Community 2 - "Backend Sync & Opt-in"
Cohesion: 0.10
Nodes (36): resumeNightMode() (re-post sticky notification on launch), delete_my_account RPC, friends_board RPC, Local Supabase backend in Docker, db:seed sample squad (three anonymous friends), sync_push RPC (idempotent, per-row), ackOutbox(), getSetting() (+28 more)

### Community 3 - "Agent Rules & Deferred Work"
Cohesion: 0.06
Nodes (32): AGENTS.md (agent instructions), Development Build (Expo Go insufficient for native modules), EAS (build, submit, update), Full accessibility pass, AppProvider re-render split (settings/totals/sync contexts), Close out current branch (PM feedback, on-device check, pgTAP, PR), ES/EN translation layer (Spanish-first), expo-system-ui install (userInterfaceStyle) (+24 more)

### Community 4 - "Android App Config"
Cohesion: 0.07
Nodes (28): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, package, permissions, predictiveBackGestureEnabled (+20 more)

### Community 5 - "Domain Rules & Tests"
Cohesion: 0.09
Nodes (25): RFC-9562, Domain rules (05:00 cutoff, Monday week, FX, Yo Invito, UUIDv7, age gate), Onboarding(), submit(), saveAlias(), saveLimit(), setAlias(), AGE_21 (+17 more)

### Community 7 - "db.ts"
Cohesion: 0.06
Nodes (68): Claimed outbox rows + dead-letter queue (undo/sync race), Review blockers fixed (parseMoneyInput, age gate, atomic migration, outbox claim + dead-letter, consent RPC), 4-second undo window (erase vs tombstone), load(), remove(), Form(), remove(), save() (+60 more)

### Community 9 - "package.json"
Cohesion: 0.06
Nodes (48): { defineConfig }, expoConfig, dependencies, expo@~58.1.2, expo-constants@~58.0.16, expo-crypto@~58.0.9, expo-haptics@~58.0.8, expo-linking@~58.0.17 (+40 more)

### Community 10 - "npm Scripts"
Cohesion: 0.12
Nodes (16): scripts, android, db:android, db:reset, db:seed, db:start, db:stop, db:test (+8 more)

### Community 14 - "Seed Squad Script"
Cohesion: 0.20
Nodes (6): businessDate, friends, lastAvailableOffset, localDateMs, localParts, today

### Community 15 - "TypeScript Config"
Cohesion: 0.29
Nodes (6): expo/tsconfig.base, compilerOptions, allowImportingTsExtensions, strict, exclude, extends

## Knowledge Gaps
- **19 isolated node(s):** `RFC-9562`, `expo/tsconfig.base`, `Friend-request accept step (add_friend is one-sided)`, `Incognito audit (private logs excluded server-side)`, `src/app Expo Router screens (onboarding, Tap, Board, You)` (+14 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 141 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `sync_push RPC (idempotent, per-row)` connect `Backend Sync & Opt-in` to `Supabase Schema & RLS`?**
  _High betweenness centrality (0.088) - this node is a cross-community bridge._
- **What connects `RFC-9562`, `expo/tsconfig.base`, `Friend-request accept step (add_friend is one-sided)` to the rest of the system?**
  _19 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `App Shell & Onboarding` be split into smaller, more focused modules?**
  _Cohesion score 0.09474206349206349 - nodes in this community are weakly interconnected._
- **Why does `friends_board RPC` connect `Backend Sync & Opt-in` to `Supabase Schema & RLS`?**
  _High betweenness centrality (0.084) - this node is a cross-community bridge._
- **Should `Supabase Schema & RLS` be split into smaller, more focused modules?**
  _Cohesion score 0.0730804810360777 - nodes in this community are weakly interconnected._
- **Should `Backend Sync & Opt-in` be split into smaller, more focused modules?**
  _Cohesion score 0.10384615384615385 - nodes in this community are weakly interconnected._
- **Should `Agent Rules & Deferred Work` be split into smaller, more focused modules?**
  _Cohesion score 0.05731707317073171 - nodes in this community are weakly interconnected._