# Blossom Client — Claude Instructions

## Working Directory

**Always edit files directly in the project root.**

- Never use worktree isolation (`isolation: "worktree"`) when spawning agents.
- Never use sub-agents or `EnterWorktree` for file edits on this project.
- All file reads, edits, and writes must target the root path:
  `C:\Users\nikla\OneDrive\Dokumente\Blossom Client\`
- After any session where changes were made, verify they exist in the root before finishing.

Reason: the user builds from the root with `npm run tauri dev` / `npm run tauri build`.
Changes made inside `.claude/worktrees/*` are invisible to that build pipeline.

## Project Structure

```
Blossom Client/
├── index.html              ← Main SPA entry
├── src/
│   ├── main.ts             ← Router, nav, event listeners
│   ├── pages/              ← home | instances | mods | cosmetics | settings
│   ├── styles/index.css    ← Full design system (dark purple theme)
│   ├── types.ts            ← TypeScript types
│   └── utils/toast.ts      ← Toast notifications
├── src-tauri/
│   └── src/
│       └── launcher/mod.rs ← Game launch logic (version-gated mod injection)
└── mod/                    ← Fabric mod (Java, Gradle, compiled for MC 1.21.4)
```

## Key Notes

- **Fabric mod** is compiled for MC 26.1.2 (Mojang unobfuscated API, no Yarn/Mojang mappings needed). The launcher injects for all Fabric instances. To rebuild the mod, run `mod/build-direct.bat` (uses javac directly against the cached MC/Fabric JARs).
- **Do NOT add the blossom mod JAR to the JVM `-cp` classpath.** It must live only in the mods folder so Fabric's KnotClassLoader can load it. Adding it to both causes `ClassNotFoundException`.
- **UI stack**: Tauri v2 + Vite + vanilla TypeScript. No React/Vue. Hand-rolled SPA router via `navigateTo()` in `main.ts`.
- **Design tokens**: All colours/spacing live in CSS custom properties at top of `src/styles/index.css`.
- **Build**: `npm run tauri dev` from root. Frontend: `npx vite build`. TS check: `npx tsc --noEmit`.
