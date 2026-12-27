# Perch Client

Perch is an independent Windows launcher for Minecraft Java Edition. The bundled HUD targets Fabric 1.21.6 through 1.21.11 with Java 21 and Fabric 26.1, 26.1.1, 26.1.2 and 26.2 with Java 25. Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft. Published by the PerchClient project. [Project contact](https://perchclient.github.io/contact/).

## Microsoft sign-in

Open the account menu and select Generate Login Code. Enter the code on the Microsoft page opened by Perch. Only use codes you generated yourself. Perch uses its own public application ID. No manual app setup or client secret is needed by players.

The production-release workflow requires PERCH_MS_CLIENT_ID for the approved app. Changing the ID requires signing in again. Microsoft device-code issuance and Minecraft service access are separate checks.

## Play and customize

1. Sign in with an account that has Minecraft Java Edition access.
2. Select Create profile or open Profiles. Choose Fabric and Minecraft 1.21.6 through 1.21.11, 26.1, 26.1.1, 26.1.2 or 26.2 to use the bundled HUD. Other versions do not receive the Perch mod. Forge is unsupported.
3. Press Play. In a world, press Right Shift or your configured menu binding.
4. Open More HUD widgets to turn on additional displays. Open Edit positions to drag them. Tab cycles through elements, arrows move the selected one, R resets its position and Esc saves. Use S for scale, G for grid snapping and H to hide the toolbar when placing widgets along the bottom edge.
5. In Mods, select a profile before installing a JAR. Browse installs the newest compatible stable release and required dependencies. Replacements and performance bundles ask for confirmation. Use Profiles > Edit > Mod versions to select a different listed build, then Save Changes. Local JARs without a Modrinth record stay unmanaged. Check update works for Modrinth installs recorded on this device. Perch applies mod changes on the next launch.

Perch downloads listed Fabric builds of approved Modrinth client mods directly from the Modrinth CDN. The launcher checks the catalog again before each download and verifies size, SHA-512 and SHA-1. This check covers catalog availability only. It grants no redistribution rights.

Duplicate copies settings and mod references into a new profile with its own directory. Worlds stay in the original directory. Perch preserves manual JARs. If a previous launcher copied a JAR with the original name into mods, move that copy to a backup outside mods before enabling its managed replacement. Disabled copies go to perch-disabled. Check local mods for duplicate dependencies before adding a Modrinth package.

## Hotwire (optional)

In Mods → Installed, choose View on Modrinth. Download the matching Fabric JAR from [the official Hotwire page](https://modrinth.com/mod/irenehotwire/versions). Keep the original file outside the instance mods folder and select it through Add JAR from disk. Restart Minecraft. If you already installed it directly in the instance mods folder, skip the import to avoid duplicates.

With the Perch HUD running, open Right Shift → Hotwire. Review Hotwire’s own opening prompt and reopen the panel after accepting. The panel shows mod and pending task counts, the active profile and settings supplied by the public API. Select a setting, cycle Next to preview a choice, then press Apply or Cancel. Use Open Hotwire for live switching and its store. Perch does not accept warnings for you. The launcher lists selected files, while Fabric confirms whether Hotwire loaded.

Keep Hotwire separate. Never bundle its classes, core or installer. Updates and any dependent mods requiring a manual Hotwire install are handled by the player. If the author changes permission, review the integration before the next release.

## Playing another release

The profile editor lists stable Minecraft releases from 1.19 onward and labels the latest release from Mojang. Choose Vanilla or Fabric. Automatic Fabric selection requires a stable loader for the chosen game version. The installer includes a separate Perch JAR and matching Fabric API for each HUD target. Perch installs one matching JAR in the profile, always named blossom-client-mod.jar. Vanilla and unlisted versions use the launcher without the HUD. Earlier releases needing native library extraction are outside this port.

Changing the game version or loader creates a separate profile by default. It keeps your controls and memory settings and starts with an empty game directory and mod list. If you reuse the existing profile, back up worlds first and check every mod for compatibility.

Perch looks for the Java major requested by the game in your configured executable, its managed JDK directory on Windows x64, then system installations. Windows x64 downloads a missing supported runtime automatically.

## In-game performance

Open Mods > Performance for a Fabric profile. The recommended selection includes Sodium, Lithium, FerriteCore, ImmediatelyFast and Entity Culling. Review and install checks stable builds and dependencies before asking for confirmation. The other options include More Culling, Better Block Entities, Dynamic FPS, Krypton, Noisium, ModernFix and experimental C2ME. Availability varies by version. Deselect unavailable items. Test world generation changes on a copy. Restart after changing mods.

Frame settings apply to the selected profile on the next launch. Custom leaves the current video settings alone. Maximum FPS, Competitive, Balanced and Quality write the displayed Minecraft video settings each launch. Switching back to Custom stops applying them but does not restore old values. The hardware suggestion uses system RAM and logical processors. Choose a preset manually where several profiles share a game directory.

The adaptive target is optional and independent of the FPS cap. Match it to a sustainable frame rate. A half-second window of missed deadlines reduces ambient particles, distant capes and map sampling in stages. Later stages substitute a skin portrait for the HUD player model. The pressure level also affects graph preparation, ping bar batching and inventory snapshots. Five healthy windows restore one stage. Combat particles, world simulation and player visibility are outside this controller. Presets separately change Minecraft's own particle and entity distance settings.

Minecraft 26.2 exposes a graphics API preference. Minecraft tries the preferred backend first. If Vulkan fails to start with a particular driver or mod, select OpenGL in the launcher and save. Leave Game default selected for the game's own choice.

### Record a benchmark

Press F8 in a focused world. Allow 15 seconds for warmup, then repeat a fixed 60-second route. Press F8 again to cancel. A menu, pause, disconnect, world change or loss of focus interrupts the run. Rebind Perch benchmark in Controls if needed.

Each run writes four CSV files under perch-benchmarks in the game directory. The summary records average FPS, 1% and 0.1% lows, P50, P99, maximum frame time, peak sampled heap, JVM collection time and requested and active graphics APIs. The frames file preserves individual intervals in nanoseconds. The heap file samples used Java memory roughly four times per second. The widgets file reports elapsed CPU time around HUD draw submissions by slot, including some instrumentation overhead. It does not measure GPU execution. The buffer holds up to 240,000 frames per run.

Open Compare benchmark runs in Mods > Performance. Select one to three summary CSVs per side or external single-column frame intervals with header frame_ms or frame_ns. Pick one file per run. Use the same recorder across clients, match all settings and choose the same scene. The launcher calculates per-metric medians locally. A negative FPS cost means the candidate was faster. Repeat with F8 separately for widget diagnostics.

Use Right Shift, More HUD widgets, More to switch on the 1% low and frame time displays. The sample window holds up to 1,024 HUD frame intervals. The 1% low value is the reciprocal of the mean of the slowest 1% of those intervals. P99 shows the 99th percentile interval in milliseconds. Samples start after 100 intervals and refresh once per second. Menus reset the window. The optional graph shows the most recent 64 frames and highlights intervals longer than 16.7 ms.

For comparisons use the same world, camera path, render distance, simulation distance, resource packs, frame limit and graphics settings. Let chunks finish loading first. Compare three runs of the same route before and after each change. These HUD intervals include game and rendering stalls. They are not independent GPU timings.

## HUD controls

- Open [HUD Studio](HUD-STUDIO.md) for placement and appearance. Library adds 180 controls across ten categories alongside the original 80 widgets. Some depend on server data or [optional integrations](integrations/README.md). Choose Style > Font > Inter for smooth Latin lettering or keep Game for resource-pack fonts and lower drawing overhead.
- Basics and More contain the optional widgets. Equipment shows hands and armor. Inventory shows the 27 storage slots. Potion timers show up to five effects. The portal readout converts Overworld and Nether coordinates, including negative positions.
- Style controls scale, panel opacity, text palette, crosshair, grid snap, mouse keys, jump indicator, scoreboard, boss bars, effect icons, titles and held-item tooltips. A custom crosshair replaces the vanilla crosshair layer including its attack indicator. Vanilla is the default.
- Unplaced widgets use available edge space. Reset a widget with R. Use the smaller scale or disable widgets if the viewport is too small. Layouts are stored per game directory in config/perch-hud.properties.
- Server name, coordinates and inventory are optional and visible to viewers when streaming. They start disabled.

## Sodium companion

In Mods → Performance, select Sodium, review the files and restart Minecraft. The Perch builds for all ten HUD targets include a separate Fabric JAR named perch-sodium.jar. Its code activates only when Fabric loads Sodium. Disabling or removing Sodium under Installed also stops the companion at the next launch. Local Sodium JARs work through the same Fabric check.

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

Use Node 24, Java 25, Gradle 9.5.1, Rust stable and the Windows Tauri toolchain. Run the following from the repository root.

```sh
npm ci
npm run build:frontend
node tests/home.cjs
node tests/mods.cjs
npm run build:mod
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run tauri -- build --target x86_64-pc-windows-msvc
```

Set PERCH_MS_CLIENT_ID at build time to the public application ID for Perch. The production workflow requires this variable on the production-release environment. The existing development fallback is unsuitable for distribution. Keep credentials and release tokens out of the repo.

## Publish from Windows without Actions

Use a clean checkout of the intended release branch on Windows x64. Install the development tools above, Git and GitHub CLI. Sign in with gh auth login using an account with write access to Mylarz/blossom-client-releases. Verify the Perch application ID before distribution. The local build uses the public Perch ID in the authentication module unless PERCH_MS_CLIENT_ID is set.

Run `npm run publish:windows` from the repository root. This command publishes publicly. It installs locked dependencies, tests the launcher, builds the custom installer, checks for the editor in every bundled JAR and verifies the uploaded installer and checksum against GitHub’s SHA-256 digests before publishing the draft. It uses no Actions runner. Local releases are unsigned and do not have Actions provenance.

The website reads the latest published stable release from Mylarz/blossom-client-releases. Use a new numeric version in src-tauri/tauri.conf.json for each release. If verification fails, inspect the draft. The command never overwrites an existing release. The site falls back to the bundled 1.0.4 beta if the latest release is missing, invalid or unreachable.

## Test status

See [ROADMAP.md](ROADMAP.md) for open checks. A successful build alone does not establish Microsoft sign-in, Minecraft compatibility or frame-rate improvements.

## Distribution review

The MIT license in mod/LICENSE applies to the Fabric mod and the separately nested Perch Sodium companion. It does not license the entire launcher or grant rights to third-party content. Fabric API keeps its own license. Hotwire stays outside the installer. Preserve the author's API-only permission and check for changes before releases.

For a Windows build, run `npm ci` and `node scripts/notices.cjs` ahead of publication. Inspect src-tauri/resources/THIRD-PARTY-NOTICES.txt and any packages flagged on the console. The generator collects installed production npm packages, the resolved Windows Cargo graph, source locations and available notices. It is an inventory, not legal clearance. Check missing texts, copyright notices, source obligations, toolchain and installer components separately. The Tauri build regenerates the file. The installer verifies the installed copy.

Before public release, confirm the legal operator, a working non-public contact channel, applicable privacy grounds, asset provenance and permission to use the name and marks. Do not put personal information into a public issue. Verify the approved Java services registration against the app ID used for the build. API access does not imply endorsement. Test sign-in with a licensed account and check the package on a clean Windows PC.
