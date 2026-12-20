# Perch Setup

Run `npm run release` on Windows x64. The desktop setup uses the .NET Framework 4.8 runtime supplied with current Windows 10 and 11. Build the client first when using the standalone packaging script. Run `node scripts/build-installer.cjs --check-ui` to compile and exercise the WPF screens without installing anything.

The package embeds the Tauri current-user installer. It runs that payload silently after confirmation and verifies the launcher and bundled JARs before offering to open Perch. Windows handles removal through Installed apps. The progress bar shows activity during each stage, without estimated percentages.

Use `/S` for unattended installs. An optional final `/D=C:\path with spaces` selects the destination. Setup accepts an empty local folder or an existing Perch installation. Close Perch before updating. An error after installation requires a retry or removal from Installed apps. The wrapper does not implement rollback.
