# Perch Client — Roadmap & Root Plan

> Shared plan for every Claude instance working in this repo. Read this first, keep it current.
> Status tags: `[ ]` todo · `[~]` done-but-unverified (not compiled/run) · `[x]` done+verified · `[?]` needs owner decision.
> The project was rebranded **Blossom → Perch** (repo `Mylarz/Perch-client`, private). Code, package names and strings still say "blossom" in many places: see *Rebrand checklist*.
> Last full audit: 2026-12-12 (read-only pass over every backend module and page; Java mod sources NOT audited).

## Owner decisions
- **Audience: public release.** Strangers install it: security, error messages, updater, legal basics matter.
- **Top priority: Phase 0** (fix/harden basics) before new features.
- **MS login:** whatever is most convenient for average users → own Azure app + device code for now (see Auth plan).
- **UI:** clean, original, frosted glass over a gradient/picture background, no sidebar, no icon clutter. Logo = `public/logo.svg` (charcoal + steel blue). Palette follows the logo. Owner will supply a background picture (`--bg-image` in `src/styles/theme.css`).
- **Keep PR #2** (device-code login fix), not the old WebView-OAuth PR #1.

## Branches (as of 2026-12-12)
- `master` — baseline + roadmap + `build.yml` (owner-added).
- `phase0-ci-auth` — PR #2: auth fixes + tauri.conf duplicate-key fix.
- `ui-glass-theme` — theme only (old Blossom pink palette).
- `preview` — **combined test branch**: PR #2 + glass theme (Perch palette, logo) + home.ts cleanup + Modrinth hardening + capabilities. Build it via Actions → "Build installer (private)" with ref `preview`. Cut clean PRs from it once verified.
- `claude/gifted-lichterman-7175d4` — not created by this instance; unreviewed.

## Tooling limits for instances
- The Claude GitHub connector **cannot write `.github/workflows/*`** (403). Owner adds/edits workflow files.
- Connector instances **cannot compile or run** anything. Mark such work `[~]` until the owner or CI confirms.
- Opening a PR through the connector shows a form the owner must submit. No branch-merge tool.

## What this is
Minecraft launcher: Tauri 2 + Rust backend + vanilla TypeScript/Vite frontend (Windows NSIS installer) bundling a Fabric client mod (Java, Gradle, MC 1.21.4 only).

## Repo map (verified)
| Path | What |
|---|---|
| `src/` | `main.ts` (routing, auth modal, event listeners), `pages/{home,instances,mods,cosmetics,settings}.ts`, `styles/index.css` (+ `theme.css` on preview), `utils/`, `types.ts` |
| `src-tauri/src/` | `lib.rs` (tray, commands), `auth/`, `launcher/mod.rs` (36 KB), `config/`, `java/`, `assets/`, `modrinth/`, `discord/` |
| `mod/` | Fabric mod `com.blossom.client`: 7 HUD/utility modules, `cosmetics/CapeManager`, `gui/`, 5 mixins |
| `.github/workflows/` | `release.yml` (tag `v*` → public release), `build.yml` (manual private installer build, input `ref`) |
| Related repos | `blossom-client-releases` (public installers; rename?), `blossom-bootstrap` (Rust, `src/` only, purpose unknown `[?]`) |

## Auth plan (public release)
Secondary sources (minecraft.wiki MSA page, lighty-auth docs) — re-verify:
- New Azure apps must be **submitted to Mojang for approval** (https://aka.ms/mce-reviewappid) or `api.minecraftservices.com` returns 403. Public client, consumers tenant, scope `XboxLive.signin offline_access`, no secret.
- Master uses the official launcher's client ID `00000000402b5328` — not a sound basis for a public product.
1. [ ] **Owner:** register Azure app and submit for Mojang approval.
2. [~] Keep device code. PR #2 fixes polling/errors. Todo: copy code to clipboard, expiry countdown, **Cancel must stop backend polling** (currently only closes the modal), show the real `verification_url` from the backend (modal hardcodes `microsoft.com/devicelogin`).
3. [ ] Later: browser auth-code flow with loopback redirect (no code typing), after approval.
4. [ ] One client-ID constant (TODO marked in `auth/mod.rs`); release builds must not ship the third-party ID.
5. [ ] Close PR #1 (superseded) — note it also contained other changes; skim before closing.

## Audit findings (2026-12-12) — verified by reading the code unless marked `[verify]`
Severity: **H**igh / **M**edium / **L**ow.

### Security
- **H** `modrinth::cmd_download_mod_file` took `url`, `filename`, `sha1` straight from the webview: path traversal (`filename` joined to cache dir), any host, and an empty `sha1` skipped verification. **Fixed on `preview` `[~]`**: host allowlist (`cdn.modrinth.com`), safe filename, required SHA-1, size cap, status check, atomic write, timeouts, validated ids in search/version calls.
- **H** `tauri.conf.json` `security.csp = null` + `withGlobalTauri: true` + lots of `innerHTML` with unescaped data (Modrinth titles/descriptions/icon URLs in `mods.ts`, instance names, usernames, cape URLs, java paths). Any XSS in the webview can call every backend command (read tokens via `cmd_get_accounts`, rewrite config via `cmd_save_config`). **Todo:** escape all interpolated values (`esc()` helper exists in `home.ts`), then set a real CSP (needs inventory of remote resources: Modrinth icons, fonts). `home.ts` is done on `preview`.
- **M** Tokens (MS refresh + Minecraft access) stored plaintext in `config.json`, and `cmd_get_accounts`/`cmd_get_config` return them to JS. Move to OS credential store; never send tokens to the webview. Needs a new crate + `Cargo.lock` → do where `cargo` runs.
- **M** `launcher/mod.rs`: `tracing::info!("Spawning JVM: {} {:?}", java_exe, cmd)` logs the full command line **including `--accessToken <token>`**. Remove/redact. (Release builds have no console, but logs/dev runs leak it.)
- **M** `cmd_save_config`, `cmd_create_instance`, `cmd_update_instance` accept arbitrary data from the webview: `instance.id` and `game_dir` become filesystem paths (traversal / arbitrary dir), `java_args` arbitrary JVM flags, `custom_mods` arbitrary files copied into `mods/`. Validate ids (uuid), constrain `game_dir`.
- **M** Java download (`java/mod.rs`): archive is **not checksum-verified** (Adoptium API provides SHA-256). Windows extraction builds a PowerShell command string with paths in single quotes → breaks (and is injectable) for usernames like `O'Brien`. Use the `zip` crate.
- **L** Library/asset/client downloads verify SHA-1 only when Mojang gives one; Fabric maven libs have no hash. Cached version JSON and asset index are never re-verified against manifest sha1.
- **L** `discord/recv_frame` allocates `vec![0; len]` from an untrusted u32 length (local DoS). Cap it.
- **L** Default Discord app id is Mojang's Minecraft app id `[verify legality/branding]`; create Perch's own.
- **L** `config::save_config` not atomic; a crash mid-write corrupts `config.json`.

### Bugs
- **H** (likely) **No `src-tauri/capabilities/`** → in Tauri 2 plugin/core commands from the webview are denied: `startDragging` (frameless window can't be dragged), dialog `open` ("Add .jar", cape upload). Added minimal `capabilities/default.json` on `preview` `[~]` — verify by running.
- **H** `auth::cmd_start_auth` falls back to `AppConfig::default()` when the config can't be read and then **saves it → wipes all accounts/instances**. Fail instead; back up a corrupt config.
- **H** `settings.ts` / `cosmetics.ts` call `cmd_save_config` with the whole `appConfig` snapshot from the webview: overwrites backend changes made since (refreshed tokens, newly added account, new instances). Add granular commands (`cmd_save_settings`, `cmd_set_cape`) and a config mutex.
- **H** Java is re-downloaded (~200 MB) **on every launch** on machines without system Java: `detect_java` never looks in the app's own `java/jdk-N` folder and the downloaded path isn't saved.
- **H** Library download errors are only logged and the launch continues → missing libs = unexplained crash. One transient network failure in assets aborts the whole launch (no retry).
- **M** `instances.ts`: version dropdown lists only the 40 newest releases; editing an instance on an older version (e.g. 1.8.9) silently switches it to the newest on save. Edit also resets `loader_version` to null.
- **M** Forge instances silently launch **vanilla** (`resolve_version_profile` falls back). Disable Forge in UI or implement.
- **M** Settings that do nothing: `close_on_launch`/"Minimize on Launch" (`LaunchOptions.close_launcher` never read), `auto_update`, `theme`.
- **M** Removing a mod from "Installed" doesn't remove its jar from the instance `mods/` folder (launch only copies). Old copies keep loading.
- **M** Launch needs the network even when everything is cached (fetches the full version manifest every launch); Fabric loader `latest` can change between launches (unpinned).
- **M** `home.ts`: hero version dropdown still does nothing (TODO left).
- **M** `build_jvm_args`: `-XX:+AlwaysPreTouch` (server flag) slows client startup and commits all RAM; no sanity range on `memory_mb`.
- **M** Game args/JVM args: conditional (rule-based) entries are skipped; library `rules` ignore `arch` (may put x86/arm64 natives jars on the classpath); some `${...}` placeholders (e.g. `${clientid}`, `${auth_xuid}`) may stay unreplaced `[verify on 1.21.4]`.
- **M** If the JVM dies immediately the UI says "Game launched" and shows no error; stderr is discarded. Write game output to a log file and surface exit code.
- **M** `launch` has no guard against starting the game twice.
- **L** Instance delete only removes the config entry (worlds stay on disk) — say so in the UI or offer to delete.
- **L** `java::detect_java` can return an entry with an empty path; `which`/`where`/`java` spawns flash console windows on Windows (no `CREATE_NO_WINDOW`); game runs via `java.exe` (console window) rather than `javaw.exe` `[verify]`.
- **L** Window close always hides to tray with no hint; no single-instance guard (two launchers race on `config.json`); `window.hide().unwrap()` can panic.
- **L** `auth_success`/`auth_error` handlers remove *any* open `.modal-overlay`.
- **L** Removing an account leaves `active_account` dangling.
- **L** Cosmetics: local cape file preview uses `asset://` (asset protocol not enabled); a local *path* is stored as the cape "URL" `[verify mod can read it]`; text claims capes are "visible to other users" — no server exists.
- **L** `cmd_get_system_ram` Windows-only; RAM input allows 100% of physical RAM.

### Tooling / repo
- **M** `tauri.conf.json`: duplicate `bundle.targets` removed in PR #2 `[~]`; version `1.0.0` vs commits saying v1.0.1 — owner decides; sync `package.json`/`tauri.conf.json`/`Cargo.toml`.
- **M** `release.yml`: hardcoded `C:\Users\nikla\...` path; publishes publicly on any `v*` tag. No PR CI (add `ci.yml`: tsc, vite build, `cargo check --locked`, mod gradle build).
- **L** Committed binary `mod/blossom-client-mod.jar`; stray `mod/src-tauri/`, `mod/bin/` (*unexamined*). No README/tests.
- **L** `lib.rs`: unused `fmt` import; `discord` module only used internally (fine).

### Not audited
All Java sources under `mod/src/` (mixins, `CapeManager` URL fetching, GUI), `utils/toast.ts`, `types.ts`, `index.css`, `blossom-bootstrap`.

## Rebrand checklist (Blossom → Perch)
- [~] UI strings + logo + favicon in `index.html` (`preview`)
- [ ] Remaining UI strings: `main.ts` header comment, `settings.ts` ("Blossom will auto-download"), `cosmetics.ts` ("Blossom users", 🌸/✿ emoji), `home.ts` ok
- [ ] `tauri.conf.json`: `productName`, window `title`, descriptions, `identifier` (`com.blossom.client` — changing it moves the app-data dir; **decide**, affects existing installs)
- [ ] Rust: crate/lib names, `User-Agent` strings (`BlossomClient/1.0`), `launcher_name`, `blossom_client=debug` log filter
- [ ] Mod: package `com.blossom.client`, mod id, `config/blossom.json`, jar `blossom-client-mod.jar` (launcher, build scripts and mod must change together)
- [ ] `release.yml` target repo `blossom-client-releases`, installer names
- [ ] Icons in `src-tauri/icons/` from the new logo

## Phases

### Phase 0 — Make it solid (CURRENT)
- [~] Auth fixes (PR #2) — verify by running
- [~] Modrinth download hardening, capabilities file (`preview`)
- [ ] Fix the **H** bugs above: config wipe in auth, stale-config overwrite (granular commands + mutex), Java re-download, library error handling + retries
- [ ] Escape all `innerHTML` interpolations, then CSP
- [ ] Redact token from JVM log line
- [ ] Token storage hardening (needs cargo)
- [ ] CI: `ci.yml` (owner adds), clean `release.yml`
- [ ] Version sync, README, legal/branding check (Mojang guidelines, own Discord app id)
- [ ] Audit the mod's Java sources

### Phase 1 — Launcher core
- [ ] Split `launcher/mod.rs`; resilient downloads (retry, resume, hash verify, progress for libs/jar)
- [ ] Offline-capable launch from cache; pinned loader version
- [ ] Java: per-version runtime management in app dir; checksum + zip crate
- [ ] Instances: full version list incl. old/snapshots, duplicate, delete-with-files option, validated ids/dirs
- [ ] Crash handling: log file, exit code, UI surfacing

### Phase 2 — Mods & content
- [ ] Modrinth install with dependencies, update checks, disable/remove (remove jar from `mods/`)
- [ ] Perch mod beyond 1.21.4 `[?]`

### Phase 3 — Perch mod features
- [ ] In-game menu + settings sync; cosmetics backend `[?]`; new modules `[?]`

### Phase 4 — Distribution
- [ ] Tauri auto-updater against the releases repo; code signing `[?]`; role of `blossom-bootstrap` `[?]`; Linux/macOS `[?]`

## Working agreement for instances
- Read this file first; update checkboxes + findings when you finish or discover something.
- One concern per commit/PR. Never commit secrets/tokens. Don't guess — say what is unaudited or unverified.
- Don't bump versions or push tags (`v*` publishes publicly) unless the owner asks.
- `[?]` items are the owner's decisions; don't resolve them silently.
