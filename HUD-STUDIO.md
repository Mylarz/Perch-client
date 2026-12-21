# Perch HUD Studio

Open Right Shift > Edit HUD layout. The five core module switches stay in the Right Shift menu. Their positions remain editable while disabled. Use Widgets to search the library by typing English letters or digits. Click an extra to toggle it, then return to the editor. Mark favorites in Studio.

## Controls

- Drag a widget to move it. Drag the lower-right handle horizontally to resize from 50% to 150%. The toolbar scale applies to the whole HUD.
- Right-click another widget to extend the selection. Right-click a selected widget to keep only its group. Choose Studio > Group to link selected widgets across sessions. A locked member stops group movement.
- With Grid off, magnetic guides align to screens and widgets within two logical pixels. Turn on Overlap Block to reject moves into occupied rectangles. Resizing, loading layouts and changes in resolution still need visual review.
- Use Tab to select the next widget. Arrow keys move one logical pixel. H hides the toolbar, E opens Studio, R resets position, G cycles grid, S cycles global scale.
- Z and Y undo and redo up to 32 changes per editing session. Copy and paste style transfer scale, accent, panel opacity and shadow. Use Custom color for RGB or a six-digit hex value.
- Studio > Layouts has Survival, PvP, Building, Speedrun, Minimal and Flight. Presets adjust unlocked extra widgets and leave music alone.

## Layout files

Save twice to confirm writing slot 1, 2 or 3. Share the corresponding config/perch-layout-1.properties, config/perch-layout-2.properties or config/perch-layout-3.properties file from the instance. Copy a shared file to an unused slot and load it from Layouts. Loading preserves the five core switches, local music permission and motion preference. The active layout remains in config/perch-hud.properties.

## Performance checks for release builds

Right Shift > More HUD widgets > Style > Refresh selects Normal or Eco. At 20 client ticks per second the main telemetry loop runs five or four times per second respectively. Eco spaces inventory, equipment and frame graph preparation at least 100 ms apart. Drawing still runs each visible frame. In menus > Hide skips the Perch widget pass while a screen is open.

Before release, run the same world, camera, render distance and frame cap with a warmed JVM. Compare the HUD off, Minimal, Survival and a dense custom layout in both refresh modes. Record median frame time and 99th percentile over three 60-second runs each. Include inventory changes, movement, GUI scale changes and rejoining. Verify the same movement speed in both modes, accurate cursor bounds at each scale, and clean return to the HUD after menus. Repeat on the oldest and newest supported Minecraft targets.
