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

Open Right Shift > More HUD widgets > Extra. All 16 Extra widgets start off. Island starts at the top center. Move, resize and recolor it in HUD Studio. Disable animation with Style > Motion.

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

Right Shift > More HUD widgets > Plus. Each switch starts off. The original 80 widgets use the same positions, sizing, accent, panel and shadow controls where applicable. Existing layout keys stay unchanged.

Style > Font switches between Game (default) and Inter. Inter uses pre-rendered glyphs for short printable ASCII labels. Formatted, non-ASCII and right-to-left labels use Minecraft’s text renderer. Game minimizes drawing work in dense layouts.

- **CPU usage, System RAM, Garbage collection** report host CPU load, used physical memory percentage and cumulative JVM collections / collection time in milliseconds. One background sample runs at most once per 20 client ticks while enabled. A dash means no reading yet.
- **Attack cooldown** shows attack strength from 0 to 100%. **Item cooldowns** shows remaining cooldown percentages for main and offhand stacks and hides when both are ready.
- **Target coordinates** shows the block under the crosshair. **Looking at** identifies the targeted block or entity. Both clear on a miss.
- **Light level** separates block and sky light at your feet. **Height limit** shows the top buildable Y and signed distance to it. **World difficulty** and **Facing axis** show the dimension's difficulty and horizontal direction.
- **Food counter** counts items with a food component. **Building blocks** counts block items. Both include the hotbar, backpack and offhand in one scan. An edible block contributes to both totals.
- **Elytra warning** appears at 10% durability or less on equipped wings. **Effect expiring** shows the soonest finite effect in its final ten seconds.
- **Local date** follows the computer's date in YYYY-MM-DD format.

For regression testing, load a pre-Plus layout, toggle the last widget and restart. Check target loss and reacquisition, a partially used shield, changing hands, dimension changes, expired effects and a full inventory. Confirm inactive system widgets stop scheduling samples.

## Widget library

Open Right Shift → More HUD widgets → Library. Choose a category, then press its page heading to advance. Search all finds widgets by name. The 180 new entries use independent saved switches and start off. Existing keys and placements keep their original IDs. Use moderate layouts, particularly with map, keyboard and model displays enabled.

- **S** reads a matching visible sidebar line. It disappears when the line goes away. The English label filters depend on the server and mode. Hypixel statistics, history, timers and win rates only show values the server supplies. Perch does not collect matches from a remote account.
- **F** takes a local value from an [optional adapter](integrations/README.md). The plus sign indicates a missing Simple Voice Chat integration. Hotwire counters require opening Hotwire and approving its original prompt first. Hotwire stays separate.
- **Appearance** includes compact versions of several vanilla layers. Their Studio scale adjusts the original layer around its standard anchor. Interactive chat keeps its original hitboxes. Crosshair profiles choose a dot for bows, a ring for an empty hand and a cross for other items. Dynamic crosshair takes priority and responds to sprinting and attack charge. Context visibility hides the Perch overlay while crouching, using an item or spectating.
- **Navigation** includes a north-up minimap and a wider regional overview. The grids sample 24 by 24 surface columns, two or twelve blocks apart. Unloaded columns remain blank or keep previously observed colors. The maps are session-local. Select Waypoints and parkour in Library, choose one of eight slots and mark your position. Save twice to replace an existing file. Load imports all slots from `config/perch-waypoints.properties`. Rename a point by editing the first comma-separated field after its equals sign. Points are local to the instance and dimension. Load the right file for the current server. For parkour, set both gates, return to the start, then leave it and reach the finish.
- **Timer controls** sets three countdowns, a run with splits, a local alarm in five-minute steps, a walking goal and a 15-minute reminder. Playtime counts while at least one history widget is enabled. Per-server tracking starts with its own switch. Singleplayer worlds share a local bucket. Totals are stored in `config/perch-playtime.properties`.
- **Personal settings** use the first UTF-8 line of each local file. Set `config/perch-text.txt` for custom text, `config/perch-friends.txt` for space-separated names on the current server, and `config/perch-keys.txt` for up to three rows such as `W / A S D / LMB Space RMB`. Toggle the widget after editing. Key displays are limited to focused gameplay. Put a PNG in `config/perch-image.png` for custom artwork. Screenshot preview watches new PNGs in the instance's screenshots directory. Treat names, coordinates, screenshots, media and channel information as visible to viewers.
- **Performance** uses Windows counters for GPU activity, dedicated memory, battery and local adapter drops. Temperature readings require Libre Hardware Monitor's WMI sensors. A dash means unavailable. Adapter drops cover local physical interfaces and do not measure end-to-end Minecraft packet loss. Entity and chunk totals count loaded data. TPS estimates use server time messages. A delay is a warning, not proof of disconnection.
- **Combat and survival** show client observations. Damage estimates associate a recent attack with a visible health change. PvP kills use recent damage followed by a death event, so simultaneous hits and some servers affect accuracy. HP lost includes environmental damage. Click hit rate includes noncombat clicks. Armor shows nominal base protection. Drops, mining and placement use local actions and may differ from server corrections. Local difficulty, slime chunks, exhaustion and server uptime use integrated server data in singleplayer. Server uptime is measured in game ticks.

### Regression checks

Run `node tests/channels.mjs` from the repository root. Compile HudCatalog.java and tests/hud/CatalogChecks.java together and run com.blossom.client.CatalogChecks with assertions enabled. LibraryChecks.java exercises sidebar labels, clock boundaries, feed expiry and registration on an isolated client classpath. Verify both legacy and modern game launches before releasing. Benchmark maps, keyboard, images, player model and integrations separately, including reconnects, changes in screen size and disabled switches.

### Repeatable HUD measurements

Compile the HUD checks against the compiled client classes. Run each in a fresh JVM with assertions enabled. StudioChecks covers editing and layout bounds. MapSurfaceChecks compares cached rectangles against individual cells through movement and terrain changes.

For a local comparison, run com.blossom.client.gui.StudioBenchmark on the same JDK and hardware before and after a change. It warms up for 2,000 edits, measures five sets of 2,000 moves with an undo and redo every eighth move, then alternates window widths with all widgets enabled. It measures editor thread allocation and layout time. Measure game frame times separately.
