# Perch Client roadmap

Open work for the 1.1.0-rc.1 development branch. Remove an item once its scope is complete. Keep unfinished verification here even when the code exists. See [HUD Studio](HUD-STUDIO.md) for controls and [README](README.md) for build instructions.

## Single candidate

All work ships together as 1.1.0-rc.1. Use START-HERE.txt and the local test checklist for this build. Keep the public site offline. No further beta milestones are planned.

## Release checks

- [ ] Verify WinGet provisioning on clean Windows and with an older JDK installed. Test automatic RAM sizing and fresh custom game folders. Backups and recovery still require managed profiles.
- [ ] Test manual settings transfer between two PCs. Confirm rollback and preserve worlds and account data. Background sync remains out of scope for this build.
- [ ] Compare shader-on and shader-off captures separately. Test bold HUD labels, gradients and reduced minimap sampling during frame pressure.

- [ ] Verify signed updates on Windows with a real certificate, including a signed earlier setup, incorrect signer, tampered asset, network interruption, rejection of older unsigned betas and rollback with profile backups.
- [ ] Test adaptive distance and chunk rebuilds with and without Sodium. Capture FPS, 1% lows, P99 and memory on matching routes in vanilla, Sodium, Lunar, Feather and Perch. Test world changes and extended play. Do not claim gains from synthetic samples.
- [ ] Test warm-cache launches with a valid existing account during a network outage. Confirm missing files and expired credentials require connectivity.
- [ ] Verify the Replay Mod discovery and folder shortcut with a compatible installation. Native recording controls, background chunk scheduling, full German translation and complete manual-JAR dependency detection remain open.

- [ ] Verify archive recovery, backups, duplicate-with-worlds and disk-full behavior in the packaged Windows app. Restore a disposable save and compare its files. Check migration from prior Blossom and Perch installations.
- [ ] Check the multiplayer mask with imported layouts and LAN mode changes. Verify F5, remapping, detached view, world changes and brightness restoration with the actual game. Review additional restrictions for each server.
- [ ] Keep the website offline. Before public distribution, review third-party licenses and establish a private support route without publishing personal details.

## Follow-up improvements

- [ ] Test mods-only pack round trips, standard-folder save imports, playtime and shared download limits on Windows. Remaining scope includes pack overrides, custom source directories, per-file download controls and automated retesting of suspect mods.
- [ ] Check HUD group resizing and distribution at multiple UI scales. Verify localized settings, keyboard focus and layout-code imports on Windows. Validate privacy controls and diagnostics against real crash fixtures.


- [ ] Verify pack toggles, settings recovery, interrupted repairs, file checks, power status and benchmark history on Windows. Test a non-NTFS game volume.
- [ ] Compare CPU and GPU pressure with an independent capture before changing quality by bottleneck. Measure scoreboard, coordinate, input, texture and minimap costs before changing remaining refresh rates. Check sign and cosmetic rendering with overlapping culling mods.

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
- [ ] Verify protected release permissions, hashes and artifact attestations against the exact installer. Test clean installation, upgrades, uninstall, rollback and a private installer handoff with the website offline.

## Launcher and distribution

- [ ] Test resume during network loss and range fallback against live download hosts. Separate library and version resolution and handle legacy native classifiers before expanding older game support.
- [ ] Capture bounded, redacted startup diagnostics including stderr.
- [ ] Import metadata for existing unmanaged JARs without taking ownership of manual files.
- [ ] Verify optional outer-installer signing on Windows. Add signed update manifests, staged installs and rollback with a trusted key before enabling automatic updates.
- [ ] Review overlapping pull requests. Decide on bootstrap ownership, custom game directory restrictions, other operating systems and cosmetics hosting.
- [ ] Compare the remaining NoRisk features against a version-specific module list.

## HUD validation and unfinished scope

See [HUD Studio](HUD-STUDIO.md), the [library index](HUD-LIBRARY.md) and [optional integrations](integrations/README.md). Numbers are from the original research list. Only unfinished work belongs here.

- [ ] Build all thirteen Fabric targets with the compile-only voice API. Test with and without Simple Voice Chat, Hotwire, Iris and Sodium. Verify mixin hooks, live inputs and texture reloads in game.
- [ ] Compare the 20 and 21 loaded entity and chunk counts with rendered-only counters. Verify adapter discards for 179 separately from end-to-end packet loss.
- [ ] Check combat attribution, click timing and death events against known outcomes. Separate actual hit timing from click intervals. Verify armor estimates and damage per second with absorption, simultaneous combat and server corrections.
- [ ] Extend the regional overview in 100 into a pannable, persistent world map. Add world isolation for saved points and selectable destinations on the map. Validate clock, light and route behavior in custom dimensions.
- [ ] Expand 143 beyond the net inventory count to item-by-item changes. Improve 156 from a container summary to a slot preview. Validate placement, mining, drop and pickup counters on corrected actions.
- [ ] Verify keyboard layouts, translated key labels, movement samples and context hiding. The compact keyboard view currently focuses on main keys. Check native layer anchors, chat interaction, item crosshairs, resizing, model previews and screenshots.
- [ ] Run the optional media, Discord, channel, OBS and hardware adapters on Windows. Verify expired credentials, absent sensors, feed cleanup and no credential exposure. Discord notifications currently cover bot-visible mentions only.
- [ ] Test all sidebar patterns with real server formats and languages. Extend 246–265 beyond matching English lines where permitted, especially persistent match history, win rates, statistics and timer continuity. Keep unavailable readings hidden.
- [ ] Benchmark dense layouts against the previous build with the same world, camera and settings. Publish measurements for both refresh modes, graph-heavy layouts, maps, custom fonts, singleplayer polling and external feeds.
