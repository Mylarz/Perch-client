# Blossom Client — Roadmap & Root Plan

> Shared plan for every Claude instance working in this repo. Read this first, keep it current.
> Status tags: `[ ]` todo · `[~]` in progress · `[x]` done · `[?]` needs owner decision.
> Last audit: 2026-12-12 (follow-up source audit of master). See the detailed findings below.

## Owner decisions (2026-12-11)
- **Audience: public release.** Quality bar = strangers install it. Security, error messages, updater and legal basics matter.
- **Top priority: Phase 0** (fix/harden basics) before any new features.
- **MS login:** owner wants whatever is most convenient for the average user / what other clients do. Research result below; plan = own Azure app (see Auth plan).

## What this is
A Minecraft launcher (Tauri 2 + Rust backend + vanilla TypeScript/Vite frontend, Windows NSIS installer) that ships a bundled Fabric client mod (Java, Gradle, currently configured for MC 26.1.2).

## Repo map (verified)
| Path | What |
|---|---|
| `src/` | SPA: `main.ts` (routing, auth modal, events), `pages/{home,instances,mods,cosmetics,settings}.ts`, `styles/`, `utils/`, `types.ts` |
| `src-tauri/src/` | `lib.rs` (tray, window events, command registry), `auth/`, `launcher/` (single 36 KB `mod.rs`), `config/`, `java/`, `assets/`, `modrinth/`, `discord/` |
| `mod/` | Fabric mod `com.blossom.client`: modules (ComboCounter, CpsCounter, FpsTpsDisplay, FreeCamera, Fullbright, KeystrokesHud, ReachDisplay), `cosmetics/CapeManager`, `gui/`, 5 mixins. Gradle properties currently target MC 26.1.2. |
| `.github/workflows/release.yml` | On tag `v*`: Windows build, publishes installer to `Mylarz/blossom-client-releases` via `gh` |
| Related repos | `Mylarz/blossom-client-releases` (public, installers), `Mylarz/blossom-bootstrap` (Rust, only `src/` — purpose unconfirmed `[?]`) |

Build: `npm run build` (runs Gradle mod build → copies jar to `src-tauri/resources/` → `tsc` + `vite build`), `npm run tauri -- build` for the installer.

## Auth plan (public release)
What sources say (minecraft.wiki MSA page, lighty-auth docs, a prismarine issue thread — secondary sources, re-verify before relying):
- New Azure apps must be **submitted to Mojang for approval** (https://aka.ms/mce-reviewappid); until approved, `api.minecraftservices.com` returns 403. Public client, **consumers** tenant, scope `XboxLive.signin offline_access`, no client secret.
- Using the official launcher's client ID (what master does: `00000000402b5328`) is possible in some libraries but is someone else's app identity — not a sound basis for a public product `[verify]`.
- Device-code flow works with an own registered app and needs no redirect URI; the official launcher itself uses the auth-code flow.

**Plan:**
1. [ ] Owner registers an Azure app (public client, consumers) and submits it for Mojang approval — *owner action, takes time; instances can't do this*.
2. [ ] Keep **device code** as the working flow for now (already implemented, no redirect/webview complexity). Make the UX better: open `verification_uri_complete` if available, copy code to clipboard, show expiry, cancel button that actually stops polling.
3. [ ] Later, optional convenience: browser auth-code flow with loopback redirect (no code typing). Only after step 1 is approved.
4. [ ] Put client ID in one constant/config; until approval, dev builds may keep the current one, **release builds must not**.
5. [ ] Close or rebase PR #1 (it describes a WebView flow not present in master).

## Known issues found in original audit
1. **Auth is device-code on master** (`auth/mod.rs` + `main.ts`); PR #1 describes something different (see Auth plan).
2. **Plaintext tokens.** `AuthAccount` (access + refresh token) is saved through the normal config file. Move to OS credential store or encrypt.
3. **Third-party MS client ID** hardcoded (see Auth plan).
4. **No error handling on Xbox/XSTS/MC responses** — `.json()` is called straight on the response; Xbox error bodies (no Xbox profile, child account, region, no game ownership) will surface as opaque parse errors. Also no check that the account owns Minecraft.
5. **`tauri.conf.json`**: `bundle.targets` defined twice (`"all"` and `["nsis"]`; last wins); `security.csp` is `null`; version `1.0.0` while commits say "Release v1.0.1" — versions out of sync (`package.json`, `tauri.conf.json`; `Cargo.toml` was not checked in that audit).
6. **CI**: `release.yml` searches a hardcoded `C:\Users\nikla\...` path for the installer. No CI on PRs. Windows only.
7. **Committed binary**: `mod/blossom-client-mod.jar` is checked in; `mod/src-tauri/` and `mod/bin/` look stray.
8. **`discord` module** is `pub mod` but no Discord commands are in `invoke_handler` — it is used internally by the launcher.
9. `cmd_get_system_ram` only works on Windows (16 GB fallback elsewhere).
10. The original audit described the mod as MC 1.21.4 only. Current `mod/gradle.properties` instead targets **26.1.2**, while the launcher injects the bundled JAR into every Fabric instance. Compatibility must be explicitly gated.
11. No README, no tests, no contributor docs.

## Follow-up audit — 2026-12-12

Reviewed the current text source across the Rust backend, TypeScript pages, CSS, Java mod, Gradle/npm/Tauri configuration, and GitHub Actions. Generated `.class` files, JARs, icons, and dependency-lock internals were not source-audited.

### Critical — security and account protection
- [ ] **Stop exposing tokens to the frontend.** `AuthAccount` includes Microsoft/Minecraft access and refresh tokens. `cmd_get_accounts` and `cmd_get_config` serialize those structs to the WebView. Return redacted account/config DTOs and keep tokens entirely in Rust.
- [ ] **Move tokens out of plaintext config.** `keyring` is already a dependency but is not used. Store refresh tokens in the OS credential store; keep only non-secret account metadata in `config.json`.
- [ ] **Fix HTML injection surfaces.** Multiple pages build HTML with `innerHTML` and interpolate user-controlled values or remote Modrinth data (project title, description, categories, icon URL, instance names, file paths, Java paths, and error strings). Render untrusted values with `textContent`/DOM APIs and validate URL attributes. `showToast` also inserts messages through `innerHTML`.
- [ ] **Set a restrictive Tauri CSP.** `src-tauri/tauri.conf.json` currently sets `security.csp: null`. Define a policy compatible with the required assets and remote resources, then test it against every page.
- [ ] **Validate Modrinth downloads in Rust.** `cmd_download_mod_file` accepts arbitrary URL and filename values and joins the filename to the cache path. Restrict hosts to trusted Modrinth CDN domains, reject path separators/traversal and absolute paths, enforce a size limit, check HTTP status, and verify hashes before writing atomically.
- [ ] **Bound cape downloads.** `CapeManager` accepts arbitrary HTTP(S) URLs and reads the full response into memory without a timeout or size limit. Add URL/scheme validation, timeouts, response-size limits, image-dimension checks, and safe failure handling.

### Critical — build and release reliability
- [ ] **Never hide Gradle build failures.** `package.json` script `build:mod` catches Gradle errors and exits successfully. `build:ensure-jar` then creates a zero-byte placeholder, allowing a broken installer build to continue. Make the mod build fail hard and require a valid JAR before Tauri packaging.
- [ ] **Fix missing release script.** `package.json` defines `release: npm run tauri -- build && node scripts/copy-release.cjs`, but `scripts/copy-release.cjs` does not exist in the repository tree.
- [ ] **Remove machine-specific paths.** `.cargo/config.toml`, `mod/gradlew.bat`, `mod/build-direct.bat`, and `.github/workflows/release.yml` contain absolute paths tied to one Windows user/machine. Use portable Gradle wrapper configuration, workspace-relative paths, and CI artifact paths.
- [ ] **Add pull-request CI.** Current `build.yml` only runs manually. Add PR/push checks for TypeScript, Rust formatting/check/clippy, Gradle mod build, and tests.
- [ ] **Remove generated artifacts from source control.** `mod/bin/main`, `mod/bin/out`, and `mod/src-tauri/resources/blossom-client-mod.jar` are generated/stale outputs; the latter is zero bytes. Keep the canonical bundled resource only where the Tauri build expects it, and ignore build outputs.
- [ ] **Correct release workflow artifact discovery.** Stop recursively searching user profile directories. Use the known Tauri NSIS output path and fail if exactly one expected installer is not produced.

### Critical — Minecraft launch correctness
- [ ] **Implement native library extraction.** The launcher creates a natives directory and passes `-Djava.library.path`, but the code does not download/extract native classifier artifacts. Minecraft versions requiring LWJGL natives will fail to launch.
- [ ] **Implement Mojang argument rules.** `build_game_args` ignores conditional argument objects and their rules. JVM arguments also append only string entries and ignore rule-based entries. Implement OS/architecture/features rule evaluation and all supported placeholders.
- [ ] **Implement complete library rule evaluation.** `library_applies` checks only OS names and has incorrect default behavior for rule lists; it ignores architecture and feature rules. Missing required libraries are logged and skipped, so launch proceeds with a broken classpath.
- [ ] **Do not label vanilla fallback as Forge.** `resolve_version_profile` currently returns a vanilla profile for Forge instances. Either implement a real Forge installation/profile path or disable Forge selection until supported.
- [ ] **Gate the bundled mod by supported Minecraft version.** `mod/gradle.properties` targets 26.1.2, `fabric.mod.json` declares Minecraft `*`, and the launcher injects the JAR into all Fabric instances. Declare the real compatibility range and inject only on supported versions.
- [ ] **Check HTTP status and cached metadata.** Version manifests, version JSON, asset indexes, library downloads, and game JAR downloads need `error_for_status`, integrity checks where hashes are available, and atomic writes. Current cache paths trust existing version/index JSON without verifying metadata hashes.
- [ ] **Capture stderr and useful crash logs.** The game process discards stderr and only forwards stdout. Capture both streams, persist logs per instance, report exit codes, and expose crash details in the UI.
- [ ] **Do not continue with expired credentials.** If token refresh fails, launcher currently proceeds with the cached account token. Stop launch and prompt the user to sign in again when refresh fails.
- [ ] **Honor `close_launcher`.** The launch option is passed from the UI but never used by the Rust launcher. Implement the setting or remove the misleading option.

### High — authentication and configuration
- [ ] **Handle OAuth expiry and cancellation.** Device-code polling has no expiry deadline or cancellation path. Closing the modal does not stop the background task. Track the task, cancel it when requested, respect `expires_in`, and implement the required increasing interval for `slow_down`.
- [ ] **Handle HTTP/API errors explicitly.** Auth calls parse response JSON without checking status or decoding provider error bodies. Add typed handling for Microsoft, Xbox, XSTS, and Minecraft errors and show actionable user-facing messages.
- [ ] **Return only the verification URL and user code to the UI.** The frontend ignores the returned verification URL, hardcodes the device-login address, and does not display expiry/copy actions. Do not send the device_code to the WebView.
- [ ] **Keep account state consistent.** Removing the active account leaves `active_account` pointing to a deleted UUID. Select a remaining account or clear the field. Missing instance IDs in update/delete/save commands should return errors instead of success.
- [ ] **Make config writes atomic.** `save_config` writes directly to the final file. Write to a temporary file, flush, then replace the old config to avoid corruption on interruption.
- [ ] **Avoid full-config round trips from the frontend.** `cmd_save_config` accepts and rewrites the entire config object, including secrets. Add narrowly scoped commands for settings and cosmetics after separating secrets from public config.

### High — Fabric mod features
- [ ] **Finish FreeCamera rendering.** `FreeCamera` updates `cameraPos`, yaw, and pitch, but no mixin or camera hook applies that position/rotation to the rendered camera. The current implementation does not move the actual view.
- [ ] **Restore gamma after Fullbright is disabled.** `GameRendererMixin` forces gamma to 16 while enabled but never restores the user's previous gamma.
- [ ] **Make the in-game menu reachable.** `BlossomMenuScreen` exists but no key mapping or code opens it. Add a menu keybind and register it.
- [ ] **Wire configured keybinds into the mod.** Launcher keybind values are saved in Rust config, but the Java mod always registers hardcoded F5/F6/R mappings.
- [ ] **Persist and synchronize module state consistently.** The in-game menu writes a separate `blossom.json`, while launcher settings are written at launch. Define which side owns settings and sync changes without silently overwriting newer values.
- [ ] **Fix cape visibility and lifecycle.** Current mixin replaces the cape texture only for the local player, so other players do not see it. Add a deliberate sharing/backend design if multiplayer visibility is intended. Also validate/reload texture changes and release old textures.
- [ ] **Fix local cape preview.** The frontend constructs an `asset://localhost/` URL from a selected path without configuring/enabling the Tauri asset protocol. Use the supported file conversion/protocol and test spaces and Windows paths.

### Medium — UI, product behavior, and maintainability
- [ ] **Make the home version dropdown functional.** It currently changes no instance setting; clicking a version only closes the dropdown.
- [ ] **Make server/news cards honest and actionable.** Partner player counts are hardcoded, and the Blossom news card contains stale static copy. Use live verified data or label these as examples, and wire links/actions.
- [ ] **Make settings truthful.** The Auto Updates toggle is saved but no updater is implemented. Mark it unavailable/remove it until the updater exists.
- [ ] **Fix Modrinth search races.** A search started for an old query can block the new query; if the grid disappears during a request, `searchLoading` can remain stuck. Use request IDs/cancellation and always reset state.
- [ ] **Fix install-button failure states.** No-compatible-version and no-file returns leave the button disabled. Restore button state and show a clear reason on every exit path.
- [ ] **Install Modrinth dependencies.** Current install flow downloads only the selected primary file and ignores required/optional dependencies.
- [ ] **Validate local JARs and installed paths.** Check file existence, extension, size, duplicate entries, and compatibility before saving custom mods.
- [ ] **Add responsive/accessibility basics.** CSS has no responsive breakpoints; add keyboard focus-visible styles, labels/ARIA for controls, reduced-motion support, and test at the minimum window size.
- [ ] **Add automated tests.** Cover auth response parsing, config migration/storage, version rules, argument building, download validation, and frontend rendering/state. Add a smoke test for launching a minimal vanilla instance.
- [ ] **Split oversized modules.** Split `launcher/mod.rs` into version resolution, library/native handling, downloads, arguments, and process supervision. Keep commands thin and testable.

## Phases

### Phase 0 — Make it solid (CURRENT)
- [ ] Auth plan steps 2, 4, 5 (step 1 is owner's)
- [ ] Robust auth error handling (Xbox/XSTS/MC codes → friendly messages; ownership check)
- [ ] Token storage hardening and frontend token redaction
- [ ] Fix HTML injection surfaces and set a restrictive CSP
- [ ] Fix `tauri.conf.json` duplicate key; sync versions to one source
- [ ] Make mod build fail hard; remove zero-byte placeholder behavior
- [ ] Fix missing release script and machine-specific paths
- [ ] Add PR CI: `tsc`, `vite build`, `cargo check`/`clippy`, Gradle build of mod
- [ ] Remove committed generated JAR/classes and stray `mod/src-tauri/resources`, `mod/bin` after confirming no build dependency
- [ ] README + `CLAUDE.md` pointer (`CLAUDE.md` done)
- [ ] Public-release legal/branding check: Mojang/Minecraft brand & EULA usage guidelines, no "official" claims `[verify]`
- [ ] Finish critical launcher correctness issues above

### Phase 1 — Launcher core
- [ ] Split `launcher/mod.rs` into modules (versions, libraries, natives, fabric, launch args)
- [ ] Reliable downloads: resume, hash verification, parallelism, progress events
- [ ] Java: detect/download correct runtime per MC version and platform
- [ ] Instances: create/edit/delete/duplicate, per-instance RAM/JVM args
- [ ] Crash handling: capture game log, surface crash in UI

### Phase 2 — Mods & content
- [ ] Modrinth: search, install with dependencies, update check
- [ ] Per-instance mod management (enable/disable/remove)
- [ ] Blossom mod version compatibility matrix and release artifacts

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
