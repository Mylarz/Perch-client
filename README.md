# Perch Client

Perch is an independent Windows launcher for Minecraft Java Edition. The bundled HUD targets Fabric 26.1.2 with Java 25. This project is unaffiliated with Mojang or Microsoft.

## Play and customize

1. Sign in with an account that has Minecraft Java Edition access.
2. Select Create profile or open Profiles. Choose Fabric and Minecraft 26.1.2 to use the bundled HUD. Other versions do not receive the Perch mod. Forge is unsupported.
3. Press Play. In a world, press Right Shift or your configured menu binding.
4. Open More HUD widgets to turn on additional displays. Open Edit positions to drag them. Tab cycles through elements, arrows move the selected one, R resets its position and Esc saves.
5. In Mods, select a profile before installing a JAR. Required dependencies appear in a confirmation prompt. Check update works for Modrinth installs recorded on this device. Perch applies mod changes on the next launch.

Duplicate copies settings and mod references into a new profile with its own directory. Worlds stay in the original directory. Perch preserves manual JARs. If a previous launcher copied a JAR with the original name into mods, move that copy to a backup outside mods before enabling its managed replacement. Disabled copies go to perch-disabled. Check local mods for duplicate dependencies before adding a Modrinth package.

## Development

Use Node 24, Java 25, Gradle 9.4.1, Rust stable and the Windows Tauri toolchain. Run the following from the repository root.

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

## Test status

See [ROADMAP.md](ROADMAP.md) for open checks. A successful build alone does not establish Microsoft sign-in, Minecraft compatibility or frame-rate improvements.
