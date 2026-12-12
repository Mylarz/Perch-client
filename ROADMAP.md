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
- [x] **Stop exposing tokens to the frontend.** Implemented on `security/auth-secrets-webview`: account/config commands now return redacted DTOs, refresh results are redacted, and frontend config updates cannot submit account records.
- [~] **Move tokens out of plaintext config.** Access and refresh tokens now use the OS credential store, legacy plaintext entries migrate on load, and JSON serialization omits token fields. Windows credential-store and migration tests remain outstanding.
- [~] **Fix HTML injection surfaces.** Modrinth cards, installed mod paths, instance cards/modals, cape previews, settings, and home page dynamic values have been moved to DOM APIs and `textContent` on the open security branches. Toast rendering is fixed separately on PR #4. Remaining work is a final source scan and payload tests before marking this complete.
- [~] **Set a restrictive Tauri CSP.** A policy is now configured on `security/instances-cosmetics-dom`: scripts are self-only, inline styles remain allowed for existing style attributes, fonts are restricted to Google Fonts, images allow app assets and HTTPS cape/icon sources, and Tauri IPC is explicitly allowed. Dev and production WebView verification remains outstanding.
- [~] **Validate Modrinth downloads in Rust.** Implemented on `security/modrinth-download-validation`: HTTPS CDN allowlisting (including redirects), strict filename/hash validation, a 200 MiB streaming limit, request timeouts, HTTP status checks, and hash-verified temporary-file replacement. Rust tests and live redirect/size/path tests remain outstanding.
- [~] **Bound cape downloads.** Implemented on `security/cape-download-limits`: HTTPS-only remote sources, redirects disabled, connect/read/overall deadlines, a 1 MiB streaming cap for remote and local files, PNG signature/IHDR checks, and 64x32/64x64 dimension validation. Java compilation and runtime tests remain outstanding.

### Critical — build and release reliability
- [~] **Never hide Gradle build failures.** Implemented on `fix/mod-build-fails-hard`: Gradle failures now stop the build, the expected versioned JAR must exist and have a ZIP signature, and the placeholder-JAR script is gone. CI execution remains outstanding.
- [~] **Harden the existing release copy script.** It now checks only the known Tauri NSIS output directories, supports an explicit target triple, and requires exactly one non-empty installer. Runtime path verification remains outstanding.
- [~] **Remove machine-specific paths.** Removed the absolute Cargo target directory, replaced the hardcoded Gradle batch path with a PATH-based invocation, made `build-direct.bat` delegate to the npm build, and removed the user-profile search from release publishing. A final repository-wide path scan remains.
- [~] **Add pull-request CI.** `.github/workflows/build.yml` now runs for every PR and pushes to master, with TypeScript, Rust formatting/clippy/tests, Gradle mod build, and Windows installer packaging. The workflow has not yet run on this branch.
- [ ] **Remove generated artifacts from source control.** `mod/bin/main`, `mod/bin/out`, and `mod/src-tauri/resources/blossom-client-mod.jar` are generated/stale outputs; the nested JAR is zero bytes. The actual Tauri resource `src-tauri/resources/blossom-client-mod.jar` and `mod/blossom-client-mod.jar` are tracked 28,495-byte files with the same blob hash. Keep one deliberate canonical artifact strategy and ignore generated class outputs.
- [~] **Correct release workflow artifact discovery.** Release publishing now reads the exact target-triple NSIS directory, requires exactly one non-empty installer, generates a SHA-256 checksum, and uses pinned action commits. Tag protections and a real release dry run remain outstanding.

### Critical — Minecraft launch correctness
- [~] **Implement native library extraction.** The launcher now selects the current OS/architecture classifier, verifies the archive size/hash, and extracts only native files using a path-checked PowerShell routine with symlink, entry-count, per-file, and total-size limits. This extraction path currently supports Windows only.
- [x] **Implement Mojang argument rules.** Game and JVM argument objects now evaluate ordered OS/architecture/version/feature rules, resolve string and array values, and substitute the supported Mojang placeholders. Legacy argument strings and custom JVM arguments use a quote-aware parser.
- [~] **Implement complete library rule evaluation.** Rules now evaluate OS name, architecture regex, OS-version regex, features, and last-matching-action semantics. Required library download failures now abort launch instead of producing an incomplete classpath. Feature flags not exposed by the UI currently default to false.
- [ ] **Do not label vanilla fallback as Forge.** `resolve_version_profile` currently returns a vanilla profile for Forge instances. Either implement a real Forge installation/profile path or disable Forge selection until supported.
- [ ] **Gate the bundled mod by supported Minecraft version.** `mod/gradle.properties` targets 26.1.2, `fabric.mod.json` declares Minecraft `*`, and the launcher injects the JAR into all Fabric instances. Declare the real compatibility range and inject only on supported versions.
- [ ] **Check HTTP status and cached metadata.** Version manifests, version JSON, asset indexes, library downloads, and game JAR downloads need `error_for_status`, integrity checks where hashes are available, and atomic writes. Current cache paths trust existing version/index JSON without verifying metadata hashes.
- [~] **Capture stderr and useful crash logs.** Both streams are now drained concurrently, token values are redacted, a per-instance 10 MiB launcher log is written, process exit codes are emitted, and the UI shows the exit reason/log path. Windows process and crash scenarios remain untested.
- [x] **Do not continue with expired credentials.** Token refresh errors now abort the launch path instead of silently continuing with an expired cached token.
- [x] **Honor `close_launcher`.** The Minimize on Launch setting now hides the main window to the tray after the game process starts.

### High — authentication and configuration
- [x] **Handle OAuth expiry and cancellation.** Device-code polling respects `expires_in`, increases the interval after `slow_down`, supports explicit cancellation during polling and token exchange, and the auth modal cancels the background flow when closed.
- [ ] **Handle HTTP/API errors explicitly.** Auth calls parse response JSON without checking status or decoding provider error bodies. Add typed handling for Microsoft, Xbox, XSTS, and Minecraft errors and show actionable user-facing messages.
- [x] **Do not send `device_code` to the WebView.** The response now contains only `user_code`, `verification_url`, and `interval`. Showing the verification URL and expiry controls remains a separate UI improvement.
- [x] **Keep account state consistent when logging in or removing accounts.** Backend now synchronizes the active UUID with each account's `active` flag, selects a remaining account after active-account removal, clears selection when the last account is removed, and errors when the requested account does not exist.
- [x] **Validate instance IDs.** Create rejects duplicate IDs; update, delete, and mod-config get/save commands return errors for unknown IDs.
- [~] **Make config writes atomic and remove the working-directory fallback.** Config paths now require Tauri's app config directory. Saves store credentials first, write and sync a unique same-directory temporary file, then rename it into place. Windows replacement/interruption tests remain outstanding.
- [~] **Avoid full-config round trips from the frontend.** `AppConfigUpdate` now excludes accounts and credentials, and server-side validation protects instances/settings/cosmetics. The frontend still submits the full non-secret editable config; narrower settings/cosmetics commands remain desirable.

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
- [x] **Fix Modrinth search races.** Each search now gets a request ID and page-render generation. New searches supersede old results, and missing grids/rerenders cannot leave the loading state stuck.
- [x] **Fix install-button failure states.** The install button is restored in `finally` for every failure or early return, and remains disabled only after a successful install.
- [~] **Install Modrinth dependencies.** Required dependencies are now resolved recursively, including pinned version IDs, with a 32-project cap and compatibility checks. Optional dependencies remain opt-in/not installed automatically.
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
- [x] Instance/config mutations now return errors for missing IDs and reject duplicate IDs. Create/update/save paths also validate instance UUIDs and editable fields before persistence.
- [x] Config mutation commands now share an async lock. Token refreshes reload the latest config after the network request, and launch-time refreshes no longer save a stale full-config snapshot. Atomic file replacement is tracked separately.
- [ ] Config path fallback is unsafe. config_path falls back to the current working directory if Tauri cannot resolve the app config directory. Return an error instead of silently writing to an unexpected location.
- [ ] Config writes are non-atomic. A process interruption during tokio::fs::write can leave a truncated config. Write a temporary file, flush, and atomically replace.
- [ ] The keyring dependency is already present. keyring = "2" is in Cargo.toml, but token storage still uses plaintext config. Verify platform credential-store behavior and use the existing dependency before adding another one.

#### Launcher, Java runtime, and downloads
- [x] Java selection now runs the configured executable with `-version`, applies a timeout, parses legacy and modern Java major versions, and rejects invalid or too-old runtimes before falling back to detected/downloaded Java.
- [x] Java auto-download now explicitly reports Windows x64 as its supported platform instead of pretending the PowerShell/java.exe flow works on Linux or macOS. Other platforms require a separate installer implementation.
- [~] Java download integrity is implemented on security/java-download-integrity: bounded Adoptium metadata, HTTPS host allowlisting, archive size/status checks, SHA-256 verification, safe filenames, and ZIP entry path/symlink validation before extraction. Windows runtime tests remain outstanding.
- [ ] HTTP clients lack explicit timeouts. Several API/download clients use default timeout behavior. Add connect and total timeouts, status checks, and bounded response sizes.
- [ ] Asset download can panic on malformed hashes. download_assets slices hash[..2] without validating length/hex first. Validate metadata before spawning tasks.
- [ ] Asset object size is ignored. Compare downloaded byte length with the manifest size and enforce a reasonable upper bound.
- [ ] Asset and library writes are not atomic. Download to a temporary file, verify hash/size, then rename. Avoid leaving partial cache files.
- [ ] Library download errors are swallowed. download_libraries logs failed downloads and still returns a classpath containing those missing files. Required library failures must abort launch with a clear error.
- [ ] Maven library path parsing is incomplete. maven_path assumes a simple three-part coordinate and does not handle classifier/extension suffixes. Use Mojang's declared artifact path when present and parse coordinates safely otherwise.
- [x] Configured Java executables are checked by running `-version` with a timeout and verifying the required major version. Extra JVM arguments use a quote-aware parser that preserves values containing spaces.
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
- [~] Modrinth search/version inputs, project IDs, URLs, filenames, download sizes, hashes, and API responses now receive Rust-side validation. Compatibility is filtered by game version and loader. Adversarial API and runtime tests remain.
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

## Security audit — 2026-12-12

This section maps security guidance to the current master source. It records confirmed implementation weaknesses separately from threat classes that were not demonstrated. Severity describes plausible impact under the stated preconditions, not proof of a remote exploit. No application source files were changed for this audit.

### Confirmed findings requiring remediation

1. **Critical — Authentication secrets cross into the WebView.**
   - Evidence: src-tauri/src/auth/mod.rs defines serializable AuthAccount with Microsoft/Minecraft access and refresh tokens (around lines 19–27). cmd_get_accounts returns Vec<AuthAccount> (around line 317). src-tauri/src/config/mod.rs returns the complete AppConfig from cmd_get_config (around line 166), and AppConfig contains those accounts. DeviceCodeInfo also serializes device_code (around line 243) and cmd_start_auth returns it (around lines 260–270).
   - Impact/preconditions: any script executing in the WebView, including one introduced through an HTML injection flaw, can read these command results. The device code is a short-lived login credential during the active device-auth flow. Access/refresh tokens can enable account takeover until revoked or expired.
   - Fix: introduce redacted frontend DTOs; never serialize access tokens, refresh tokens, or device codes to the WebView. Keep authentication and token refresh entirely in Rust. Return only UUID, username, status, expiry metadata, user code, and verification URL as needed.
   - Verify: inspect all command return types and emitted events; run a WebView test that enumerates account/config responses and asserts no secret-shaped fields or values appear.

2. **High — Long-lived account tokens are stored in plaintext configuration.**
   - Evidence: src-tauri/src/config/mod.rs stores the complete serialized AppConfig in config.json through save_config (around lines 153–163). The config includes Vec<AuthAccount>. keyring = "2" is already declared in src-tauri/Cargo.toml, but the inspected config/auth code does not use it.
   - Impact/preconditions: another process or person with access to the user's account files, backups, or copied config can recover refresh tokens.
   - Fix: move refresh tokens to the OS credential store, retain only non-secret account metadata in JSON, handle missing/locked credentials, and provide token revocation/logout behavior. Treat existing config files as sensitive during migration.
   - Verify: create and sign in with a test account, inspect config and backups for token strings, and verify tokens are retrieved only through Rust-side credential-store calls.

3. **High — HTML injection / DOM XSS sinks exist in the frontend.**
   - Evidence: src/pages/mods.ts builds markup with innerHTML (around line 47) and interpolates Modrinth result fields including project description and icon URL (around lines 376–397). The same page constructs an inline onclick handler with a filesystem path (around line 505). src/utils/toast.ts inserts toast messages with innerHTML (around line 19). src/pages/instances.ts also renders page markup with innerHTML (around line 30); the broader page audit found dynamic instance/config values inserted into HTML.
   - Impact/preconditions: attacker-controlled project metadata or a crafted local value reaching one of these sinks can execute script in the app WebView. The exposed Tauri commands and serialized auth secrets increase impact.
   - Fix: use DOM construction and textContent for text; set validated URL properties explicitly; remove inline event handlers and bind listeners with closures; make toast content text-only. Do not rely on CSP as the only defense.
   - Verify: add tests using HTML/script payloads in Modrinth title/description, instance names, file paths, and toast messages. Confirm they render as inert text and do not execute.

4. **High — Tauri Content Security Policy is disabled.**
   - Evidence: src-tauri/tauri.conf.json, app.security.csp is explicitly null (line 31).
   - Impact/preconditions: a successful injection has fewer browser-enforced restrictions and can more easily load or execute unwanted content. CSP absence alone is a hardening gap, not proof of an exploitable XSS.
   - Fix: configure a restrictive policy for the local frontend, allow only required protocols/hosts, avoid unsafe-inline/eval where possible, and test Tauri's asset and development modes separately.
   - Verify: inspect the effective production WebView policy and test that unapproved remote scripts, inline script, and unexpected navigation are blocked.
   - Reference: Tauri CSP guidance, https://v2.tauri.app/security/csp/

5. **High — Modrinth download command accepts caller-controlled URL and filename.**
   - Evidence: src-tauri/src/modrinth/mod.rs, cmd_download_mod_file accepts url, filename, and sha1 from its command arguments (around line 147), joins the filename to the cache directory without validating it (around line 158), performs a request to the supplied URL (around lines 179–185), and writes the response to the resulting path (around line 196).
   - Impact/preconditions: a malicious or compromised frontend call, including one triggered after WebView script injection, can request unintended network destinations and choose a path outside the intended cache if the supplied filename is absolute or contains traversal components. This creates an SSRF and arbitrary-file-write risk within the app user's filesystem permissions. A malicious Modrinth listing alone is not proof of exploitability; the UI-to-command data flow and platform path behavior must be tested.
   - Fix: do not accept an arbitrary URL from the WebView. Pass a Modrinth project/version/file identifier and resolve it in Rust, allowlist HTTPS Modrinth API/CDN hosts after redirect validation, reject absolute paths and separators in filenames, canonicalize and enforce containment under the cache directory, cap bytes, check HTTP status, require and verify the expected hash, and write to a temporary file before atomic replacement.
   - Verify: unit-test ../, rooted paths, Windows drive/UNC paths, encoded separators, redirect-to-private-host attempts, oversized bodies, bad hashes, and symlink/path races. Confirm no write occurs outside the cache.

6. **High — Download responses are not consistently bounded or status-checked.**
   - Evidence: src-tauri/src/assets/mod.rs downloads response bodies with response.bytes() (around lines 88–89) and does not check status or enforce AssetObject.size; the Modrinth download path also buffers the full response (around lines 179–185). Both use clients without an explicit request timeout in these modules. Asset hashes are checked, which protects integrity when the expected hash is trusted, but does not prevent memory/disk exhaustion.
   - Impact/preconditions: a malicious, compromised, or malfunctioning endpoint can return a very large body or stall requests, consuming memory, disk, or task capacity. The asset hash prefix slice at assets/mod.rs around line 61 also panics for malformed hashes shorter than two characters.
   - Fix: set connect/overall timeouts, validate status, stream to bounded temporary files, enforce manifest-declared size limits, validate hash format and length before slicing, and atomically replace only after hash verification.
   - Verify: test slow responses, error status codes, oversized bodies, malformed hashes, interrupted transfers, and hash mismatch.

7. **Medium — Discord IPC trusts an unbounded peer-provided frame length.**
   - Evidence: src-tauri/src/discord/mod.rs, recv_frame reads a 32-bit length and immediately allocates vec![0u8; len] (around lines 135–141). The Windows keep-alive loop also reads and discards arbitrary pending bytes rather than parsing complete frames (around line 108).
   - Impact/preconditions: a malicious local process able to impersonate or interfere with the Discord named-pipe endpoint can advertise a huge frame length and cause excessive allocation or launcher termination. This is a local IPC denial-of-service risk, not a remote network vulnerability.
   - Fix: enforce a small protocol-appropriate maximum frame size before allocation, apply read timeouts, validate opcodes and JSON shape, parse PING and respond with PONG, and close on malformed frames.
   - Verify: feed oversized lengths, truncated headers/bodies, invalid JSON, unexpected opcodes, and PING frames to isolated IPC parser tests.

8. **Medium — Configuration writes are non-atomic and fall back to the working directory.**
   - Evidence: src-tauri/src/config/mod.rs, config_path falls back to . if the app config directory cannot be resolved (around line 132); save_config writes directly to the final file (around lines 153–163).
   - Impact/preconditions: an interrupted write can corrupt config; a path-resolution failure can place sensitive configuration in an unexpected working directory. Concurrent full-config updates can also overwrite each other.
   - Fix: return an error if the platform config directory is unavailable; write a same-directory temporary file, flush/sync, then atomically replace; serialize mutations or update targeted fields.
   - Verify: simulate path-resolution failure, process interruption during save, and concurrent settings/account updates.

9. **High — Release workflow has supply-chain and artifact-selection weaknesses.**
   - Evidence: .github/workflows/release.yml runs on any pushed v* tag, grants contents: write, and passes the RELEASES_TOKEN secret to a shell step as GH_TOKEN (around lines 11 and 52). It uses third-party actions by mutable major tags (@v4, @v3) and searches several directories, including a hard-coded user profile, then uploads the first matching installer. It does not verify the selected artifact's hash or provenance.
   - Impact/preconditions: compromise of a dependency/action, an improperly controlled release tag, or an unexpected matching file could publish an unintended installer to the releases repository. The token is not shown as printed in the inspected workflow; this is a least-privilege and release-integrity concern, not evidence of token leakage.
   - Fix: pin actions to reviewed full commit SHAs, restrict who can create release tags, use protected release environments/approvals, narrow token permissions and scope, select the exact build output path, require exactly one artifact, publish SHA-256 checksums and provenance, and sign release artifacts.
   - Verify: test tag permissions and workflow behavior with multiple/no installer files; inspect published checksums and provenance against the build artifact.

10. **High — Known vulnerable dependency versions remain in lockfiles.**
    - npm: package-lock.json pins Vite 5.4.21 and esbuild 0.21.5. Public advisory databases list advisories affecting these versions/branches. CI previously reported 6 vulnerabilities (2 moderate, 4 high), but the retained CI log did not include the full npm audit --json, so the exact six package/advisory paths are not yet confirmed. Do not treat the count as a complete package-level triage.
    - Rust: Cargo.lock pins h2 0.4.13; RustSec advisory RUSTSEC-2026-0258 identifies a denial-of-service issue fixed in 0.4.16. time 0.3.47 is already at the fixed version for RUSTSEC-2026-0009.
    - Fix: run fresh npm audit --json and cargo audit against the current lockfiles, update to supported patched releases, regenerate lockfiles, and rerun all builds/tests. Review transitive changes rather than blindly forcing versions.
    - References: https://security.snyk.io/package/npm/vite/5.4.21 ; https://npmscan.io/package/npm/esbuild%400.21 ; https://rustsec.org/advisories/RUSTSEC-2026-0258 ; https://rustsec.org/advisories/RUSTSEC-2026-0009


### Remediation progress — security/auth-secrets-webview

**Implemented on this branch, pending build and runtime verification:**

- Added `AuthAccountSummary`; account listing, config loading, and account refresh now serialize only non-secret account metadata.
- Added `FrontendAppConfig` and `AppConfigUpdate`. The backend keeps account records and credentials authoritative and merges only frontend-editable settings into the stored config.
- Added `deny_unknown_fields` to frontend config updates, so account records or token fields submitted by the WebView are rejected.
- Removed `device_code` from the `cmd_start_auth` response. The Rust background task retains the code internally for polling.
- Updated TypeScript account types and both settings/cosmetics save calls to use the restricted update shape.
- Added Rust unit tests for token-free account serialization, device-code omission, and rejection of account fields in frontend config updates.

**Not fixed by this change:** access and refresh tokens are still stored in plaintext in the local config file. Moving them to the OS credential store is a separate migration and remains high priority.

**Validation status:** source changes were reviewed through GitHub. Rust tests, TypeScript build, Windows runtime, and Microsoft sign-in have not yet been executed for this branch.

### Threat classes reviewed but not confirmed as exploitable

- **Archive extraction / Zip Slip:** Java ZIP extraction now pre-validates every entry's resolved destination path and rejects symlink entries before PowerShell extraction. This needs Windows adversarial archive tests before the mitigation is considered verified.
- **Shell/command injection:** the launcher starts Java as a process and builds argument vectors; the inspected launch path uses whitespace splitting for custom JVM arguments, which breaks quoting but is not itself shell execution. No confirmed attacker-controlled shell command injection was found. Keep command construction free of shell interpreters and validate executable paths.
- **General path traversal:** Modrinth cache paths are now hash-derived and validated. Launcher library artifact paths, Maven coordinates, instance UUIDs, Minecraft version IDs, Fabric loader IDs, and version profile IDs now receive component/relative-path validation on `security/library-path-validation`. Custom `game_dir` behavior and remaining path joins still require review and Windows tests.
- **Java/Fabric mod runtime:** source review did not establish a remote code execution flaw in the mod. A malicious installed Minecraft mod already runs with the user's game-process permissions; treat third-party mod installation as a software trust decision and display publisher/file/hash information.
- **Tauri command authorization:** commands are registered in src-tauri/src/lib.rs; a complete capability/permission review and adversarial WebView navigation test are still required. Do not assume a command is protected merely because it is implemented in Rust.
- **Update authenticity:** no functioning auto-updater was found in the inspected project. Release signing and future updater signature verification remain requirements before shipping automatic updates.
- **Local secrets and logs:** no secret printed in CI logs was confirmed from the inspected workflow source. Runtime log contents, Windows file ACLs, crash dumps, backups, and actual installed config permissions have not been tested.

### Priority order

1. Redact all auth/device-flow secrets from Tauri command results and events; migrate refresh tokens to the OS credential store.
2. Remove unsafe innerHTML interpolation and inline event handlers; then enable and test a restrictive CSP.
3. Replace arbitrary Modrinth URL/path parameters with Rust-side resolution, host allowlisting, path containment, size limits, required hash verification, and atomic writes.
4. Bound and validate all network downloads and Discord IPC frames.
5. Fix config path resolution and atomic writes.
6. Fix CI build correctness and release artifact provenance; pin actions and protect release tags.
7. Update vulnerable npm/Rust dependencies after obtaining complete machine-readable audit output.

### Verification still required

- [ ] Run npm audit --json and cargo audit on the exact current commit; record every advisory, dependency path, severity, and fixed version.
- [ ] Add automated tests for XSS payloads, Modrinth SSRF/path traversal, redirect validation, oversized downloads, malformed asset hashes, and Discord frame limits.
- [ ] Inspect generated Tauri capability/ACL configuration and test every exposed command from the production WebView.
- [ ] Test token redaction and OS credential storage on a clean Windows account.
- [ ] Test release-tag permissions, action pinning, installer selection, SHA-256, signing, and provenance.
- [ ] Perform a clean Windows install and launch Minecraft with network fault injection; inspect file writes, logs, and process behavior.
- [ ] Review binary JAR bytecode and compare it with current Java source; the prior ZIP-entry inspection did not establish source/bytecode equivalence.
- [ ] No exploit attempts, live Windows installation, in-game launch, or runtime IPC tests were performed as part of this source audit.

### Security references

- Tauri Content Security Policy: https://v2.tauri.app/security/csp/
- OWASP Top 10 — Identification and Authentication Failures: https://owasp.org/Top10/A07_2021-Identification_and_Authentication_Failures/
- OWASP Top 10 — Software and Data Integrity Failures: https://owasp.org/Top10/A08_2021-Software_and_Data_Integrity_Failures/
- RustSec advisory database: https://rustsec.org/advisories/
- GitHub Actions secure use guidance: https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions


### Remediation progress — fix/account-removal-state

- [x] Synchronize account active flags whenever a new account becomes active.
- [x] Removing the active account selects the first remaining account; removing the final account clears the active selection.
- [x] Removing a non-existent account now returns an error rather than silently succeeding.
- [x] Added Rust unit tests for active removal, inactive removal, last-account removal, and unknown-account removal.
- Validation: tests were added but have not been executed. Windows runtime behavior remains unverified.

### Remediation progress — fix/instance-command-validation

- [x] Reject duplicate IDs when creating instances.
- [x] Return explicit errors when updating or deleting an unknown instance.
- [x] Return explicit errors when reading or saving mod configuration for an unknown instance.
- Validation: source-level review completed. Rust tests and frontend integration tests have not been run.

### Remediation progress — fix/modrinth-dom-rendering

- [x] Modrinth project titles, descriptions, categories, and error messages are now rendered with `textContent` or DOM nodes rather than HTML interpolation.
- [x] Remote project icons are loaded only from HTTPS `cdn.modrinth.com` URLs and assigned through the image element's `src` property.
- [x] Removed the inline `onclick` handler and global window callback used to remove installed mods. Removal now uses a closure-bound event listener.
- [~] Instance names/IDs, keybind values, cape previews, settings, and home page values now use validated DOM properties/`textContent` on the frontend security branches. Toast rendering is fixed separately. Final source scan and WebView payload tests remain.
- Validation: source-level review completed. TypeScript build and WebView payload tests have not been run.

### Remediation progress — security/instances-cosmetics-dom

- [x] Instance cards now render names, versions, loader labels, and identifiers through DOM properties and `textContent`.
- [x] Instance modal values and Mojang version options are assigned through form properties and DOM-created option elements rather than interpolated into HTML.
- [x] Account selector options in the cosmetics page are created as DOM elements with text and value properties.
- [x] Cape preview images are created with DOM APIs. Preview URLs are parsed and restricted to HTTPS or the local Tauri asset origin. Image errors replace the preview with a text-only placeholder.
- [~] Settings/home templates, Modrinth selector values, and keybind values have been moved to safe DOM construction on the frontend security branch. A final source scan and payload tests remain.
- [ ] Local cape preview protocol configuration remains unverified. `tauri.conf.json` does not yet enable/configure the asset protocol.
- Validation: source-level review completed. TypeScript build and WebView payload tests have not been run.

### Remediation progress — security/settings-home-dom

- [x] Settings Java paths, detected Java install paths, account usernames, and account UUIDs now populate DOM properties and `textContent`.
- [x] Removed the inline Java-result `onclick` handler. Selecting a detected Java runtime now uses a closure-bound event listener.
- [x] Home page instance names/IDs, account names/UUIDs, Minecraft version metadata, loader labels, memory values, and server showcase rows now use DOM properties and `textContent`.
- [~] Mods page instance options and keybind values now use DOM properties and `textContent`. A repository-wide scan and adversarial payload tests remain.
- Validation: source-level review completed. TypeScript build and WebView payload tests have not been run.

### Remediation progress — Tauri CSP

- [x] Replaced `security.csp: null` with an explicit policy.
- [x] Scripts are restricted to the app origin. No `unsafe-inline` or `unsafe-eval` script source is permitted.
- [x] Styles permit app CSS, existing inline style attributes, and Google Fonts CSS. Fonts are limited to the app and Google Fonts font host.
- [x] Images are limited to app assets, Tauri's asset origins, HTTPS, data, and blob sources.
- [x] Tauri IPC sources are explicitly allowed. Object embedding is disabled, base/form destinations are restricted, and frames are disallowed.
- [ ] Verify CSP behavior in both `tauri dev` and a production Windows build. Confirm all IPC calls, fonts, cape previews, Modrinth icons, and bundled assets work without CSP violations.
- Validation: configuration source reviewed against Tauri v2 guidance. No build or WebView runtime test has been executed.

### Remediation progress — security/modrinth-download-validation

- [x] Reject non-HTTPS URLs and all hosts except the exact `cdn.modrinth.com` hostname.
- [x] Apply the same host/scheme policy to every redirect and cap redirects at five.
- [x] Reject path separators, drive syntax, control characters, invalid extensions, and reserved Windows device filenames. The destination filename is derived from the validated SHA-1, not caller input.
- [x] Require a valid 40-character hexadecimal SHA-1 digest.
- [x] Add connect and total request timeouts, check HTTP status, reject oversized Content-Length values, and enforce a 200 MiB streaming limit when the header is absent or inaccurate.
- [x] Stream into a unique temporary file, verify SHA-1, sync it, and only then replace the cache destination.
- [x] Removed the working-directory fallback from the Modrinth cache path.
- [x] Added Rust unit tests for URL allowlisting, unsafe filenames, and hash validation.
- Validation: source-level review completed. Rust tests have not been executed. Redirect behavior, oversized streaming responses, Windows path behavior, and atomic replacement require runtime tests.

### Remediation progress — security/discord-ipc-frame-limits

- [x] Enforce a 1 MiB maximum frame size before allocating the receive body.
- [x] Apply the same frame limit to outbound payloads and use checked length conversion.
- [x] Reject unknown opcodes and malformed JSON instead of silently converting invalid payloads to `null`.
- [x] Add a 10-second timeout to handshake and initial activity responses.
- [x] Add Rust tests for oversized frames, unknown opcodes, and malformed JSON.
- Validation: source-level review completed. Rust tests and Windows Discord IPC runtime tests have not been executed.

### Remediation progress — security/cape-download-limits

- [x] Reject non-HTTPS URL schemes and URLs with user-info or fragments. Redirects are disabled.
- [x] Add connect, per-read, and overall download deadlines.
- [x] Stream remote and local cape files through a 1 MiB bounded reader instead of unbounded `readAllBytes`/byte-array response handlers.
- [x] Require a valid PNG signature and IHDR header before image decoding.
- [x] Require 64x32 or 64x64 cape dimensions before and after decoding.
- [x] Reject non-regular local files and avoid following symbolic links.
- [x] Avoid logging full cape URLs, which may contain private query parameters.
- Validation: source-level review completed. Gradle compilation, PNG decoder tests, and in-game cape loading/reload tests have not been executed.

### Remediation progress — fix/mod-build-fails-hard

- [x] Replaced the inline Gradle shell command that swallowed failures with `scripts/build-mod.cjs`. Gradle startup errors and non-zero exits now fail the npm build.
- [x] Read the archive name/version from `mod/gradle.properties`, require the expected built JAR, verify its ZIP signature, and copy it to the Tauri resource path.
- [x] Replaced the zero-byte placeholder behavior with `scripts/ensure-jar.cjs`, which fails when the required JAR is absent or invalid.
- [x] Updated the Fabric mod Java compiler source, target, and release to Java 25.
- [x] Removed the machine-specific Cargo target directory config.
- [x] Replaced machine-specific Gradle and direct-build batch scripts with portable PATH/npm invocations.
- [x] Made `copy-release.cjs` check known Tauri target directories and require exactly one non-empty NSIS installer.
- [x] Added pull_request and master push CI with TypeScript, Rust formatting, Clippy, Rust tests, Gradle-backed mod build, and Windows installer packaging.
- [x] Pinned GitHub Actions to immutable commit SHAs in build and release workflows.
- [x] Release workflow now selects exactly one installer from the expected target-triple directory and publishes a SHA-256 checksum alongside it.
- Validation: source-level review completed. No Gradle, npm, Rust, Tauri, or release workflow has been run on this branch. Release tag protection and fine-grained permissions for `RELEASES_TOKEN` require owner-side configuration.

### Remediation progress — security/asset-download-limits

- [x] Validate asset SHA-1 values as exactly 40 hexadecimal characters before taking the two-character path prefix.
- [x] Reject asset objects larger than 100 MiB and generic downloads larger than 512 MiB.
- [x] Stream responses to unique temporary files rather than buffering entire responses in memory.
- [x] Check HTTP status, final HTTPS URL, declared Content-Length, actual byte count, and expected size.
- [x] Verify SHA-1 before syncing and replacing the destination file.
- [x] Verify cached asset files are regular files with the expected size and hash. Do not follow symlinks.
- [x] Add request timeouts and restrict launcher redirects to HTTPS, with a five-redirect maximum.
- [x] Add Rust tests for malformed hashes and non-HTTPS URLs.
- Validation: source-level review completed. Rust tests and full Minecraft asset/library/game JAR download tests have not been executed.

### Remediation progress — security/library-path-validation

- [x] Require instance IDs to parse as UUIDs before using them in the default game directory path.
- [x] Validate Minecraft version IDs and Fabric loader version IDs before using them in URLs or filesystem paths.
- [x] Validate version profile IDs before constructing client JAR paths.
- [x] Validate Mojang artifact paths as relative paths with no empty, dot, parent, drive, backslash, control, or invalid filename components.
- [x] Parse Maven coordinates into validated group/artifact/version/classifier/extension components before constructing library paths.
- [x] Add Rust unit tests for invalid UUIDs, traversal/absolute library paths, and malformed Maven coordinates.
- [ ] Review custom `game_dir` behavior and all remaining filesystem joins. Run Windows drive/UNC/symlink tests before closing the general path traversal audit.
- Validation: source-level review completed. Rust tests and Windows filesystem tests have not been executed.

### Remediation progress — security/java-download-integrity

- [x] Explicitly restrict automatic Java download to Windows x64. Unsupported platforms receive a clear error.
- [x] Allow only supported Java feature versions 8, 17, 21, and 25, and verify the returned Adoptium release major matches the requested version.
- [x] Bound Adoptium metadata responses to 8 MiB and Java archives to 512 MiB.
- [x] Require HTTPS Adoptium API/package links, validate the initial GitHub package host, and restrict redirects to the Adoptium/GitHub asset hosts.
- [x] Require a safe ZIP filename, declared size, and 64-character SHA-256 checksum. Verify status, size, and checksum before extraction.
- [x] Download to a unique temporary file and sync it before extraction.
- [x] Extract into a staging directory. Pre-check every ZIP entry's resolved path, reject path escapes and symlink entries, then move the verified JDK directory into place.
- [x] Pass archive and destination paths through environment variables to a constant PowerShell script, avoiding command-string interpolation.
- [x] Add Rust tests for archive names, package hosts, and SHA-256 validation.
- Validation: source-level review completed. Rust tests, PowerShell extraction tests, and real Adoptium download/install tests have not been executed.

- [x] Validate configured Java paths by executing the selected binary with a 10-second timeout and checking the actual major version. Java 8's legacy 1.8 version format is handled.

### Remediation progress — security/modrinth-api-hardening

- [x] Bound search query length and reject control characters.
- [x] Validate Minecraft version and loader values before building Modrinth facets.
- [x] Validate project IDs as single safe path segments before inserting them into API paths.
- [x] Bound pagination offsets.
- [x] Add connect and total request timeouts, disable redirects for fixed API requests, check HTTP status and final host, and cap JSON responses at 16 MiB.
- [x] Build API URLs with URL query-pair encoding rather than string concatenation.
- [x] Add Rust tests for query, version, loader, and project ID validation.
- Validation: source-level review completed. Rust tests and live Modrinth API compatibility tests have not been executed.

### Remediation progress — security/config-instance-validation

- [x] Validate instance UUIDs, unique IDs, names, Minecraft/loader versions, memory bounds, JVM argument length/control characters, keybind identifiers, custom game directory absoluteness, and custom JAR path shape.
- [x] Limit instance count and custom JAR count.
- [x] Validate Java executable paths, cape account UUIDs, HTTPS remote cape URLs, local cape path shape, theme values, and Discord application ID format before accepting frontend config updates.
- [x] Apply instance validation to config saves and direct create/update commands. Validate IDs before delete and full instance config before launch.
- [x] Add Rust tests for invalid IDs, versions, memory, keybinds, custom mod paths, duplicate IDs, unsafe cape URLs, and relative Java paths.
- [ ] Custom game directory policy still permits any absolute path. Decide whether to restrict it to user-approved directories and test Windows drive/UNC/symlink cases.
- Validation: source-level review completed. Rust tests and Windows path behavior have not been executed.

### Remediation progress — config concurrency and OAuth flow

- [x] Added a process-wide async mutex for config mutations.
- [x] Serialized config saves, mod-config saves, instance create/update/delete, account removal, and background auth account insertion.
- [x] Changed account refresh to release the lock during network calls, then reload the latest config and update only the matching account.
- [x] Changed launch-time token refresh to reload the latest config under the lock rather than saving a stale snapshot.
- [x] Enforced device-code expiry, bounded the polling interval, and increased the interval after Microsoft returns slow_down.
- [x] Bound OAuth response bodies to 64 KiB, added request timeouts, checked status codes, and disabled redirects for auth requests.
- [x] Validate the device verification URL against HTTPS Microsoft domains before opening it.
- [ ] Add an explicit cancellation command and connect it to the auth modal close/cancel action.
- Validation: source-level review completed. Rust tests and Microsoft sign-in flow tests have not been executed.

- [x] Added a single-flight auth guard and a cancellation signal that can be reset safely for subsequent sign-ins.
- [x] Registered cmd_cancel_auth and wired the auth modal Cancel button and backdrop close action to stop the background flow.
- [x] Cancellation is observed during device-code polling and the Microsoft/Xbox/Minecraft token exchange. The flow checks cancellation again before saving the account.

### Remediation progress — OS credentials and atomic config persistence

- [x] Mark access and refresh token fields as defaultable on deserialization but never serializable.
- [x] Store tokens in the existing keyring dependency, keyed by account UUID and token type.
- [x] Hydrate credentials inside Rust when loading accounts. Missing credential entries return empty tokens; credential-store failures return errors.
- [x] Migrate legacy plaintext config entries by storing credentials before rewriting JSON. A keyring failure leaves the original config unchanged.
- [x] Delete credential-store entries after a successful account removal from config.
- [x] Require Tauri's app config directory. Removed the current-working-directory fallback.
- [x] Write config to a unique same-directory temporary file, flush and sync it, then rename it into place. Clean up the temporary file after failures.
- [x] Serialize config reads that may migrate credentials and all read-modify-write mutations through the shared async lock. Mutation call sites use the unlocked loader only while holding that lock.
- [ ] Verify Windows Credential Manager behavior, legacy migration from an actual config file, missing/locked credentials, interrupted writes, and replacement of an existing config file.
- Validation: source-level review completed. Rust tests and Windows runtime tests have not been executed.

### Remediation progress — Modrinth browser and installer

- [x] Allow a new search to supersede an in-flight search. Ignore stale responses using request IDs and page-render generations.
- [x] Reset search loading state when the page rerenders or the result grid is unavailable.
- [x] Restore the install button after no-compatible-version, missing-file, download, or config-save failures.
- [x] Add a Rust command for fetching a pinned Modrinth version by validated version ID.
- [x] Resolve and install required dependencies recursively before the selected mod. Reject incompatible pinned dependencies and cap dependency traversal at 32 entries.
- [x] Merge downloaded JAR paths into the latest instance config and deduplicate them before saving.
- [ ] Optional dependencies are not installed automatically. Add an explicit user choice before installing optional dependencies.
- Validation: source-level review completed. TypeScript build and live Modrinth dependency tests have not been executed.

### Remediation progress — process supervision and crash diagnostics

- [x] Pipe stdout and stderr and drain both concurrently to avoid JVM pipe deadlocks.
- [x] Persist per-instance launcher output to a 10 MiB capped log file.
- [x] Redact known access and refresh token values from child-process output before logging or emitting it to the WebView.
- [x] Remove full JVM command-line debug logging because game arguments contain authentication tokens.
- [x] Wait for the process exit status, emit structured exit information, and show the exit code/log path in the UI.
- [x] Honor Minimize on Launch by hiding the main window to the tray after the JVM starts.
- Validation: source-level review completed. Windows process, log rotation/cap, and crash UI tests have not been executed.

### Remediation progress — Mojang launch metadata

- [x] Evaluate Mojang rule lists in order, applying the last matching allow/disallow action.
- [x] Match OS name, architecture regex, OS-version regex, and declared feature flags.
- [x] Resolve conditional game and JVM argument objects, including string and string-array values.
- [x] Add placeholder replacements for account identity/tokens, assets, classpath, native directory, launcher metadata, resolution defaults, and quick-play placeholders.
- [x] Parse legacy Minecraft arguments and custom JVM arguments with quotes and escaped spaces. Reject unmatched quotes.
- [x] Fail launch when a required library download fails or a required artifact is missing.
- [x] Download native classifiers selected for the current OS and architecture. Verify declared archive size and SHA-1 when supplied.
- [x] Extract only native extensions into a unique per-launch directory. Reject traversal paths and symlinks, cap archive entries and expanded bytes, and remove the directory after the game exits.
- [ ] Add non-Windows native archive extraction if macOS/Linux builds remain supported.
- [ ] Test against real Mojang version profiles for legacy, modern, Fabric, Forge, and native classifier cases.
- Validation: source-level review completed. Rust tests and actual game launches have not been executed.

### Remediation progress — unsupported loader handling

- [x] Removed the Forge fallback that launched a vanilla profile under a Forge label.
- [x] Reject new Forge instance creation and attempts to change an existing non-Forge instance to Forge.
- [x] Removed Forge from the new-instance loader selector while retaining the type for existing saved instances.
- [ ] Implement and test a real Forge installer/profile path before re-enabling Forge creation.
