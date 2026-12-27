# Perch Client roadmap

Open work for the 1.0.5 development branch. Remove an item once its scope is complete. Keep unfinished verification here even when the code exists. See [HUD Studio](HUD-STUDIO.md) for controls and [README](README.md) for build instructions.

## Release checks

- [ ] Verify device-code copy before browser focus in Windows WebView2 with clipboard access allowed and denied. Test cancel and retry with a real Microsoft account.
- [ ] Verify WebView2 suspension and tray restore while playing. Test two early exits, recovery, restoration of the last successful profile and managed mod rollback.
- [ ] Check 26.3 and 26.4 SDL key mappings, mouse buttons and custom layouts in game. Check texture reload, capes, the map and HUD extraction on 26.4 and 26.4.1 using Fabric Loader 0.20.0 or newer.
- [ ] Measure startup, chunk events, GPU time and heap across multiple sessions. Verify new optional mods individually before recommending combinations.

- [ ] Verify F8 timing and CSVs against an independent recorder on Windows. Capture three matched runs in each of seven scenes for Vanilla, Fabric with Sodium, three Perch configurations, Lunar, Badlion and Fabulously Optimized.
- [ ] Test Vulkan fallback on 26.2 through 26.4.1 with supported drivers, shaders and resource packs. Verify adaptive capes, ambient particles, HUD model quality and recovery on every Fabric target.
- [ ] Profile name tags and armor stands in crowded scenes before adding renderer changes. Track retained heap across repeated world switches and investigate sustained growth.

- [ ] Measure frame times in the same world with the map moving, hidden and stationary. Compare dense HUD edits with Sodium on and off.
- [ ] Test simultaneous mod downloads on Windows. Interrupt one transfer, retry with a warm cache and verify the profile stays unchanged until every file passes verification.

- [ ] On a clean Windows account, test the approved Microsoft application through Minecraft ownership checks, launch, token refresh, cancellation, account switching and credential migration.
- [ ] Test Java selection and provisioning on fresh and offline profiles. Cover interrupted downloads, corrupt caches, failed servers and recovery without losing existing files.
- [ ] Run the frontend, Rust and Fabric suites on the release commit. Review current dependency advisories, generated permissions, production WebView behavior, sensitive log output and custom directory handling on Windows.
- [ ] Verify manual JAR upgrades, dependency conflicts, disabled mods and version changes with real profiles. Check Hotwire absent, declined, approved and outdated. Keep it player-installed and unmodified.
- [ ] Build and launch all thirteen supported Fabric targets. Publish the tested version matrix with matching artifacts. Check capes, keybinds, custom fonts, F1, respawn, reconnect, dimension changes, GUI scale, saved layouts and optional Sodium support.
- [ ] Measure cold and warm starts, RAM, median and P99 frame times and 1% lows. Follow the [repeatable HUD test](HUD-STUDIO.md#performance-checks-for-release-builds) and include the Plus tab, both refresh modes and the editor itself.
- [ ] Review remaining third-party notices and distribution permissions. Supply verified publisher details, public contact and imprint before public release.
- [ ] Verify protected release permissions, hashes and artifact attestations against the exact installer. Test clean installation, upgrades, uninstall, rollback and the website's latest installer link.

## Launcher and distribution

- [ ] Resume partial downloads with integrity checks. Separate library and version resolution and handle legacy native classifiers before expanding older game support.
- [ ] Capture bounded, redacted startup diagnostics including stderr.
- [ ] Import metadata for existing unmanaged JARs without taking ownership of manual files.
- [ ] Add installer signing and a signed updater with rollback.
- [ ] Review overlapping pull requests. Decide on bootstrap ownership, custom game directory restrictions, other operating systems and cosmetics hosting.
- [ ] Compare the remaining NoRisk features against a version-specific module list.

## HUD validation and unfinished scope

See [HUD Studio](HUD-STUDIO.md), the [library index](HUD-LIBRARY.md) and [optional integrations](integrations/README.md). Numbers are from the original research list. Only unfinished work belongs here.

- [ ] Build all ten Fabric targets with the compile-only voice API. Test with and without Simple Voice Chat, Hotwire, Iris and Sodium. Verify mixin hooks, live inputs and texture reloads in game.
- [ ] Compare the 20 and 21 loaded entity and chunk counts with rendered-only counters. Verify adapter discards for 179 separately from end-to-end packet loss.
- [ ] Check combat attribution, click timing and death events against known outcomes. Separate actual hit timing from click intervals. Verify armor estimates and damage per second with absorption, simultaneous combat and server corrections.
- [ ] Extend the regional overview in 100 into a pannable, persistent world map. Add world isolation for saved points and selectable destinations on the map. Validate clock, light and route behavior in custom dimensions.
- [ ] Expand 143 beyond the net inventory count to item-by-item changes. Improve 156 from a container summary to a slot preview. Validate placement, mining, drop and pickup counters on corrected actions.
- [ ] Verify keyboard layouts, translated key labels, movement samples and context hiding. The compact keyboard view currently focuses on main keys. Check native layer anchors, chat interaction, item crosshairs, resizing, model previews and screenshots.
- [ ] Run the optional media, Discord, channel, OBS and hardware adapters on Windows. Verify expired credentials, absent sensors, feed cleanup and no credential exposure. Discord notifications currently cover bot-visible mentions only.
- [ ] Test all sidebar patterns with real server formats and languages. Extend 246–265 beyond matching English lines where permitted, especially persistent match history, win rates, statistics and timer continuity. Keep unavailable readings hidden.
- [ ] Benchmark dense layouts against the previous build with the same world, camera and settings. Publish measurements for both refresh modes, graph-heavy layouts, maps, custom fonts, singleplayer polling and external feeds.
