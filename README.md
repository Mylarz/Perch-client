# Perch Client

Perch is an independent Windows launcher for Minecraft Java Edition. The bundled HUD targets Fabric 1.21.6 through 1.21.11 with Java 21 and Fabric 26.1, 26.1.1, 26.1.2, 26.2, 26.3, 26.4 and 26.4.1 with Java 25. The 26.4 builds require Fabric Loader 0.20.0 or later. Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft. Published by the PerchClient project.

This development build uses Windows version 1.1.0 and prerelease tag v1.1.0-rc.1. The website stays offline. The launcher includes local privacy information in Settings. Public issue reports are visible to everyone. Never post credentials, raw logs or personal information.

## Building the complete candidate

For missing prerequisites, run Setup-Build-Tools.cmd first and review the WinGet results. Use Build-Perch.cmd in a fresh extracted folder on Windows x64. See START-HERE.txt. No earlier patch, account token, custom website or GitHub Actions run is required. The unpacked application keeps user data in the standard Windows profile. The release installer and unpacked application use the same local game data.

## Candidate controls

Installed mods offers a compatibility copy when saved mod metadata indicates a conflict. The copy keeps compatible entries in profile order and disables conflicting entries and known dependents. It leaves the original profile and worlds untouched. Check manual JARs separately.

The default layout matches the launcher before the 1.1.0 merge. Enable Settings → Appearance → Extra launcher controls for Recovery launch, queue controls, profile tools and search fields. Ctrl+K works in either layout. A paused queue always shows Resume.

Recovery launch skips managed custom mods, custom Java flags and forced video presets for one launch. Manual mods in the game folder remain. Avoid opening a modded world with missing mods. The next normal launch resynchronizes the configured mods. Backups also run before replacing managed mod paths or changing loader versions. Check available disk space first.

Pause queue holds new Minecraft library and asset work until resumed. Active transfers finish. Profile tools list the last 30 sessions, show local screenshots and copy cropped and brightness-adjusted versions to the clipboard. The original PNG stays untouched. The waypoint panel now has four groups of eight slots. Nearest searches the selected group. Economy mode skips the HUD entrance transition.

## Performance controls

In Mods, choose a frame target and optionally enable adaptive render distance. Sustained pressure reduces effective view distance in two-chunk steps, down to six chunks or your lower setting. Recovery proceeds in single chunks. Simulation distance stays unchanged. F8 resets and suspends the cap to keep runs comparable.

Run F8 three times from the same view at matching settings. Analyze F8 history previews a sustainable target from average FPS, one-percent lows and P99. Save to apply it. After a successful session, Perch checks for regressions against three matching samples from the previous recorded release when available, otherwise the preceding comparable runs. The heap trend warning is a signal to investigate memory pressure. It does not establish a leak.

HUD Studio > Layouts > Share layout copies or loads a compressed Perch code. Use Undo to reverse the edit. The waypoint panel accepts clipboard names and selects the nearest point in your dimension. Local mod warnings use newly saved managed receipts. The Replay Mod shortcut searches compatible listings. Recording requires a separate compatible mod. Tools opens the profile recording folder.

After two early crashes, retry a known successful preset with profiling and adaptive distance disabled or try conservative settings. Pack and mod files stay in place. A preset writes game settings. Reusing verified cached files during an outage still requires a valid signed-in session, local Java, complete game files and a previous online run with this build. Missing content, expired credentials and network-dependent mods still require connectivity.

Signed updates are opt-in. The launcher checks GitHub at most once daily on startup when enabled. Manual checks in Settings also offer a previous release. Downloads require a build with a pinned Windows signing certificate, a matching SHA-256 release digest, a valid Windows signature and matching installer identity. Installation always requires opening the verified setup yourself. Older unsigned installers and versions without matching product metadata are ineligible. Keep a separate backup before upgrading. The source patch undo script only reverses local code changes.

### Other controls

Press Ctrl+K for page search, English or German navigation, recent notifications and local server shortcuts. Select an address to copy it. Pins appear first, followed by recently copied addresses. Perch stores these addresses locally until removed. Notifications last for the current session.

Profiles scans standard Windows Minecraft and Prism folders on request. Close the source game and check the version before opening imported worlds. Only saves move into the new copy. Accounts, mods, options and Java arguments stay behind. Tools also restores a Perch backup to a separate profile. Older backup folders remain on the same drive.

Mods accepts Fabric mods-only .mrpack files with 1 to 24 managed Modrinth projects. Check the requested loader version. Overrides, bundled files and incomplete dependencies require manual review. Troubleshooting splits managed mods into groups for manual retesting. Keep independent backups. Perch refuses to replace an unrecognized bundled JAR. Move the conflicting file aside after inspecting it.

In HUD Studio, use X or V to distribute three or more selected widgets. L cycles supported widget layers, T changes refresh rate on supported labels and I shows timing information. Waypoints now use separate storage for each world or server. Older shared waypoint files stay untouched.

Use the same scene, view and settings for renderer comparisons. GPU busy and CPU wait hints are estimates. Check frame caps and VSync before attributing a slowdown to hardware. Use F8 to collect local measurements.

## Microsoft sign-in

Open the account menu and select Generate Login Code. Perch tries to copy the short sign-in code before opening Microsoft in your browser. Press Ctrl+V there. If clipboard access fails, use Copy code or select the code manually. Only use codes you generated yourself. Perch uses its own public application ID. No manual app setup or client secret is needed by players.

The production-release workflow requires PERCH_MS_CLIENT_ID for the approved app. Changing the ID requires signing in again. Microsoft device-code issuance and Minecraft service access are separate checks.

## Play and customize

1. Sign in with an account that has Minecraft Java Edition access.
2. Select Create profile or open Profiles. Choose Fabric and Minecraft 1.21.6 through 1.21.11, 26.1, 26.1.1, 26.1.2, 26.2, 26.3, 26.4 or 26.4.1 to use the bundled HUD. Other versions do not receive the Perch mod. Forge is unsupported.
3. Press Play. In a world, press Right Shift or your configured menu binding.
4. Open More HUD widgets to turn on additional displays. Open Edit positions to drag them. Tab cycles through elements, arrows move the selected one, R resets its position and Esc saves. Use S for scale, G for grid snapping and H to hide the toolbar when placing widgets along the bottom edge.
5. In Mods, select a profile before installing a JAR. Browse installs the newest compatible stable release and required dependencies. Replacements and performance bundles ask for confirmation. Use Profiles > Edit > Mod versions to select a different listed build, then Save Changes. Local JARs without a Modrinth record stay unmanaged. Check update works for Modrinth installs recorded on this device. Perch applies mod changes on the next launch.

Perch downloads listed Fabric builds of approved Modrinth client mods directly from the Modrinth CDN. The launcher checks the catalog again before each download and verifies size, SHA-512 and SHA-1. This check covers catalog availability only. It grants no redistribution rights.

Duplicate copies settings and mod references into a new profile with its own directory. For launcher-managed folders, choose whether to include a separate copy of all worlds. The original stays in place. Perch preserves manual JARs. If a previous launcher copied a JAR with the original name into mods, move that copy to a backup outside mods before enabling its managed replacement. Disabled copies go to perch-disabled. Check local mods for duplicate dependencies before adding a Modrinth package.

## Hotwire (optional)

In Mods → Installed, choose View on Modrinth. Download the matching Fabric JAR from [the official Hotwire page](https://modrinth.com/mod/irenehotwire/versions). Keep the original file outside the instance mods folder and select it through Add JAR from disk. Restart Minecraft. If you already installed it directly in the instance mods folder, skip the import to avoid duplicates.

With the Perch HUD running, open Right Shift → Hotwire. Review Hotwire’s own opening prompt and reopen the panel after accepting. The panel shows mod and pending task counts, the active profile and settings supplied by the public API. Select a setting, cycle Next to preview a choice, then press Apply or Cancel. Use Open Hotwire for live switching and its store. Perch does not accept warnings for you. The launcher lists selected files, while Fabric confirms whether Hotwire loaded.

Keep Hotwire separate. Never bundle its classes, core or installer. Updates and any dependent mods requiring a manual Hotwire install are handled by the player. If the author changes permission, review the integration before the next release.

## Playing another release

The profile editor lists stable Minecraft releases from 1.19 onward and labels the latest release from Mojang. Choose Vanilla or Fabric. Automatic Fabric selection requires a stable loader for the chosen game version. The installer includes a separate Perch JAR and matching Fabric API for each HUD target. Perch installs one matching JAR in the profile, always named perch-client-mod.jar. Vanilla and unlisted versions use the launcher without the HUD. Earlier releases needing native library extraction are outside this port.

Changing the game version or loader creates a separate profile by default. It keeps your controls and memory settings and starts with an empty game directory and mod list. If you reuse the existing profile, back up worlds first and check every mod for compatibility.

Perch looks for the Java major requested by the game in your configured executable, its managed JDK directory on Windows x64, then system installations. Windows x64 downloads a missing supported runtime automatically.

## In-game performance

Open Mods > Performance for a Fabric profile. The recommended selection includes Sodium, Lithium, FerriteCore, ImmediatelyFast and Entity Culling. Review and install checks stable builds and dependencies before asking for confirmation. The other options include More Culling, Better Block Entities, Dynamic FPS, Krypton, Noisium, ModernFix, experimental C2ME, BadOptimizations, Sodium Extra, FastQuit, Exordium, Particle Core and spark. Availability varies by version. Deselect unavailable items. Test world generation changes on a copy. Restart after changing mods.

Frame settings apply to the selected profile on the next launch. Custom leaves the current video settings alone. Maximum FPS, Competitive, Balanced, Quality, Survival, Exploration, Megabase, Creative, Shaders, Laptop and Low-end write Minecraft video settings each launch. Shaders adjusts video settings only. Switching back to Custom stops applying them but does not restore old values. The hardware suggestion uses system RAM and logical processors. Choose a preset manually where several profiles share a game directory.

The optional adaptive target respects the Minecraft frame limit and monitor refresh rate with VSync. It also reacts to repeated long frames across consecutive sampling windows. Match it to a sustainable frame rate. A half-second window of missed deadlines reduces ambient particles, distant capes and map sampling in stages. Later stages substitute a skin portrait for the HUD player model. The pressure level also affects graph preparation, ping bar batching and inventory snapshots. Five healthy windows restore one stage. Combat particles, world simulation and player visibility are outside this controller. Presets separately change Minecraft's own particle and entity distance settings.

Minecraft 26.2 through 26.4.1 expose a graphics API preference. Minecraft tries the preferred backend first. If Vulkan fails to start with a particular driver or mod, select OpenGL in the launcher and save. Leave Game default selected for the game's own choice.

### Profile tools and adaptive settings

Select Tools on a launcher-managed profile. Check local files looks for missing or incomplete files. It does not grant offline access. Repair game files uses the network to check libraries, the client JAR and assets. Interrupted hash-verified downloads retain eligible partial files for retry. The final file must pass verification. Storage figures are estimates. The scan does not delete assets. Launch timings and short log hints stay local.

Close the game before disabling or restoring ZIP resource packs and shader packs. Open recent screenshots from the same panel. Export settings transfers the profile name, game version, loader choice, memory, built-in switches, bindings and performance preferences. Import and previous-settings restore create a copy without worlds, mod files, account data, custom paths or JVM arguments. Keep separate backups of saves. Previous settings reflect snapshots taken when configuration loads.

In Mods > Installed, Check dependencies queries Modrinth for enabled managed versions. It lists declared requirements and conflicts. Check manual files separately. The optional Windows battery setting requests a 60 FPS ceiling at launch when unplugged at 25% or below. Adaptive quality tracks repeated spikes and backs off ineffective reductions. HUD Studio supports a separate layout for a server, alert preferences, frame targets and widget tint opacity.

### Recovery and updates

After two unsuccessful game exits within the first two minutes of play on the same profile and game version, Perch offers conservative graphics with profiling off. This leaves installed mods active. It writes Minecraft video options. Last successful settings loads the launcher settings from the previous clean exit into the form for review. Save to apply. Custom does not restore an older options.txt file.

Installed > Check all updates reviews stable releases for enabled managed mods. Review changes before installing. Roll back retrieves a previous managed version if the project still offers it for your loader and game. It checks dependencies again. This operates per project and does not restore worlds or a whole modpack.

### Record a benchmark

Press F8 in a focused world. Allow 15 seconds for warmup, then repeat a fixed 60-second route. Press F8 again to cancel. A menu, pause, disconnect, world change or loss of focus interrupts the run. Rebind Perch benchmark in Controls if needed.

Each run writes four CSV files under perch-benchmarks in the game directory. The summary records average FPS, 1% and 0.1% lows, P50, P99, maximum frame time, peak sampled heap, JVM collection time and requested and active graphics APIs. The frames file preserves individual intervals in nanoseconds. The heap file samples used Java memory roughly four times per second. The widgets file reports elapsed CPU time around HUD draw submissions by slot, including some instrumentation overhead. It does not measure GPU execution. The buffer holds up to 240,000 frames per run.

Optional CSV + local JFR starts Java Flight Recorder during warmup. Keep traces private. Export checks the event types against an allowlist and rejects unrelated events from simultaneous recordings. Stack traces and thread names remain sensitive. Only compare matching capture modes. The summary includes P95, frames over 50 ms, effective target, peak adaptation level, loaded chunk events and JVM uptime at client startup. First chunk time measures elapsed time to the first observed load during recording. It is not generation time. The heap CSV includes process CPU nanoseconds and the sum of last collection readings for supported heap pools. A value of -1 indicates unavailable data. Pool readings come from different collector cycles.

Open Compare benchmark runs in Mods > Performance. Select one to three summary CSVs per side or external single-column frame intervals with header frame_ms or frame_ns. Pick one file per run. Use the same recorder across clients, match all settings and choose the same scene. The launcher calculates per-metric medians locally. A negative FPS cost means the candidate was faster. Repeat with F8 separately for widget diagnostics.

Local history groups summaries by game version, graphics description, target, preset and capture mode. Use the same scene and resolution for all runs. After three runs per API the launcher compares medians. A recommendation needs a P99 improvement over 5%, average FPS within 3% or better and 1% lows within 2% or better. Preview and save changes manually. The launcher does not restart the game or run a route for you.

For PresentMon CSVs, filter to the game process. Perch reads MsBetweenPresents or FrameTime, separates processes and swap chains, and rejects ambiguous captures. GPU time and dropped frames appear when supplied. These intervals do not measure display or input latency.

Run `node scripts/compare-runs.mjs base1.csv base2.csv base3.csv -- test1.csv test2.csv test3.csv` with Node 24 to compare matched groups. Exit 1 flags over 3% average FPS loss, over 5% loss in 1% lows, over 5% P99 growth, over 100 MiB additional peak heap, over 500 ms additional startup time or two additional frames above 50 ms per minute. Exit 2 indicates invalid input. Keep scene, resolution, recorder, duration, game version and hardware fixed. These thresholds guide review and do not establish statistical significance.

Use Right Shift, More HUD widgets, More to switch on the 1% low and frame time displays. The sample window holds up to 1,024 HUD frame intervals. The 1% low value is the reciprocal of the mean of the slowest 1% of those intervals. P99 shows the 99th percentile interval in milliseconds. Samples start after 100 intervals and refresh once per second. Menus reset the window. The optional graph shows the most recent 64 frames and highlights intervals longer than 16.7 ms.

For comparisons use the same world, camera path, render distance, simulation distance, resource packs, frame limit and graphics settings. Let chunks finish loading first. Compare three runs of the same route before and after each change. These HUD intervals include game and rendering stalls. They are not independent GPU timings.

## HUD controls

- Open [HUD Studio](HUD-STUDIO.md) for placement and appearance. Library adds 180 controls across ten categories alongside the original 80 widgets. Some depend on server data or [optional integrations](integrations/README.md). Choose Style > Font > Inter for smooth Latin lettering or keep Game for resource-pack fonts and lower drawing overhead.
- Basics and More contain the optional widgets. Equipment shows hands and armor. Inventory shows the 27 storage slots. Potion timers show up to five effects. The portal readout converts Overworld and Nether coordinates, including negative positions.
- Style controls scale, panel opacity, text palette, crosshair, grid snap, mouse keys, jump indicator, scoreboard, boss bars, effect icons, titles and held-item tooltips. A custom crosshair replaces the vanilla crosshair layer including its attack indicator. Vanilla is the default.
- Unplaced widgets use available edge space. Reset a widget with R. Use the smaller scale or disable widgets if the viewport is too small. Layouts are stored per game directory in config/perch-hud.properties.
- Server name, coordinates and inventory are optional and visible to viewers when streaming. They start disabled.

## Sodium companion

In Mods → Performance, select Sodium, review the files and restart Minecraft. The Perch builds for all thirteen HUD targets include a separate Fabric JAR named perch-sodium.jar. Its code activates only when Fabric loads Sodium. Disabling or removing Sodium under Installed also stops the companion at the next launch. Local Sodium JARs work through the same Fabric check.

After sustained frames of 20 ms or longer, inventory and equipment snapshots and the frame graph refresh at 10 Hz instead of 20 Hz. The graph shows the slowest sample in each group of four. Raw frame samples, 1% lows, input, world rendering and Sodium settings stay unchanged. Normal detail returns after recovery.

To keep Sodium while bypassing the companion, create an empty file named `config/perch-sodium.off` in the profile game directory and restart. Remove it to opt back in. The bridge falls back to normal scheduling on a provider failure. A loader or renderer failure before Perch starts still requires disabling the incompatible mod.

## Tools

Open Right Shift → More HUD widgets → Tools. All eleven widgets start off. Use Edit positions to move them.

- Music displays the current title and artist from Windows media controls. It also picks up browser media if the browser reports it. Pausing playback hides the widget when nothing else plays. Enable it only if you want viewers to see the titles. The reader runs locally using Windows PowerShell while the HUD is active, with no login, audio capture or track history. Players without Windows media integration and systems with PowerShell disabled show no track.
- Stopwatch runs in real time, including menus. Start, pause, resume or reset it under Tools. Hiding it leaves the timer running. Disconnecting resets it.
- Return marker shows horizontal distance and the compass direction to a single position. Choose Mark here to set or replace it. The marker clears on a world or dimension change. It stays local and is never saved to disk.
- Free slots counts empty main inventory and hotbar slots out of 36. Held supply counts items of the same type as your main-hand item, including the offhand and ignoring enchantments and other components.
- Tool alert appears at 10% remaining durability or the final use. Low health appears at six health points or less, excluding absorption. Air supply appears below full air.
- Chunk local shows X and Z from 0 to 15. Compass shows eight directions and Minecraft yaw. Vertical speed shows signed blocks per second over four client ticks.

The displays share the existing five updates per second. Music checks for a new track in the background every 1.5 seconds. Alerts are informational and do not interrupt actions. Starting the watch or setting a marker also enables its widget.

## Development

Use Node 24, Java 25, Gradle 9.8.0, Rust stable and the Windows Tauri toolchain. Run the following from the repository root.

```sh
npm ci
npm run build:frontend
node tests/home.cjs
node tests/profile-tools.cjs
node tests/mods.cjs
npm run build:mod
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run tauri -- build --target x86_64-pc-windows-msvc
```

Set PERCH_MS_CLIENT_ID at build time to the public application ID for Perch. The production workflow requires this variable on the production-release environment. The existing development fallback is unsuitable for distribution. Keep credentials and release tokens out of the repo.

## Local Windows release candidate

From a Windows x64 checkout with the tools above, run `npm run build:windows:local`. This replaces installed npm dependencies using the lockfile, runs tests, builds the custom installer and writes a setup executable and SHA-256 file under a fresh releases/candidate-* directory. Both this command and `Build-Perch.cmd` open the freshly verified installer automatically. Close Minecraft and Perch first. Installation requires your confirmation. Set `$env:PERCH_NO_OPEN="1"` in PowerShell to skip opening setup. CI skips it automatically. The build needs network access for dependencies and does not publish. If PERCH_SIGN_THUMBPRINT is set, the outer installer is signed using a certificate in the Windows store and SignTool on PATH, timestamped and verified. Without it the installer remains unsigned. Verify any certificate identity before sharing a signed installer.

The separate `publish:windows` command uploads a public prerelease. It requires a clean checkout, the GitHub CLI and release repository write access. It refuses duplicate tags and stable versions at or above the numeric build version. It checks uploaded digests and keeps the existing stable release marked latest. Do not use it to test the build.

## Profile recovery

Archive retains up to 64 profiles in the configuration, including their original directory IDs and mod references. Restore from Archived profiles. Profiles removed by older builds without an archive entry are outside this feature. Use Pin, search and Compare profiles to inspect active profiles. Tools offers a clean profile for testing without custom mods or JVM arguments. The support report contains a fixed set of fields. Review it before copying.

Managed in-place version and loader changes first back up saves into perch-backups inside the original profile. Close all game windows, including other launchers using those saves. No saves means nothing to copy. Backups share the original drive. Keep an independent backup elsewhere. For manual recovery, use Tools to open the backup and saves folders. Copy the desired world directory containing level.dat into saves under a new name. Use the original game version to open the restored world. Never open your only copy on an older game version.

## Multiplayer limits

Perch restricts its detached camera, extra brightness, maps, reach and selected combat indicators outside private integrated worlds, including LAN hosting. Restrictions apply independently of saved layouts and do not control third-party mods. Check each server’s rules. F5 stays available for perspective. Assign a different private-world key for the camera. Delete clears a launcher binding. Brightness now uses the vanilla slider maximum and restores the previous value when leaving gameplay.

## Test status

See [ROADMAP.md](ROADMAP.md) for open checks. A successful build alone does not establish Microsoft sign-in, Minecraft compatibility or frame-rate improvements.

## Distribution review

The MIT license in mod/LICENSE applies to the Fabric mod and the separately nested Perch Sodium companion. It does not license the entire launcher or grant rights to third-party content. Fabric API keeps its own license. Hotwire stays outside the installer. Preserve the author's API-only permission and check for changes before releases.

For a Windows build, run `npm ci` and `node scripts/notices.cjs` ahead of publication. Inspect src-tauri/resources/THIRD-PARTY-NOTICES.txt and any packages flagged on the console. The generator collects installed production npm packages, the resolved Windows Cargo graph, source locations and available notices. It is an inventory, not legal clearance. Check missing texts, copyright notices, source obligations, toolchain and installer components separately. The Tauri build regenerates the file. The installer verifies the installed copy.

Before public release, confirm the legal operator, a working non-public contact channel, applicable privacy grounds, asset provenance and permission to use the name and marks. Do not put personal information into a public issue. Verify the approved Java services registration against the app ID used for the build. API access does not imply endorsement. Test sign-in with a licensed account and check the package on a clean Windows PC.
