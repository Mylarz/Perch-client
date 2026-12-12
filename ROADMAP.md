# Blossom Client — Roadmap & Root Plan

> Shared plan for every Claude instance working in this repo. Read this first, keep it current.
> Status tags: `[ ]` todo · `[~]` in progress / done-but-unverified · `[x]` done+verified · `[?]` needs owner decision.
> Last audit: 2026-12-11 (read-only pass over master @ fc55be5). Anything marked *unaudited* has NOT been read yet.

## Owner decisions (2026-12-11)
- **Audience: public release.** Quality bar = strangers install it. Security, error messages, updater and legal basics matter.
- **Top priority: Phase 0** (fix/harden basics) before any new features.
- **MS login:** owner wants whatever is most convenient for the average user / what other clients do. Research result below; plan = own Azure app (see Auth plan).

## Tooling limits for instances (learned 2026-12-12)
- The Claude GitHub connector **cannot write `.github/workflows/*`** (403 "Resource not accessible by integration"). Owner must add workflow files or grant the app the Workflows permission. A ready CI file is described under Phase 0.
- Instances via the connector **cannot compile or run** anything. Mark such work `[~]` (unverified) until the owner or CI confirms.
- Opening a PR through the connector shows a form the owner must submit.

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

## Auth plan (public release)
What sources say (minecraft.wiki MSA page, lighty-auth docs, a prismarine issue thread — secondary sources, re-verify before relying):
- New Azure apps must be **submitted to Mojang for approval** (https://aka.ms/mce-reviewappid); until approved, `api.minecraftservices.com` returns 403. Public client, **consumers** tenant, scope `XboxLive.signin offline_access`, no client secret.
- Using the official launcher's client ID (what master does: `00000000402b5328`) is possible in some libraries but is someone else's app identity — not a sound basis for a public product `[verify]`.
- Device-code flow works with an own registered app and needs no redirect URI; the official launcher itself uses the auth-code flow.

**Plan:**
1. [ ] Owner registers an Azure app (public client, consumers) and submits it for Mojang approval — *owner action, takes time; instances can't do this*.
2. [~] Keep **device code** as the working flow. PR #2 fixes polling + errors + opens `verification_uri_complete`. Still todo: copy code to clipboard, show expiry countdown, cancel button that really stops polling.
3. [ ] Later, optional convenience: browser auth-code flow with loopback redirect (no code typing). Only after step 1 is approved.
4. [ ] Put client ID in one constant/config (a TODO marks it in `auth/mod.rs`); until approval, dev builds may keep the current one, **release builds must not**.
5. [ ] Close or rebase PR #1 (WebView auth-code flow with a different third-party client ID `000000004C12AE6F`; conflicts in intent with PR #2) — owner decides which flow wins.

## Known issues found in audit (verified by reading files)
1. **Auth device-code polling was likely broken**: token struct required `access_token`, but Microsoft's "pending" reply has only `error`. Fixed in PR #2 `[~]` (not compiled/run).
2. **Plaintext tokens.** `AuthAccount` (access + refresh token) is saved through the normal config file. Needs OS credential store or encryption; requires a new dependency + `Cargo.lock` update, so do it where `cargo` can run.
3. **Third-party MS client ID** hardcoded (see Auth plan).
4. **Xbox/XSTS/MC error handling**: added in PR #2 `[~]`. Account-ownership check is only via profile 404; an entitlements check was not added.
5. **`tauri.conf.json`**: duplicate `bundle.targets` key removed in PR #2 `[~]` (effective value unchanged: nsis). `security.csp` is still `null` — needs an inventory of remote resources (Modrinth icons, skin renders, etc.) before a CSP can be set without breaking the UI. Version is `1.0.0` while commits say "Release v1.0.1" — owner to decide the real version; sync `package.json` / `tauri.conf.json` / `Cargo.toml` (not checked).
6. **CI**: `release.yml` searches a hardcoded `C:\Users\nikla\...` path for the installer. No CI on PRs. Windows only. (Instances can't edit workflows, see Tooling limits.)
7. **Committed binary**: `mod/blossom-client-mod.jar` is checked in; `mod/src-tauri/` and `mod/bin/` look stray (*unexamined*).
8. **`discord` module** is `pub mod` but no Discord commands are in `invoke_handler` — check whether the launcher uses it internally or it is dead code.
9. `cmd_get_system_ram` only works on Windows (16 GB fallback elsewhere).
10. Mod is injected **only for MC 1.21.4**; other versions get the stale jar removed.
11. No README, no tests, no contributor docs.

*Unaudited:* `launcher/mod.rs`, `java/`, `assets/`, `modrinth/`, `config/`, `discord/`, all `src/pages/*`, all mod Java sources, `blossom-bootstrap`.

## Phases

### Phase 0 — Make it solid (CURRENT)
- [~] Auth plan steps 2, 4, 5 (step 1 is owner's) — see above
- [~] Robust auth error handling (PR #2)
- [ ] Token storage hardening (needs cargo)
- [~] `tauri.conf.json` duplicate key (PR #2); [ ] CSP; [ ] version sync
- [ ] **Owner/cargo-capable task:** add `.github/workflows/ci.yml` on `windows-latest`: checkout, setup-node 20 (npm cache), rust stable + rust-cache (`src-tauri`), `npm ci`, `npx tsc --noEmit`, `npx vite build`, `npm run build:ensure-jar`, `cargo check --locked` in `src-tauri`
- [ ] Clean `release.yml` (remove hardcoded path, take installer from build output) — workflow file, owner/permission needed
- [ ] Remove committed jar / stray `mod/src-tauri`, `mod/bin` after confirming unused
- [ ] README (CLAUDE.md pointer done)
- [ ] Public-release legal/branding check: Mojang/Minecraft brand & EULA usage guidelines, no "official" claims `[verify]`
- [ ] Audit unaudited areas above and append findings here (next logical step for a read-only instance)

### Phase 1 — Launcher core
- [ ] Split `launcher/mod.rs` into modules (versions, libraries, natives, fabric, launch args)
- [ ] Reliable downloads: resume, hash verification, parallelism, progress events
- [ ] Java: detect/download correct runtime per MC version
- [ ] Instances: create/edit/delete/duplicate, per-instance RAM/JVM args
- [ ] Crash handling: capture game log, surface crash in UI

### Phase 2 — Mods & content
- [ ] Modrinth: search, install with dependencies, update check
- [ ] Per-instance mod management (enable/disable/remove)
- [ ] Blossom mod beyond 1.21.4 `[?]`

### Phase 3 — Blossom mod features
- [ ] In-game menu + settings persistence (sync with `cmd_get/save_mod_config`)
- [ ] Cosmetics (capes via `CapeManager`) — backend/source `[?]`
- [ ] New modules `[?]` (owner to prioritize)

### Phase 4 — Distribution
- [ ] Auto-updater (Tauri updater against `blossom-client-releases`) — important for public release
- [ ] Code signing (SmartScreen) `[?]`
- [ ] Role of `blossom-bootstrap` `[?]`
- [ ] Linux/macOS `[?]`

## Working agreement for instances
- Read this file before starting; update checkboxes + "Known issues" when you finish or discover something.
- One concern per commit/PR; do not mix phases.
- Never commit secrets or tokens. Don't guess — if something wasn't read, say it's unaudited.
- Don't bump versions or push tags (`v*` triggers a public release) unless the owner asks.
- Open questions for the owner are the `[?]` items; don't resolve them silently.
