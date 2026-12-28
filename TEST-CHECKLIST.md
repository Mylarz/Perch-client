# Perch 1.1.0 local acceptance checklist

Record the build checksum, OS, CPU, GPU, driver, RAM, Java and Minecraft version. Use a separate Windows test account and a disposable copy of a world. Keep personal details and raw logs private.

## Windows

- [ ] Run Setup-Build-Tools.cmd on a clean Windows x64 machine. Test declining first, then installing. Reopen Build-Perch.cmd and record tool versions.
- [ ] Create a fresh profile in a custom folder with spaces. Confirm a unique subfolder appears and sibling files remain untouched. Use the default location for managed recovery and automatic backups.
- [ ] Toggle automatic RAM sizing. Compare the effective heap on small and large mod lists and check the half-system-memory limit. Switch back to manual.
- [ ] Export profile settings and sync to another PC with matching loader and version. Check mismatched versions are refused and accounts, saves, paths and custom mods stay unchanged.
- [ ] Trigger a failed test session and verify the diagnosis uses a new log. Repeat with only a stale log.
- [ ] Compare F8 runs with the same shader, resolution and route. Check minimap updates and gradient readability under load. Repeat without shaders in a separate group.

- [ ] Check the installer hash against its adjacent checksum. Test setup, first launch, relaunch, upgrade and uninstall. Verify saves stay intact.
- [ ] Test an interrupted install, an unavailable destination and a folder with spaces.
- [ ] Check sign-in, cancellation, ownership, account switching, refresh and sign-out. Confirm clipboard denial leaves manual code entry available.
- [ ] Launch vanilla and Fabric, then try a network outage on a warmed profile with valid credentials. Check recovery after connectivity returns.
- [ ] Pause queued asset downloads, then resume. Interrupt one transfer. Confirm a subsequent launch verifies the file.
- [ ] Close the game and replace a managed mod. Confirm world backup, restore as a separate profile and compare saved world files.
- [ ] Try recovery launch in the main menu. Confirm managed mods return on normal launch. Avoid loading modded saves with missing content.
- [ ] Check keyboard focus, screen scaling, German settings, reduced motion and screenshot editing. Verify clipboard copies leave original PNGs unchanged.
- [ ] Test signed downloads only with a real certificate. Check wrong signer, bad digest and return to a signed earlier release. No current beta is a supported rollback target.

## In-game

- [ ] Test HUD entrance, economy mode, layout code round trip, undo and server-specific profiles. Confirm multiplayer limits after changing worlds.
- [ ] Check all four waypoint groups in two saves. Test loading a previous eight-slot file on a copy.
- [ ] Test compatible mod combinations with and without Sodium and Iris. Check server rules before connecting.

## Performance

Use the same scene, view, route, display resolution, graphics settings, game version, resource packs, power mode and frame cap. Warm up each variant, repeat three times and record medians. F8 suspends adaptive distance. Use the same external capture tool for adaptive on/off tests and comparisons across clients.

| Variant | Avg FPS | 1% low | P99 ms | Stalls >50 ms | Peak RAM | Startup s |
| --- | --- | --- | --- | --- | --- | --- |
| Vanilla | | | | | | |
| Sodium | | | | | | |
| Perch | | | | | | |
| Perch + Sodium | | | | | | |
| Perch + adaptive | | | | | | |
| Lunar | | | | | | |
| Feather | | | | | | |

For two groups of three compatible captures run the following from the source directory.

    node scripts/compare-runs.mjs base1.csv base2.csv base3.csv -- test1.csv test2.csv test3.csv

Exit 0 means no flags, 1 means a regression was flagged, and 2 means invalid input. Record the scene and investigate differences before drawing conclusions.
