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

Build: `npm run build` runs `build:mod` → `build:ensure-jar` → TypeScript/Vite. Important: `build:mod` currently swallows Gradle failures, so a green frontend/installer build does not prove the Fabric mod was rebuilt. The latest CI run confirmed this failure mode.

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
- [ ] **Harden the existing release copy script.** `scripts/copy-release.cjs` exists, but hardcodes `target/release/bundle/nsis`; verify the path for target-triple builds and derive the bundle directory from Tauri output/config rather than assuming one layout.
- [ ] **Remove machine-specific paths.** `.cargo/config.toml`, `mod/gradlew.bat`, `mod/build-direct.bat`, and `.github/workflows/release.yml` contain absolute paths tied to one Windows user/machine. Use portable Gradle wrapper configuration, workspace-relative paths, and CI artifact paths.
- [ ] **Add pull-request CI.** Current `.github/workflows/build.yml` is `workflow_dispatch` only. Add PR/push checks for TypeScript, Rust formatting/check/clippy, Gradle mod build, and tests.
- [ ] **Remove generated artifacts from source control.** `mod/bin/main`, `mod/bin/out`, and `mod/src-tauri/resources/blossom-client-mod.jar` are generated/stale outputs; the nested JAR is zero bytes. The actual Tauri resource `src-tauri/resources/blossom-client-mod.jar` and `mod/blossom-client-mod.jar` are tracked 28,495-byte files with the same blob hash. Keep one deliberate canonical artifact strategy and ignore generated class outputs.
- [ ] **Correct release workflow artifact discovery.** Stop recursively searching user profile directories. Use the known Tauri NSIS output path and fail if exactly one expected installer is not produced.

### Critical — Minecraft launch correctness
- [ ] **Implement native library extraction.** The launcher creates a natives directory and passes `-Djava.library.path`, but `LibraryDownloads` only models `artifact`, not `classifiers.natives`; no native classifier download/extraction occurs. Minecraft versions requiring LWJGL natives will fail to launch.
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
- [ ] **Add responsive/accessibility basics.** CSS currently has zero `@media`, `:focus-visible`, or `prefers-reduced-motion` rules, and the HTML/TS source has no ARIA attributes. Add responsive breakpoints, keyboard focus states, semantic labels/ARIA, reduced-motion support, and test at the minimum window size.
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
- [ ] Harden the existing release copy script and remove machine-specific paths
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


## Full verification pass — 2026-12-12

### Verification scope and limits
- [x] Enumerated the complete master Git tree: 156 tracked files, tree not truncated.
- [x] Read tracked text source for the Rust backend, TypeScript frontend/pages, Java Fabric mod, build scripts, Gradle/npm/Tauri configuration, and GitHub Actions workflows.
- [x] Checked current workflow history, job steps, and the full log for the latest successful Windows installer job.
- [ ] Binary artifacts (.jar, .class, icons), generated Tauri schemas, and dependency-lock internals were not reviewed line-by-line. The launcher was not run interactively and no in-game smoke test was performed.
- [ ] Full dependency advisory triage is still required. CI npm ci reported 6 vulnerabilities: 2 moderate and 4 high. The log excerpt did not include package/advisory detail.

### Actual CI result — important
Latest manual Windows installer run: https://github.com/Mylarz/Perch-client/actions/runs/48958219210, commit 740bb00.
- [x] npm ci completed, but reported 6 vulnerabilities (2 moderate, 4 high).
- [x] npx tsc --noEmit passed.
- [x] Vite production build passed.
- [x] Tauri produced a Windows NSIS installer.
- [ ] Fabric mod compilation FAILED. CI installed Java 21, but Minecraft 26.1.2 requires Java 25. Gradle failed during project configuration with: "Minecraft 26.1.2 requires Java 25 but Gradle is using 21".
- [ ] The npm build:mod script caught that failure and returned success. The build then continued. The checkout already contained the tracked 28,495-byte JAR, so build:ensure-jar did not create a placeholder in this run; the installer therefore packaged the previously committed JAR, not a freshly compiled mod. The green installer job is not proof the current Java mod source compiles.
- [ ] The workflow did not run Rust fmt, clippy, Rust tests, Java unit tests, or an in-game launch test. Tauri packaging did compile the Rust application for Windows.
- [ ] Gradle's post-action emitted Windows file-lock/cache warnings after the job; the job still completed successfully.

Immediate fix order:
1. [ ] Change Java setup in both .github/workflows/build.yml and .github/workflows/release.yml to Java 25 for Minecraft 26.1.2.
2. [ ] Change the Java source/target release in mod/build.gradle to the required toolchain level if Loom/Minecraft requires it.
3. [ ] Make build:mod propagate a non-zero Gradle exit code. Remove the catch-and-continue behavior.
4. [ ] Make build:ensure-jar fail if the expected JAR is missing or invalid. Never package a stale JAR silently.
5. [ ] Rebuild and verify the produced JAR timestamp/hash against the expected Gradle output before Tauri packaging.


### Open pull requests reviewed
- [ ] PR #2 (phase0-ci-auth) is open and changes auth polling/error handling plus removes one duplicate Tauri bundle key. It is not part of master and must not be treated as shipped. The PR's auth changes still do not implement cancellation, do not move tokens into the OS credential store, and still need compile/runtime verification. Review it separately before merging.
- [ ] PR #1 is also open and contains a separate, large alternative implementation under a different mod directory plus auth/launcher/UI changes. It is not part of master. Avoid merging it wholesale without a file-by-file conflict and compatibility review against the current mod tree.
- [ ] The current master audit applies to master only. Review and test each PR head independently before deciding whether to merge, close, or cherry-pick selected fixes.

### Additional source findings

#### Authentication, account state, and config
- [ ] Device code is sent to the WebView. DeviceCodeInfo serializes device_code to the frontend even though the UI only needs user_code and the verification URL. Remove the secret device code from the frontend response.
- [ ] Auth modal can be duplicated. openAuthModal has no guard against opening multiple overlays, and event handlers query global IDs rather than elements scoped to the new overlay.
- [ ] Account removal does not repair active account state. cmd_remove_account removes the account but leaves active_account unchanged when the removed account was active.
- [ ] Instance/config mutations silently succeed for missing IDs. cmd_update_instance, cmd_delete_instance, and cmd_save_mod_config should return a not-found error when no target exists. cmd_create_instance should reject duplicate IDs.
- [ ] Concurrent config updates can overwrite one another. Commands load and rewrite the entire config without a shared lock or transactional update. Serialize mutations and update only targeted fields.
- [ ] Config path fallback is unsafe. config_path falls back to the current working directory if Tauri cannot resolve the app config directory. Return an error instead of silently writing to an unexpected location.
- [ ] Config writes are non-atomic. A process interruption during tokio::fs::write can leave a truncated config. Write a temporary file, flush, and atomically replace.
- [ ] The keyring dependency is already present. keyring = "2" is in Cargo.toml, but token storage still uses plaintext config. Verify platform credential-store behavior and use the existing dependency before adding another one.

#### Launcher, Java runtime, and downloads
- [ ] Java selection accepts an invalid configured runtime. resolve_java returns the configured path if it exists without checking its version. Run java -version and enforce the version required by the selected Minecraft profile.
- [ ] Java download is Windows-only despite platform branching. Non-Windows paths still search for java.exe, and archive extraction only runs through PowerShell. Either implement platform-specific extraction and executable names or explicitly restrict support to Windows.
- [ ] Java download integrity is not checked. Adoptium package size is parsed but unused; the archive response status, size, and checksum are not verified before extraction.
- [ ] HTTP clients lack explicit timeouts. Several API/download clients use default timeout behavior. Add connect and total timeouts, status checks, and bounded response sizes.
- [ ] Asset download can panic on malformed hashes. download_assets slices hash[..2] without validating length/hex first. Validate metadata before spawning tasks.
- [ ] Asset object size is ignored. Compare downloaded byte length with the manifest size and enforce a reasonable upper bound.
- [ ] Asset and library writes are not atomic. Download to a temporary file, verify hash/size, then rename. Avoid leaving partial cache files.
- [ ] Library download errors are swallowed. download_libraries logs failed downloads and still returns a classpath containing those missing files. Required library failures must abort launch with a clear error.
- [ ] Maven library path parsing is incomplete. maven_path assumes a simple three-part coordinate and does not handle classifier/extension suffixes. Use Mojang's declared artifact path when present and parse coordinates safely otherwise.
- [ ] Configured Java path and custom JVM arguments need validation. Check the Java executable and parse extra JVM args with a quoting-aware parser rather than split_whitespace, which breaks paths/values containing spaces.
- [ ] The process monitor can miss diagnostics. Stderr is discarded, exit status is only logged, and stdout read errors are ignored. Capture stdout/stderr concurrently to files, preserve exit status, and surface crash logs.
- [ ] close_launcher is never read after being passed to Rust. Implement the option or remove it from the UI/type contract.
- [ ] Version cache validity is weak. Cached version JSON and asset-index JSON are trusted if the file exists. Verify manifest SHA-1 metadata and parse/validate before reusing.
- [ ] Version/profile requests do not consistently call error_for_status. HTTP error pages can become JSON parse errors. Check status and return endpoint-specific diagnostics.
- [ ] Custom mod copy can overwrite files with the same basename. Two different source paths with the same filename collide in the instance mods folder. Detect duplicates and report conflicts rather than silently replacing.
- [ ] Memory settings are not clamped in Rust. UI bounds are not a security/consistency boundary. Validate minimum/maximum RAM and avoid overflow/zero values at the command layer.

#### Frontend behavior and injection
- [ ] Several dynamic HTML templates interpolate untrusted strings. In addition to Modrinth cards, instance names, IDs, file paths, cape URLs, Java paths, and error strings are inserted into innerHTML or inline handlers. Escape text and avoid inline event handlers; use DOM APIs and textContent.
- [ ] The toast helper inserts arbitrary messages as HTML. Change the message node to textContent.
- [ ] Java detection results build inline onclick code from a filesystem path. Bind click handlers directly and put the path in a closure, not executable HTML.
- [ ] Cape preview uses a URL directly in an HTML string. Validate scheme and use an image element with a safe src; do not interpolate arbitrary input into markup.
- [ ] Home account selection is only a launch-time selection. It does not update active_account; decide whether that is intended and persist selection if the UI implies it is the active account.
- [ ] Home version dropdown is decorative. Selecting an item only closes the dropdown and does not update the instance version.
- [ ] Home cards contain stale/static content. Server player counts are hardcoded, Mineplex's status/address should be rechecked before display, and the April 2025 news card is stale. Use verified live data or remove the claims.
- [ ] Search state can get stuck. doSearch sets searchLoading = true before checking whether the grid exists; the early return bypasses finally. Concurrent searches also block newer queries. Use request IDs/AbortController and reset loading in every path.
- [ ] Mod install failure can leave controls disabled. The no-compatible-version and no-file early returns do not restore the button state.
- [ ] Modrinth results are not fully validated. Validate project IDs, filenames, URLs, file sizes, hashes, and compatibility on the Rust side before download/install.
- [ ] Keybind capture is incomplete. The editor does not support Escape to cancel, duplicate-binding warnings, mouse bindings, or robust key-code mapping; it can remain listening if the component rerenders before the key event.
- [ ] Page routing has no explicit unknown-page guard. navigateTo updates active classes before checking whether a renderer exists. Validate page names against PAGES first and handle render failures.
- [ ] Async page renders can race. Navigating away while an async page render is pending can write stale content into a page. Add lifecycle/request cancellation.
- [ ] Accessibility is missing across the interface. Add accessible names for icon-only buttons, dialog roles/labels/focus management, keyboard navigation, and visible focus indicators.

#### Fabric mod and Discord
- [ ] FreeCamera has no camera transform hook. Movement and look values update, but the actual Minecraft camera position/rotation is never overridden.
- [ ] Fullbright leaves gamma changed after disable. Capture the user's original gamma and restore it when disabled or when the mod shuts down.
- [ ] Combo counter counts attack calls, not confirmed hits. MultiPlayerGameMode.attack fires on an attack attempt; track actual hit confirmation or label it accurately.
- [ ] Mod config persistence hides errors. BlossomConfig.save catches all exceptions and ignores them. Log failures and surface a recoverable error.
- [ ] Cape reload has race/resource risks. A second reload can overlap the first asynchronous download, and replaced DynamicTextures are not explicitly released. Cancel/sequence loads and close old textures.
- [ ] Cape download response is unbounded. Validate URL scheme, enforce timeout and maximum byte size, check HTTP status, and validate image dimensions before decoding.
- [ ] Discord IPC frame length is unbounded. recv_frame allocates directly from the peer-provided length. Set a strict maximum frame size and handle malformed JSON explicitly.
- [ ] Discord PING/PONG handling is incomplete. The keep-alive loop reads and discards pending IPC bytes rather than parsing frames and responding to PING. Implement protocol frame handling and reconnect behavior.
- [ ] Mod compatibility metadata is too broad. fabric.mod.json declares Minecraft *, while source targets 26.1.2. Declare the actual supported version range and ensure the launcher only injects on compatible Fabric instances.

#### Build, release, and repository hygiene
- [ ] Gradle wrapper is not a standard checked-in wrapper. The tree has no gradle/wrapper/gradle-wrapper.jar or wrapper properties, while npm invokes the global gradle command. Add a real Gradle wrapper or document/pin the required global Gradle version.
- [ ] Release copy script path needs target-triple awareness. scripts/copy-release.cjs exists but assumes target/release/bundle/nsis; CI target-triple builds place output under a target-specific directory.
- [ ] Tauri bundle config has duplicate targets keys. Remove the duplicate and keep one explicit target list.
- [ ] Tauri CSP is disabled. security.csp is null; design and test a restrictive policy after enumerating required network/image/font origins.
- [ ] CSS has no responsive or reduced-motion rules. Current stylesheet has no @media, :focus-visible, or prefers-reduced-motion selectors.
- [ ] No automated test files were found in the repository tree. Add Rust unit/integration tests, frontend tests, and a mod compile/smoke-test job.
- [ ] npm dependency audit needs triage. CI reported 6 vulnerabilities (2 moderate, 4 high). Record exact package names, patched versions, and whether fixes are direct/transitive before updating dependencies.


## Follow-up audit: dependency and packaged-JAR checks (2026-12-12)

#### Packaged Fabric JAR inspection
- [ ] The tracked JAR at `src-tauri/resources/blossom-client-mod.jar` is 28,495 bytes and contains 30 ZIP entries, including the Fabric metadata, mixin config, client entrypoint, and compiled classes for the current module set. This confirms it is a non-empty JAR with the expected broad structure, not that it was built from the current source.
- [ ] `mod/blossom-client-mod.jar` is also 28,495 bytes and has the same Git blob SHA as the packaged resource. The two tracked copies are duplicates.
- [ ] `mod/src-tauri/resources/blossom-client-mod.jar` is zero bytes and is not a valid JAR. Remove this stale nested artifact.
- [ ] The latest Windows CI log proves the Gradle build failed before the Tauri packaging step, so the existing tracked JAR was used. Treat it as stale until a successful Java 25 build replaces it.
- [ ] This inspection enumerated ZIP entries only. It did not decompile classes, verify bytecode against current source, or run the mod in Minecraft.

#### Dependency lockfile review
- [ ] The npm lockfile resolves 83 packages. Direct versions include Vite 5.4.21, Terser 5.46.1, TypeScript 5.9.3, Tauri CLI 2.10.1, Tauri API 2.10.1, and dialog plugin 2.7.0.
- [ ] Public advisory databases list multiple advisories affecting Vite 5.4.21, including high-severity issues. The project uses Vite in its build toolchain. Upgrade to a maintained patched Vite release after checking compatibility with the current Tauri/Vite setup. References: https://npmscan.io/package/npm/vite%405.4 and https://security.snyk.io/package/npm/vite/5.4.21
- [ ] The lockfile resolves esbuild 0.21.5. Public advisory data lists GHSA-67mh-4wv8-2f99 as affecting versions below 0.25.0. Confirm whether the exact advisory is included in the CI's six npm findings, then update the dependency tree. Reference: https://npmscan.io/package/npm/esbuild%400.21
- [ ] The CI log reports 6 npm vulnerabilities (2 moderate, 4 high), but the retained log does not include the full `npm audit --json` report. The exact six package paths and patched versions therefore remain unverified. Run `npm audit --json` in CI and retain the report as an artifact before selecting upgrades.
- [ ] The Rust lockfile resolves 644 packages. It includes `h2 0.4.13`, pulled through Hyper/Reqwest. This version is affected by RUSTSEC-2026-0258, a low-severity denial-of-service issue fixed in h2 0.4.16. Update the transitive dependency and add `cargo audit` to CI. References: https://rustsec.org/advisories/RUSTSEC-2026-0258 and https://osv.dev/vulnerability/RUSTSEC-2026-0258
- [x] The Rust lockfile resolves `time 0.3.47`, which is at the patched version for RUSTSEC-2026-0009. No change is required for that advisory. Reference: https://rustsec.org/advisories/RUSTSEC-2026-0009

#### Remaining verification limits
- [ ] No interactive Windows installation or Minecraft launch was performed in this audit. Those require a real Windows test environment with the correct Java runtime, Minecraft version, Fabric Loader, and a clean user profile.
- [ ] No complete bytecode/source equivalence check was performed for the tracked JAR.
- [ ] No full `npm audit --json` or `cargo audit` command was executed against the repository. Advisory findings above are lockfile-to-public-database matches, not a complete automated audit report.


## Working agreement for instances
- Read this file before starting; update checkboxes + "Known issues" when you finish or discover something.
- One concern per commit/PR; do not mix phases.
- Never commit secrets or tokens. Don't guess — if something wasn't read, say it's unaudited.
- Don't bump versions or push tags (`v*` triggers a public release) unless the owner asks.
- Open questions for the owner are the `[?]` items; don't resolve them silently.
