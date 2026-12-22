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

## Perch Island and Extra widgets

Open Right Shift > More HUD widgets > Extra. All 16 additions start off. Island starts at the top center. Move, resize and recolor it in HUD Studio. Disable animation with Style > Motion.

Island gives low air and health priority over tool and armor warnings. Enabling Inventory full or High ping also sends those warnings to Island. Level gains and new songs show for up to four seconds. The Music switch in Tools controls the existing Windows media reader. Island alone never starts it.

To track a custom item, hold it and choose Tools > Pin held item. The counter follows the item type across hotbar, inventory and offhand even after switching tools. Different names and enchantments count together. Repin after disconnecting. Extra also includes golden apple, enchanted apple, obsidian, end crystal and potion counts. Potions include regular, splash and lingering bottles.

Shield status checks the hands and cooldown. Armor alert shows the weakest worn piece at about 10% remaining. XP progress measures the current level. Absorption shows bonus HP. Ping graph keeps 30 one-second readings, with bars capped at 270 ms. High ping requires two consecutive readings at or above 200 ms. Average FPS and FPS range use the last 60 one-second readings of the client FPS counter. Samples restart after hiding the HUD or changing the widget layout.

### Standalone regression test

Run from the repository root with JDK 21 or newer.

```sh
javac -d build/hud-tests mod/src/main/java/com/blossom/client/modules/IslandEvents.java mod/src/main/java/com/blossom/client/modules/HudSamples.java tests/hud/IslandChecks.java
java -ea -cp build/hud-tests com.blossom.client.modules.IslandChecks
```

## Plus widgets

Right Shift > More HUD widgets > Plus. Each switch starts off. All 80 widgets use the same positions, sizing, accent, panel and shadow controls where applicable. Existing layout keys stay unchanged.

Style > Font switches between Game (default) and Inter. Inter uses pre-rendered glyphs for short printable ASCII labels. Formatted, non-ASCII and right-to-left labels use Minecraft’s text renderer. Game minimizes drawing work in dense layouts.

- **CPU usage, System RAM, Garbage collection** report host CPU load, used physical memory percentage and cumulative JVM collections / collection time in milliseconds. One background sample runs at most once per 20 client ticks while enabled. A dash means no reading yet.
- **Attack cooldown** shows attack strength from 0 to 100%. **Item cooldowns** shows remaining cooldown percentages for main and offhand stacks and hides when both are ready.
- **Target coordinates** shows the block under the crosshair. **Looking at** identifies the targeted block or entity. Both clear on a miss.
- **Light level** separates block and sky light at your feet. **Height limit** shows the top buildable Y and signed distance to it. **World difficulty** and **Facing axis** show the dimension's difficulty and horizontal direction.
- **Food counter** counts items with a food component. **Building blocks** counts block items. Both include the hotbar, backpack and offhand in one scan. An edible block contributes to both totals.
- **Elytra warning** appears at 10% durability or less on equipped wings. **Effect expiring** shows the soonest finite effect in its final ten seconds.
- **Local date** follows the computer's date in YYYY-MM-DD format.

For regression testing, load a pre-Plus layout, toggle the last widget and restart. Check target loss and reacquisition, a partially used shield, changing hands, dimension changes, expired effects and a full inventory. Confirm inactive system widgets stop scheduling samples.
