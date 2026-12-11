# Blossom Client — Roadmap & Root Plan

> Shared plan for every Claude instance working in this repo. Read this first, keep it current.
> Status tags: `[ ]` todo · `[~]` in progress · `[x]` done · `[?]` needs owner decision.
> Last audit: 2026-12-11 (read-only pass over master @ fc55be5). Anything marked *unaudited* has NOT been read yet.

## What this is
A Minecraft launcher (Tauri 2 + Rust backend + vanilla TypeScript/Vite frontend, Windows NSIS installer) that ships a bundled Fabric client mod (Java, Gradle, MC 1.21.4 only).

## Repo map (verified)
| Path | What |
|---|---|
| `src/` | SPA: `main.ts` (routing, auth modal, events), `pages/{home,instances,mods,cosmetics,settings}.ts`, `styles/`, `utils/`, `types.ts` |
| `src-tauri/src/` | `lib.rs` (tray, window events, command registry), `auth/`, `launcher/` (single 36 KB `mod.rs`), `config/`, `java/`, `assets/`, `modrinth/`, `discord/` |
| `mod/` | Fabric mod `com.blossom.client`: modules (ComboCounter, CpsCounter, FpsTpsDisplay, FreeCamera, Fullbright, KeystrokesHud, ReachDisplay), `cosmetics/CapeManager`, `gui/`, 5 mixins |
| `.github/workflows/release.yml` | On tag `v*`: Windows build, publishes installer to `Mylarz/blossom-client-releases` via `gh` |
| Related repos | `Mylarz/blossom-client-releases` (public, installers), `Mylarz/blossom-bootstrap` (Rust, only `src/` — purpose unconfirmed `[?]`) |

Build: `npm run build` (builds mod with Gradle → copies jar to `src-tauri/resources/`, then `tsc` + `vite build`), `npm run tauri -- build` for the installer.

## Known issues found in audit (verified by reading files)
1. **Auth is device-code on master.** `auth/mod.rs` + `main.ts` use the device-code flow. Open PR #1 describes a WebView OAuth rewrite that is **not** what master contains (master later got "Combine all changes"). Decide the intended flow, then close or rebase PR #1.
2. **Plaintext tokens.** `AuthAccount` (access + refresh token) is saved through the normal config file. Move to OS credential store or at least encrypt.
3. **Third-party MS client ID** hardcoded (`MS_CLIENT_ID` in `auth/mod.rs`). Whether it is acceptable/working for this launcher is unverified — likely needs an own Azure app registration `[?]`.
4. **No error handling on Xbox/XSTS/MC responses** — `.json()` is called straight on the response; Xbox error bodies (e.g. no Xbox profile, child account, region) will surface as opaque parse errors.
5. **`tauri.conf.json`**: `bundle.targets` is defined twice (`"all"` and `["nsis"]`; duplicate key, last one wins); `security.csp` is `null`; version `1.0.0` while commits say "Release v1.0.1" — versions are out of sync across `package.json` / `tauri.conf.json` / `Cargo.toml` (Cargo not checked).
6. **CI**: `release.yml` searches a hardcoded `C:\Users\nikla\...` path for the installer (leftover from debugging). No CI on PRs (no build/lint/test). Release only builds Windows.
7. **Committed binary**: `mod/blossom-client-mod.jar` is checked in; `mod/src-tauri/` and `mod/bin/` exist and look stray (*unexamined*).
8. **`discord` module** is `pub mod` but no Discord commands are in `invoke_handler` — check whether the launcher calls it internally or it is dead code.
9. `cmd_get_system_ram` only really works on Windows (16 GB fallback elsewhere).
10. Mod is injected **only for MC 1.21.4**; other versions get the stale jar removed.
11. No README, no tests, no docs for contributors.

*Unaudited:* `launcher/mod.rs`, `java/`, `assets/`, `modrinth/`, `config/`, `discord/`, all `src/pages/*`, all mod Java sources, `blossom-bootstrap`.

## Phases

### Phase 0 — Make it solid (do first)
- [ ] Resolve auth flow decision `[?]`, then fix/close PR #1
- [ ] Robust auth error handling (Xbox/XSTS/MC error codes → friendly messages)
- [ ] Token storage hardening
- [ ] Fix `tauri.conf.json` duplicate key; sync versions; define a single version source
- [ ] Clean `release.yml` (remove hardcoded path, locate installer from build output)
- [ ] Add PR CI: `tsc`, `vite build`, `cargo check`/`clippy`, gradle build of mod
- [ ] Remove/relocate committed jar and stray `mod/src-tauri`, `mod/bin` after confirming they're unused
- [ ] Add README + this roadmap link; add `CLAUDE.md` pointer
- [ ] Audit unaudited areas above and append findings here

### Phase 1 — Launcher core
- [ ] Split `launcher/mod.rs` (36 KB) into modules (versions, libraries, natives, fabric, launch args)
- [ ] Reliable download layer: resume, hash verification, parallelism, progress events
- [ ] Java: detect/download correct runtime per MC version
- [ ] Instances: create/edit/delete/duplicate, per-instance RAM/JVM args
- [ ] Crash handling: capture game log, surface crash in UI

### Phase 2 — Mods & content
- [ ] Modrinth: search, install with dependencies, update check
- [ ] Per-instance mod management (enable/disable/remove)
- [ ] Blossom mod: version-matrix beyond 1.21.4 `[?]`

### Phase 3 — Blossom mod features
- [ ] In-game menu + module settings persistence (sync with launcher `cmd_get/save_mod_config`)
- [ ] Cosmetics (capes via `CapeManager`) — backend/source of cosmetics `[?]`
- [ ] New modules `[?]` (owner to prioritize)

### Phase 4 — Distribution
- [ ] Auto-updater (tauri updater against `blossom-client-releases`)
- [ ] Installer polish, code signing `[?]`
- [ ] Role of `blossom-bootstrap` `[?]`
- [ ] Other platforms (Linux/macOS) `[?]`

## Working agreement for instances
- Read this file before starting; update checkboxes + "Known issues" when you finish or discover something.
- One concern per commit/PR; do not mix phases.
- Never commit secrets or tokens. Don't guess — if something wasn't read, say it's unaudited.
- Don't bump versions or push tags (`v*` triggers a public release) unless the owner asks.
- Open questions for the owner live in the `[?]` items above; don't resolve them silently.
