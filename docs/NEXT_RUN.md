# Next run plan

> Start here. Read `docs/STATUS.md` for context. Work top to bottom; tick boxes as you go
> and move finished items into STATUS.md. Don't redo anything STATUS.md lists as done.

## 0. Session start (5 min)
- [ ] `git status`: confirm `feat/panama-hardening` still holds the uncommitted work.
- [ ] `npx tsc --noEmit && npx expo lint && npm test`: all green before you change anything.
- [ ] Query `graphify-out/` for architecture questions before reading files (`graphify query "..."`); after code changes run `/graphify . --update`.

## 1. Close out the current branch
- [ ] Send `dist/TapScore-1.0.0-offline-2026-12-13.apk` to the product manager (if not sent yet) and get feedback (flash gone? Night Mode? Panama presets?).
- [ ] On-device check (Pixel 6a emulator): tap ×5 quickly, with no flash and the toast staying
      up; Undo within 4 s; Night Mode switch on, then reboot the emulator, and the notification comes back.
- [x] `npm run db:start && npm run db:reset && npm run db:test`: pgTAP passes (needs Docker). Includes the 3 new `sync_push_test.sql` checks for the anti-cheat fix (queued_at clamp, 7-day offline window, surface allowlist) (passing as of 2026-12-13).
- [ ] Known limit: a modified client can still backdate logs inside the 7-day offline window, and one `notification` log counts a night. Decide whether that is acceptable for a friends-only board.
- [ ] `npm run db:seed && npm run start:backend`: the board shows the seeded squad by nights.
- [x] Lint warning fixed (2026-12-14).
- [x] Committed as `64a59d0` (2026-12-13).
- [x] Merged `feat/panama-hardening` into `master` locally (fast-forward, 2026-12-14). No git remote is configured yet; add one and push when ready.

## 2. Needed before a wider beta
- [ ] **Hosted backend for testers**: a Supabase cloud project, the migrations pushed, and anonymous
      sign-ins on. A tester build then uses `EXPO_PUBLIC_BACKEND=on` plus the hosted URL and anon key.
      Decide: one shared staging project, or one per tester group?
- [ ] **Release signing**: a real upload keystore (or EAS credentials). `bunx eas-cli login`
      / `npx eas-cli@latest login` is needed for EAS builds and OTA updates.
- [ ] Add an `eas.json` with `preview` (APK, internal) and `production` (AAB) profiles, and
      set `EXPO_PUBLIC_BACKEND` per profile.
- [x] `npx expo install expo-system-ui` (prebuild warns that `userInterfaceStyle` needs it).

## 3. Deferred from the hardening plan (user decided to defer)
- [ ] ES/EN translation layer (Panama is Spanish-first).
- [ ] Full accessibility pass (contrast was done; screen reader, font scaling and focus order remain).
- [ ] Re-render split of `AppProvider` (settings / totals / sync contexts).
- [ ] Secure token storage (`expo-secure-store` for `sb_session`).
- [ ] Account linking (anonymous to email/Apple/Google) so data survives a reinstall.
- [ ] Friend-request accept step (today `add_friend` is one-sided by invite code).

## 4. Open product questions
- [ ] Home-screen widget (+1 from the home screen): evaluated in an earlier session, no build yet.
      Android only at first (it pairs with Night Mode); needs a config plugin and a dev build.
- [ ] Night Mode on iOS? (Live Activity), or keep it Android-only.

## Tooling
- Codex can't run on this ChatGPT account (every model rejected). Fix
  `~/.codex/config.toml` or use API-key auth before delegating to `codex:rescue`.
- Expo SDK 58: read `https://docs.expo.dev/versions/v58.0.0/` before touching Expo APIs (AGENTS.md).
