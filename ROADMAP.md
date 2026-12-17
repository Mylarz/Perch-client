# Perch Client roadmap

> See [current implementation and open work](#phases) for PR #31. The December 12 notes below describe the historical master branch.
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

Build: `npm run build` runs `build:mod` → `build:ensure-jar` → TypeScript/Vite. PR #31 requires a fresh mod build and validates its JAR.

## Auth plan (public release)
What sources say (minecraft.wiki MSA page, lighty-auth docs, a prismarine issue thread — secondary sources, re-verify before relying):
- New Azure apps must be **submitted to Mojang for approval** (https://aka.ms/mce-reviewappid); until approved, `api.minecraftservices.com` returns 403. Public client, **consumers** tenant, scope `XboxLive.signin offline_access`, no client secret.
- Using the official launcher's client ID (what master does: `00000000402b5328`) is possible in some libraries but is someone else's app identity — not a sound basis for a public product `[verify]`.
- Device-code flow works with an own registered app and needs no redirect URI; the official launcher itself uses the auth-code flow.

**Plan:**
1. [ ] Owner registers an Azure app (public client, consumers) and submits it for Mojang approval — *owner action, takes time; instances can't do this*.
2. [~] Keep **device code** as the working flow for now (already implemented, no redirect/webview complexity). Make the UX better: open `verification_uri_complete` if available, copy code to clipboard, show expiry, cancel button that actually stops polling.
3. [ ] Later, optional convenience: browser auth-code flow with loopback redirect (no code typing). Only after step 1 is approved.
4. [~] Put client ID in one constant/config; until approval, dev builds may keep the current one, **release builds must not**.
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
- [~] **Move tokens out of plaintext config.** Access and refresh tokens are stored in the OS credential store and omitted from config serialization. Legacy JSON credentials migrate on load. Clean Windows-account migration, failure, and recovery tests remain required.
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
- [ ] **Implement native library extraction.** The launcher creates a natives directory and passes `-Djava.library.path`, but `LibraryDownloads` only models `artifact`, not `classifiers.natives`; no native classifier download/extraction occurs. Minecraft versions requiring LWJGL natives will fail to launch.
- [ ] **Implement Mojang argument rules.** `build_game_args` ignores conditional argument objects and their rules. JVM arguments also append only string entries and ignore rule-based entries. Implement OS/architecture/features rule evaluation and all supported placeholders.
- [ ] **Implement complete library rule evaluation.** `library_applies` checks only OS names and has incorrect default behavior for rule lists; it ignores architecture and feature rules. Missing required libraries are logged and skipped, so launch proceeds with a broken classpath.
- [ ] **Do not label vanilla fallback as Forge.** `resolve_version_profile` currently returns a vanilla profile for Forge instances. Either implement a real Forge installation/profile path or disable Forge selection until supported.
- [ ] **Gate the bundled mod by supported Minecraft version.** `mod/gradle.properties` targets 26.1.2, `fabric.mod.json` declares Minecraft `*`, and the launcher injects the JAR into all Fabric instances. Declare the real compatibility range and inject only on supported versions.
- [ ] **Check HTTP status and cached metadata.** Version manifests, version JSON, asset indexes, library downloads, and game JAR downloads need `error_for_status`, integrity checks where hashes are available, and atomic writes. Current cache paths trust existing version/index JSON without verifying metadata hashes.
- [ ] **Capture stderr and useful crash logs.** The game process discards stderr and only forwards stdout. Capture both streams, persist logs per instance, report exit codes, and expose crash details in the UI.
- [x] **Do not continue with expired credentials.** Launcher now fails closed when Microsoft token refresh fails and tells the user to sign in again. Refresh results are saved under the config mutation lock.
- [ ] **Honor `close_launcher`.** The launch option is passed from the UI but never used by the Rust launcher. Implement the setting or remove the misleading option.

### High — authentication and configuration
- [~] **Handle OAuth expiry and cancellation.** Device-code polling respects `expires_in`, increases the interval after `slow_down`, and has a backend cancellation command invoked when the modal closes. Cancellation race tests and Windows runtime verification remain outstanding.
- [~] **Handle HTTP/API errors explicitly.** Microsoft token responses distinguish pending, slow-down, declined, expired, HTTP failure, and empty-token cases. Xbox, XSTS, Minecraft profile, and refresh requests check HTTP status. Provider-specific error-code UX and runtime tests remain outstanding.
- [x] **Do not send `device_code` to the WebView.** The response now contains only `user_code`, `verification_url`, and `interval`. Showing the verification URL and expiry controls remains a separate UI improvement.
- [x] **Keep account state consistent when logging in or removing accounts.** Backend now synchronizes the active UUID with each account's `active` flag, selects a remaining account after active-account removal, clears selection when the last account is removed, and errors when the requested account does not exist.
- [x] **Validate instance IDs.** Create rejects duplicate IDs; update, delete, and mod-config get/save commands return errors for unknown IDs.
- [~] **Make config writes atomic.** Config writes use a unique same-directory temporary file, flush/sync, then platform-specific replacement. Windows interruption/recovery tests remain outstanding.
- [x] **Avoid full-config round trips from the frontend.** Frontend updates exclude account records and instances, reject unknown fields, and update only editable settings/cosmetics while preserving backend-owned account data.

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

The checklist below tracks the integration branch for PR #31. Earlier audits describe earlier commits. A checked box means the implementation exists. Runtime verification is tracked separately.

### Phase 0. Foundation

- [x] Integrate the credential store, summary-only account data, command permissions, CSP, input validation, strict mod build and release checks from the #19 to #28 stack.
- [x] Add device-code copy, expiry, cancellation and service-specific errors. Accept Microsoft device-login and link paths.
- [x] Provide a build-time app ID and require a configured ID in the publishing workflow.
- [x] Pin npm and Cargo dependency graphs. Audit the committed files in CI. Include both launcher test suites and compile Fabric separately.
- [x] Add setup instructions, compatibility guidance and branding disclaimer.
- [ ] Register the Perch public application, obtain service approval, verify login, refresh, ownership errors, cancellation and credential migration on a fresh Windows account.
- [ ] Verify production WebView permissions, release provenance and legal requirements. Retire overlapping PRs after review.

### Phase 1. Launcher

- [x] Duplicate profiles without sharing world directories. Preserve per-profile memory, JVM arguments, keybinds and custom mod references.
- [x] Split launch argument resolution and managed mod synchronization into separate Rust modules. Handle quoted arguments, conditional arrays, matching OS rules and inherited Fabric arguments.
- [x] Reuse verified client and library files, check version and asset-index hashes, deduplicate assets and limit concurrent work to 16. Limit intermediate progress reports to ten per second.
- [x] Retain download progress during navigation and expose abnormal exits in the launcher.
- [~] Windows runtime discovery and provisioning exist. Test Java 25 selection, older profiles and offline recovery.
- [ ] Resume partial downloads, finish legacy native classifier extraction and separate library and version resolution. Add bounded redacted startup diagnostics for early failures.
- [ ] Benchmark cold and warm starts, RAM, frame time percentiles and 1% lows on the same machine and world.

### Phase 2. Mods

- [x] Add filtered search, required dependency resolution, pinned-version conflicts and explicit update checks for locally recorded Modrinth installs.
- [x] Add enable, disable and remove controls. Reconcile only profile-owned copies on launch. Reject collisions with manually managed files.
- [ ] Verify upgrades from older unmanaged copies and test dependency conflicts across real mod packs. Add import of existing JAR metadata.
- [ ] Publish a tested version matrix and corresponding Fabric artifacts.

### Phase 3. In-game HUD

- [x] Add persistent drag and keyboard positioning for 37 elements. Save normalized positions under config/perch-hud.properties.
- [x] Add coordinates, direction, speed, health, hunger, saturation, tool durability, armor durability, movement state, chunk, rotation, XP level, ping, local clock, session duration and JVM heap usage. These 16 additions default to off.
- [x] Cache labels, sample telemetry on ticks and time mouse indicators independently of render rate.
- [ ] Verify all widgets, capes and bindings in Fabric 26.1.2. Test resolution changes, F1, respawns, server changes and disconnects.
- [x] Add 27-slot inventory, equipment, potion timers, biome, dimension, server name, player count, arrows, totems, pearls, fireworks, offhand, 1% low and P99, frame graph, weather and portal conversions.
- [x] Add HUD scaling and placement, grid snapping, palette and background controls, scoreboard size, vanilla layer switches and crosshair choices.
- [x] Add a Fabric performance selection under Mods, using stable matching releases from Modrinth and explicit installation review.
- [x] Avoid measuring unchanged text each frame and skip disabled telemetry. A synthetic counting-font test drew 16 labels across 1,440 frames at a simulated 144 Hz. Four labels changed every 36 frames. Width calls fell from 23,040 to 220. This measures calls only.
- [ ] Verify remaining differences from NoRisk with a version-specific module list. Public UI references do not establish exhaustive coverage. Evaluate waypoint management, HUD presets and per-widget overrides.

### Phase 4. Distribution

- [ ] Signed updater, installer signing and protected production environment. Verify installation, uninstall, update and rollback on Windows.
- [?] Decide bootstrap ownership, other operating systems and cosmetics hosting.

## Historical audit evidence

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
- [x] Device code stays in Rust. The WebView receives only the user code, verification URL, and polling interval.
- [x] Auth modal duplication is blocked and its controls are scoped to the modal. Closing it cancels the device-code task.
- [x] Removing an account repairs active-account selection and deletes its credential-store entries.
- [x] Instance/config mutation commands reject missing IDs and duplicate instance IDs.
- [~] Config mutation commands use a shared async lock. Frontend settings/cosmetics payloads no longer round-trip instance records. Audit any future config mutation commands before adding them.
- [x] Config path resolution now returns an error instead of falling back to the current working directory.
- [~] Config writes use a same-directory temporary file, sync, and platform-specific replacement. Windows interruption and recovery tests remain required.
- [~] The existing keyring dependency stores access and refresh tokens. Credential-store failure handling and Windows migration tests remain required.

#### Launcher, Java runtime, and downloads
- [x] Java selection runs the configured executable with a timeout and checks the actual Java major version against the Minecraft profile.
- [x] Automatic Java installation explicitly supports Windows x64 only and rejects unsupported platforms.
- [~] Java downloads verify HTTPS hosts, redirects, HTTP status, archive size, SHA-256, safe ZIP entry paths, and symlink rejection before extraction. Windows extraction tests remain required.
- [ ] HTTP clients lack explicit timeouts. Several API/download clients use default timeout behavior. Add connect and total timeouts, status checks, and bounded response sizes.
- [x] Asset SHA-1 hashes are validated before prefix slicing or task creation.
- [x] Asset downloads enforce declared size, actual size, and a 100 MiB per-object limit.
- [~] Asset and library downloads stream to temporary files and verify size/hash before replacement. Windows replacement and interrupted-download tests remain required.
- [x] Required library download failures now abort launch instead of returning a classpath with missing files.
- [x] Maven coordinates validate group/artifact/version/classifier/extension components and support classifier/extension suffixes.
- [ ] Configured Java path and custom JVM arguments need validation. Check the Java executable and parse extra JVM args with a quoting-aware parser rather than split_whitespace, which breaks paths/values containing spaces.
- [ ] The process monitor can miss diagnostics. Stderr is discarded, exit status is only logged, and stdout read errors are ignored. Capture stdout/stderr concurrently to files, preserve exit status, and surface crash logs.
- [ ] close_launcher is never read after being passed to Rust. Implement the option or remove it from the UI/type contract.
- [ ] Version cache validity is weak. Cached version JSON and asset-index JSON are trusted if the file exists. Verify manifest SHA-1 metadata and parse/validate before reusing.
- [ ] Version/profile requests do not consistently call error_for_status. HTTP error pages can become JSON parse errors. Check status and return endpoint-specific diagnostics.
- [ ] Custom mod copy can overwrite files with the same basename. Two different source paths with the same filename collide in the instance mods folder. Detect duplicates and report conflicts rather than silently replacing.
- [ ] Memory settings are not clamped in Rust. UI bounds are not a security/consistency boundary. Validate minimum/maximum RAM and avoid overflow/zero values at the command layer.

#### Frontend behavior and injection
- [ ] Several dynamic HTML templates interpolate untrusted strings. In addition to Modrinth cards, instance names, IDs, file paths, cape URLs, Java paths, and error strings are inserted into innerHTML or inline handlers. Escape text and avoid inline event handlers; use DOM APIs and textContent.
- [x] Toast messages render with textContent.
- [x] Java detection results use DOM nodes and event listeners instead of inline handlers.
- [ ] Cape preview uses a URL directly in an HTML string. Validate scheme and use an image element with a safe src; do not interpolate arbitrary input into markup.
- [ ] Home account selection is only a launch-time selection. It does not update active_account; decide whether that is intended and persist selection if the UI implies it is the active account.
- [ ] Home version dropdown is decorative. Selecting an item only closes the dropdown and does not update the instance version.
- [ ] Home cards contain stale/static content. Server player counts are hardcoded, Mineplex's status/address should be rechecked before display, and the April 2025 news card is stale. Use verified live data or remove the claims.
- [ ] Search state can get stuck. doSearch sets searchLoading = true before checking whether the grid exists; the early return bypasses finally. Concurrent searches also block newer queries. Use request IDs/AbortController and reset loading in every path.
- [ ] Mod install failure can leave controls disabled. The no-compatible-version and no-file early returns do not restore the button state.
- [~] Modrinth search parameters, project IDs, filenames, download hosts, response sizes, and SHA-1 values are validated in Rust. Server-side validation of every returned version/file field and compatibility relationship remains open.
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
- [~] Cape downloads enforce HTTPS, timeouts, response-size limits, PNG validation, and supported dimensions. Java runtime/resource-lifecycle tests remain required.
- [x] Discord IPC rejects oversized frames, unknown opcodes, and malformed JSON.
- [ ] Discord PING/PONG handling is incomplete. The keep-alive loop reads and discards pending IPC bytes rather than parsing frames and responding to PING. Implement protocol frame handling and reconnect behavior.
- [ ] Mod compatibility metadata is too broad. fabric.mod.json declares Minecraft *, while source targets 26.1.2. Declare the actual supported version range and ensure the launcher only injects on compatible Fabric instances.

#### Build, release, and repository hygiene
- [ ] Gradle wrapper is not a standard checked-in wrapper. The tree has no gradle/wrapper/gradle-wrapper.jar or wrapper properties, while npm invokes the global gradle command. Add a real Gradle wrapper or document/pin the required global Gradle version.
- [ ] Release copy script path needs target-triple awareness. scripts/copy-release.cjs exists but assumes target/release/bundle/nsis; CI target-triple builds place output under a target-specific directory.
- [x] Tauri bundle configuration now declares one NSIS target entry.
- [~] A restrictive Tauri CSP is configured. Production WebView behavior and every required asset/IPC origin still need Windows verification.
- [ ] CSS has no responsive or reduced-motion rules. Current stylesheet has no @media, :focus-visible, or prefers-reduced-motion selectors.
- [ ] No automated test files were found in the repository tree. Add Rust unit/integration tests, frontend tests, and a mod compile/smoke-test job.
- [~] The latest observed CI run completed npm audit successfully. Rust cargo-audit was cancelled before it ran, and a complete successful CI run is still required.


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

- **Archive extraction / Zip Slip:** Java ZIP extraction now pre-validates entry destinations and rejects symlink entries before extraction. Windows adversarial archive tests remain required.
- **Shell/command injection:** the launcher starts Java as a process and builds argument vectors; the inspected launch path uses whitespace splitting for custom JVM arguments, which breaks quoting but is not itself shell execution. No confirmed attacker-controlled shell command injection was found. Keep command construction free of shell interpreters and validate executable paths.
- **General path traversal:** Modrinth cache paths are hash-derived; launcher instance IDs, version IDs, Maven coordinates, and library artifact paths are validated. Custom `game_dir` behavior and remaining joins still require Windows drive/UNC/symlink tests.
- **Java/Fabric mod runtime:** source review did not establish a remote code execution flaw in the mod. A malicious installed Minecraft mod already runs with the user's game-process permissions; treat third-party mod installation as a software trust decision and display publisher/file/hash information.
- **Tauri command authorization:** the consolidated branch adds a single main-window capability, an explicit application-command allow-list, and removes unused plugin registration/global Tauri injection. Production WebView invocation and navigation tests remain required.
- **Update authenticity:** the release workflow now creates and verifies a signed GitHub artifact attestation for the installer. No automatic updater is present, so updater signature verification remains a future requirement.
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
- [ ] The broader frontend injection finding remains open. Instance names/IDs, keybind values, cape preview rendering, and other page templates still need a full pass.
- Validation: source-level review completed. TypeScript build and WebView payload tests have not been run.

### Remediation progress — security/instances-cosmetics-dom

- [x] Instance cards now render names, versions, loader labels, and identifiers through DOM properties and `textContent`.
- [x] Instance modal values and Mojang version options are assigned through form properties and DOM-created option elements rather than interpolated into HTML.
- [x] Account selector options in the cosmetics page are created as DOM elements with text and value properties.
- [x] Cape preview images are created with DOM APIs. Preview URLs are parsed and restricted to HTTPS or the local Tauri asset origin. Image errors replace the preview with a text-only placeholder.
- [ ] The broader injection audit remains open for settings and home page templates, Modrinth selector values, keybind values, and any remaining dynamic HTML sinks.
- [ ] Local cape preview protocol configuration remains unverified. `tauri.conf.json` does not yet enable/configure the asset protocol.
- Validation: source-level review completed. TypeScript build and WebView payload tests have not been run.

### Remediation progress — security/settings-home-dom

- [x] Settings Java paths, detected Java install paths, account usernames, and account UUIDs now populate DOM properties and `textContent`.
- [x] Removed the inline Java-result `onclick` handler. Selecting a detected Java runtime now uses a closure-bound event listener.
- [x] Home page instance names/IDs, account names/UUIDs, Minecraft version metadata, loader labels, memory values, and server showcase rows now use DOM properties and `textContent`.
- [ ] The remaining Mods page selector and keybind values still need review, along with a repository-wide scan for any other dynamic HTML sinks.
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


### Follow-up remediation — 2026-12-12

- [~] Bound Mojang asset downloads on the follow-up branch: validate manifest SHA-1 and sizes, cap concurrent and per-file work, use timeouts and status checks, stream to unique temporary files, verify size/hash, then replace the cache file. PR #18 contains this in the consolidated remediation branch.
- [~] Release publishing now requires manual dispatch from master, verifies the selected tag is already reachable from master, uses a protected `production-release` environment, limits the release token to the final publishing step, runs npm/Rust audit gates, selects exactly one expected installer, and publishes SHA-256.
- [ ] Dependency advisories remain unresolved until the audit commands pass on the combined branch. CI/runtime checks and Windows release dry run remain required.


### Consolidated security remediation — 2026-12-12

- [~] The consolidated branch now includes the previously parallel toast-XSS, OS credential-store migration, and atomic config-write changes alongside the earlier security fixes.
- [~] Authentication tokens are excluded from config serialization and migrated from legacy JSON into the OS credential store. Migration and Windows Credential Manager behavior still require Windows runtime tests.
- [~] Config path resolution no longer falls back to the current working directory. Config writes use a same-directory temporary file, flush/sync, and platform-specific replacement (MoveFileExW on Windows).
- [~] Toast messages render as text rather than HTML.
- [ ] The remaining dependency audit, capability/command authorization review, adversarial tests, and Windows runtime verification are still open. Source review alone is not a security sign-off.
- [ ] PR #18 is the consolidated review target. Its complete CI/build/test validation has not run yet.


### Tauri IPC authorization hardening — 2026-12-12

- [~] Added a single `main` capability with only core APIs, the file-dialog open permission, and the explicit application-command permission set.
- [~] Added an application command manifest allow-list. New Rust commands are not exposed automatically; they must be deliberately added to the allow-list and permission file.
- [~] Removed unused shell, filesystem, and notification plugin registration from the runtime builder. The frontend only declares and uses the dialog plugin.
- [~] Disabled the global `window.__TAURI__` injection. The frontend uses imported Tauri APIs.
- [ ] Generated ACL schema, production WebView invocation behavior, and plugin permission behavior still require a Windows build and adversarial tests.


### Release provenance — 2026-12-12

- [~] The protected release workflow now creates a GitHub artifact attestation for the exact Windows installer, verifies the attestation before publishing, and includes the attestation bundle with the installer and SHA-256 file.
- [ ] Attestation generation and verification have not run yet. Availability depends on repository visibility/plan support and the required GitHub Actions permissions.


### Additional auth and config hardening — 2026-12-12

- [~] OAuth device-code polling now respects `expires_in`, increases the polling interval after `slow_down`, and handles pending/error responses without assuming an access token exists in error payloads.
- [~] Microsoft/Xbox/XSTS/Minecraft auth requests now use explicit timeouts and HTTP status handling.
- [x] Minecraft launch now stops when account refresh fails. It no longer attempts to launch with an expired cached token.
- [~] Config mutation commands now share a process-wide async lock. Frontend config updates no longer round-trip the entire instance list, preventing settings/cosmetics saves from overwriting concurrent instance edits.
- [ ] OAuth task cancellation when the login modal closes is still outstanding. Runtime auth and account migration tests remain required.


### OAuth cancellation and API client hardening — 2026-12-12

- [~] Added a backend cancellation command for the active device-code task. Closing the sign-in modal now aborts polling; duplicate auth modals are blocked and selectors are scoped to the modal.
- [~] Modrinth search/version clients now use explicit connect/total timeouts and reject non-success HTTP responses before parsing.
- [~] Version manifest retrieval now rejects non-success HTTP responses. The Tauri bundle config has one explicit NSIS target entry instead of duplicate keys.
- [ ] Verify OAuth cancellation races, all endpoint error payloads, and Tauri capability generation in Windows CI.


### Modrinth API hardening — 2026-12-12

- [~] Search inputs, Minecraft versions, loaders, project IDs, and pagination offsets are validated before API requests.
- [~] Modrinth API requests use URL query-pair encoding, bounded JSON responses, HTTPS host checks, status validation, no redirects, and request timeouts.
- [~] Mod downloads are limited to the approved HTTPS CDN, bounded to 200 MiB, streamed to a unique temporary file, and SHA-1 verified before cache replacement.
- [ ] Rust tests and live Modrinth API compatibility tests remain unexecuted.


### Remaining network and process bounds — 2026-12-12

- [~] The Mojang version manifest request now disables redirects, checks the approved origin and HTTP status, uses connect/total timeouts, and caps the streamed JSON body at 8 MiB.
- [~] Java PATH and installed-runtime probes now have five-second timeouts and require successful process exit before parsing a version.
- [ ] These limits still require the Windows CI build and runtime tests. The dependency audit report remains pending owner approval of the GitHub Actions run.


### Launcher download integrity follow-up — 2026-12-12

- [~] Launcher HTTP clients now restrict redirects to the explicit Minecraft/Fabric/Maven download host allow-list. This prevents a trusted manifest URL from redirecting requests to arbitrary local or private-network destinations.
- [x] Required library download failures now stop launch instead of returning a classpath containing missing JARs.
- [~] Vanilla/Fabric version metadata requests now check HTTP status before parsing or caching responses. Cache hash validation and runtime network-fault tests remain outstanding.


### Consolidated review status — 2026-12-12

- Consolidated review target: PR #19, `security/complete-remediation-stack`.
- The branch includes the OS credential migration, auth/WebView redaction, OAuth expiry/cancellation, config locking/atomic writes, XSS mitigations, CSP/capability restrictions, bounded downloads, library-path validation, Java download integrity, and release workflow hardening.
- The latest observed Windows CI attempt was cancelled after the branch moved. TypeScript, Rust formatting/lint/tests, and installer build did not complete in that run. npm audit completed successfully; cargo-audit did not run.
- No clean Windows install, Microsoft login, Minecraft launch, production WebView ACL test, or release dry run has been completed.
- Keep PR #19 in draft until a full CI run and the Windows runtime checks pass. The security audit is not signed off yet.


### Frontend-writable configuration validation — 2026-12-12

- [~] Instance creation, update, and launch now validate UUIDs, names, versions, loader versions, memory limits, JVM argument size, keybind identifiers, and custom JAR paths. Instance count and duplicate IDs are bounded.
- [~] Settings/cosmetics updates validate Java paths, cape account IDs and HTTPS sources, theme values, and Discord application ID format. Account records and instance records remain excluded from the frontend-writable DTO.
- [~] Instance mutations use the shared config lock and validate existing config before changing it. Atomic config replacement remains in place.
- [x] Unused Tauri shell, filesystem, and notification plugins are no longer registered or direct dependencies. The main capability remains limited to core APIs, dialog open, and the explicit app-command allow-list.
- [ ] Custom game directories still allow any absolute path. Windows drive/UNC/symlink tests and a product decision about restricting user-selected directories remain open.


### Follow-up security fixes — 2026-12-12

- [x] Corrected the Microsoft refresh-token response handling so HTTP status is read from the actual response before JSON parsing.
- [x] Launcher now refuses to continue with an expired cached Minecraft token when refresh fails. Successful refreshes update the latest config under the shared mutation lock.
- [x] Instance create, update, and delete commands now acquire the shared config mutation lock.
- [x] Credential migration now reads any missing access/refresh token from the OS store after writing legacy values, supporting partially migrated accounts.
- [x] Microsoft device verification URLs are restricted to the exact HTTPS `https://microsoft.com/devicelogin` endpoint before opening the system browser.
- [x] Discord IPC keep-alive now parses complete frames on a dedicated reader task and responds to PING with PONG. It no longer consumes arbitrary partial frame bytes into a throwaway buffer.
- [~] These changes have source-level review and targeted unit tests added where practical. The consolidated branch has not yet passed Rust fmt/clippy/tests, Windows CI, dependency audits, or runtime verification.
