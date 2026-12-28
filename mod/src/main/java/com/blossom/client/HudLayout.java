package com.blossom.client;

import com.blossom.client.config.BlossomConfig;
import net.fabricmc.loader.api.FabricLoader;
import java.io.IOException;
import java.nio.file.*;
import java.util.Arrays;
import java.util.Properties;

public final class HudLayout {
    private static final class Storage {
        static final Path FILE = FabricLoader.getInstance().getConfigDir().resolve("perch-hud.properties");
    }
    public static final int EXTRA = 5;
    private static final String[] KEYS = HudCatalog.append(new String[]{
        "fps", "cps", "combo", "reach", "keys",
        "xyz", "direction", "speed", "health", "hunger", "saturation", "durability", "armor",
        "movement", "chunk", "rotation", "level", "ping", "clock", "session", "heap",
        "inventory", "equipment", "effects", "biome", "dimension", "server", "players", "arrows",
        "totems", "pearls", "rockets", "offhand", "lows", "framegraph", "weather", "portal",
        "stopwatch", "returnMark", "freeSlots", "heldStock", "toolAlert", "chunkLocal",
        "compass8", "healthAlert", "verticalSpeed", "airPercent", "music",
        "island", "pinned", "armorAlert", "bagFull", "shield", "pingGraph", "highPing", "xpProgress",
        "absorption", "goldApples", "enchantedApples", "obsidian", "crystals", "potions", "avgFps", "fpsRange",
        "cpuLoad", "systemRam", "gcMonitor", "attackCharge", "handCooldown",
        "targetBlock", "lookingAt", "lightLevel", "buildHeight", "difficulty",
        "axis", "foodCount", "blockCount", "wingWarning", "effectWarning",
        "date"
    }, true);
    public static final String[] LABEL = HudCatalog.append(new String[]{
        "FPS / TPS", "CPS", "Combo", "Reach", "Keystrokes",
        "Coordinates", "Direction", "Speed", "Health", "Hunger", "Saturation", "Tool durability", "Armor durability",
        "Movement", "Chunk", "Rotation", "XP level", "Ping", "Local clock", "Session time", "JVM memory",
        "Inventory", "Equipment", "Potion timers", "Biome", "Dimension", "Server", "Player count", "Arrows",
        "Totems", "Ender pearls", "Fireworks", "Offhand", "1% low / P99", "Frame times", "Weather", "Portal coords",
        "Stopwatch", "Return marker", "Free slots", "Held supply", "Tool alert", "Chunk local",
        "Compass", "Low health", "Vertical speed", "Air supply", "Music",
        "Perch Island", "Custom item", "Armor alert", "Inventory full", "Shield status", "Ping graph",
        "High ping", "XP progress", "Absorption", "Golden apples", "Enchanted apples", "Obsidian",
        "End crystals", "Potions", "Average FPS", "FPS range",
        "CPU usage", "System RAM", "Garbage collection", "Attack cooldown", "Item cooldowns",
        "Target coordinates", "Looking at", "Light level", "Height limit", "World difficulty",
        "Facing axis", "Food counter", "Building blocks", "Elytra warning", "Effect expiring",
        "Local date"
    }, false);
    public static final int MUSIC = 47, ISLAND = 48, PIN = 49, ARMOR_ALERT = 50, FULL = 51,
        SHIELD = 52, GRAPH = 53, HIGH_PING = 54, XP = 55, ABSORB = 56, APPLE = 57, ENCHANTED = 58,
        OBSIDIAN = 59, CRYSTAL = 60, POTIONS = 61, AVG = 62, RANGE = 63,
        CPU = 64, RAM = 65, GC = 66, ATTACK = 67, COOLDOWN = 68,
        TARGET = 69, LOOK = 70, LIGHT = 71, LIMIT = 72, DIFFICULTY = 73,
        AXIS = 74, FOOD = 75, BLOCKS = 76, WINGS = 77, EXPIRE = 78,
        DATE = 79;
    public static final int COUNT = KEYS.length;
    public static final int[] WIDTH = HudCatalog.widths(new int[]{
        108, 80, 84, 98, 58, 158, 95, 106, 115, 91, 112, 124, 156, 80, 125, 114, 94, 86, 85, 118, 148,
        164, 110, 150, 152, 136, 136, 94, 86, 86, 86, 94, 142, 164, 132, 112, 150,
        128, 144, 106, 108, 132, 116, 92, 100, 124, 92, 176,
        180, 160, 148, 112, 132, 132, 124, 100, 120, 110, 142, 100, 108, 96, 126, 158,
        100, 114, 142, 106, 146,
        172, 164, 132, 140, 136,
        96, 112, 120, 138, 150,
        116
    });
    public static final int[] HEIGHT = new int[COUNT];
    private static final int[] x = new int[COUNT], y = new int[COUNT];
    private static final boolean[] defaults = new boolean[EXTRA];
    private static final boolean[] visible = new boolean[COUNT];

    static {
        java.util.Arrays.fill(HEIGHT, 14);
        HEIGHT[2] = HEIGHT[3] = 28;
        HEIGHT[4] = 78;
        HEIGHT[21] = 56;
        HEIGHT[22] = 20;
        HEIGHT[23] = 70;
        HEIGHT[34] = 34;
        HEIGHT[MUSIC] = 28;
        HEIGHT[ISLAND] = 28;
        HEIGHT[GRAPH] = 34;
        WIDTH[HudCatalog.slot(71)]=212;
        HEIGHT[HudCatalog.slot(71)]=72;
        HEIGHT[HudCatalog.slot(72)]=36;
        for(int n : new int[]{163,198,219,239}) WIDTH[HudCatalog.slot(n)] = HEIGHT[HudCatalog.slot(n)] = n==239?24:48;
        WIDTH[HudCatalog.slot(216)] = 44;
        HEIGHT[HudCatalog.slot(216)] = 74;
        HEIGHT[HudCatalog.slot(240)] = 84;
        for (int n : new int[]{99,100}) WIDTH[HudCatalog.slot(n)] = HEIGHT[HudCatalog.slot(n)] = 80;
        for (int n : new int[]{17, 69, 70, 79}) HEIGHT[HudCatalog.slot(n)] = 34;
    }
    private static final int[] INK = {0xFFF9F9F9, 0xFFC4BAFF, 0xFF91F4CC, 0xFFFFCF85, 0xFF56B4E9, 0xFFF0E442, 0xFFE69F00};
    private static final int[] BG = {0xED15151C, 0x8915151C, 0};
    private static final float[] SCALE = {1, .75f, 1.25f, 1.5f};
    private static final String[][] CHOICES = {
        {"White", "Lilac", "Mint", "Gold", "Sky blue", "Yellow", "Orange"}, {"Dark", "Glass", "Off"}, {"100%", "75%", "125%", "150%"},
        {"Vanilla", "Dot", "Cross", "Ring"}, {"Off", "4 px", "8 px"}, {"On", "Off"}, {"On", "Off"},
        {"On", "Small", "Off"}, {"On", "Off"}, {"On", "Off"}, {"On", "Off"}, {"On", "Off"},
        {"On", "Off"}, {"Normal", "Eco"}, {"Show", "Hide"}, {"Game", "Inter", "Game bold"},
        {"All","Events first","Critical only","No media"},
        {"Launcher","Off","60","90","120","144","165","240"}
    };
    private static final String[] STYLE = {"color", "background", "scale", "crosshair", "grid", "mouse", "space",
        "scoreboard", "boss", "effects", "titles", "heldTip", "motion", "refresh", "menus", "typeface", "alerts", "frameTarget"};
    private static final int[] style = new int[STYLE.length];
    private static int revision;
    public static int revision() { return revision; }
    public static int ink() { return current < 0 ? INK[style[0]] : accent(current); }
    public static int background() { return current < 0 ? BG[style[1]] : panel(current); }
    public static float scale() { return SCALE[style[2]]; }
    public static int view(int length) { return (int)(length / scale()); }
    public static int crosshair() { return style[3]; }
    public static boolean mouse() { return style[5] == 0; }
    public static boolean space() { return style[6] == 0; }
    public static int scoreboard() { return style[7]; }
    public static boolean bossBar() { return style[8] == 0; }
    public static boolean vanillaEffects() { return style[9] == 0; }
    public static boolean titles() { return style[10] == 0; }
    public static boolean heldTip() { return style[11] == 0; }
    public static boolean motion() { return style[12] == 0; }
    public static boolean eco() { return style[13] == 1; }
    public static boolean bold() { return style[15] == 2; }
    public static boolean inter() { return style[15] == 1; }
    public static boolean hideInMenus() { return style[14] == 1; }
    public static int grid() { return style[4] * 4; }
    public static int snap(int v) {
        int grid = grid();
        return grid == 0 ? v : Math.round((float)v / grid) * grid;
    }
    public static String choice(int i) { return CHOICES[i][style[i]]; }
    public static void cycle(int i) { style[i] = (style[i] + 1) % CHOICES[i].length; revision++; }
    static void sourcesChanged() { revision++; }
    private static boolean multiplayer=true;
    public static boolean multiplayer() { return multiplayer; }
    public static boolean enabled(int i) {
        return visible[i] && (!multiplayer || !HudCatalog.restricted(i)) && HudSources.available(i);
    }
    public static void toggle(int i) {
        visible[i] = !visible[i];
        revision++;
    }
    public static boolean editable(int i) { return i < EXTRA || enabled(i); }

    private static Path previous(Path path){return path.resolveSibling(path.getFileName()+".previous");}
    private static Properties checked(Path path) throws IOException {
        if(!Files.isRegularFile(path,LinkOption.NOFOLLOW_LINKS)||Files.size(path)>131072)throw new IOException("Layout size or path");
        Properties data=new Properties();
        try(var in=Files.newInputStream(path)){data.load(in);}
        if(data.isEmpty())throw new IOException("Empty layout");
        return data;
    }
    private static Properties recover(Path path) throws IOException {
        try{return checked(path);}
        catch(IOException|IllegalArgumentException ex){return checked(previous(path));}
    }
    public static void load(BlossomConfig config) {
        saved = null;
        Properties p = new Properties();
        if (Files.exists(Storage.FILE) || Files.exists(previous(Storage.FILE))) {
            try {
                p=recover(Storage.FILE);
            } catch (IOException | IllegalArgumentException e) {
                BlossomClient.LOGGER.warn("Could not load HUD layout", e);
                p.clear();
            }
        }
        restore(p);
        config.fpsTpsDisplay = flag(p, 0, config.fpsTpsDisplay);
        config.cpsCounter = flag(p, 1, config.cpsCounter);
        config.comboCounter = flag(p, 2, config.comboCounter);
        config.reachDisplay = flag(p, 3, config.reachDisplay);
        config.keystrokesHud = flag(p, 4, config.keystrokesHud);
    }

    public static void restore(Properties p) {
        for (int i = 0; i < KEYS.length; i++) {
            for (int j = 0; j < options.length; j++)
                options[j][i] = readOption(p, i, j);
            if (i >= EXTRA) visible[i] = flag(p, i, false);
            x[i] = read(p, KEYS[i] + ".x");
            y[i] = read(p, KEYS[i] + ".y");
        }
        for (int i = 0; i < STYLE.length; i++) {
            int value = read(p, "style." + STYLE[i]);
            style[i] = value >= 0 && value < CHOICES[i].length ? value : 0;
        }
        revision++;
    }

    private static int readOption(Properties p, int i, int j) {
        try {
            int value = Integer.parseInt(p.getProperty(KEYS[i] + "." + fields[j], "0"));
            return value >= 0 && value <= limits[j] ? value : 0;
        } catch (NumberFormatException e) { return 0; }
    }

    private static int read(Properties p, String key) {
        try { return Math.clamp(Integer.parseInt(p.getProperty(key, "-1")), -1, 10000); }
        catch (NumberFormatException e) { return -1; }
    }

    private static boolean flag(Properties p, int i, boolean fallback) {
        if (i < EXTRA) {
            defaults[i] = fallback;
            String previous = p.getProperty(KEYS[i] + ".default");
            if (previous != null && !previous.equals(Boolean.toString(fallback))) return fallback;
        }
        String value = p.getProperty(KEYS[i]);
        return "true".equals(value) || (!"false".equals(value) && fallback);
    }

    public static Properties snapshot() {
        BlossomConfig c = BlossomClient.config;
        boolean[] flags = {c.fpsTpsDisplay, c.cpsCounter, c.comboCounter, c.reachDisplay, c.keystrokesHud};
        Properties p = new Properties();
        for (int i = 0; i < KEYS.length; i++) {
            for (int j = 0; j < options.length; j++)
                if (options[j][i] != 0) p.setProperty(KEYS[i] + "." + fields[j], Integer.toString(options[j][i]));
            p.setProperty(KEYS[i], Boolean.toString(i < EXTRA ? flags[i] : visible[i]));
            if (i < EXTRA) p.setProperty(KEYS[i] + ".default", Boolean.toString(defaults[i]));
            p.setProperty(KEYS[i] + ".x", Integer.toString(x[i]));
            p.setProperty(KEYS[i] + ".y", Integer.toString(y[i]));
        }
        for (int i = 0; i < STYLE.length; i++) p.setProperty("style." + STYLE[i], Integer.toString(style[i]));
        return p;
    }

    // Keep the properties format at the disk boundary. History entries are reusable
    // value copies of the editable fields. Core module switches stay in BlossomConfig.
    public static final class EditState {
        private final int[] horizontal = new int[COUNT], vertical = new int[COUNT];
        private final int[] styles = new int[style.length];
        private final boolean[] flags = new boolean[COUNT];
        private final int[][] settings = new int[options.length][COUNT];

        public void capture() {
            System.arraycopy(x, 0, horizontal, 0, COUNT);
            System.arraycopy(y, 0, vertical, 0, COUNT);
            System.arraycopy(visible, 0, flags, 0, COUNT);
            System.arraycopy(style, 0, styles, 0, styles.length);
            for (int j = 0; j < options.length; j++)
                System.arraycopy(options[j], 0, settings[j], 0, COUNT);
        }

        public boolean matches() {
            if (!Arrays.equals(x, horizontal) || !Arrays.equals(y, vertical) ||
                !Arrays.equals(style, styles) || !Arrays.equals(visible, flags)) return false;
            for (int j = 0; j < options.length; j++)
                if (!Arrays.equals(options[j], settings[j])) return false;
            return true;
        }

        public void apply() {
            System.arraycopy(horizontal, 0, x, 0, COUNT);
            System.arraycopy(vertical, 0, y, 0, COUNT);
            System.arraycopy(flags, 0, visible, 0, COUNT);
            System.arraycopy(styles, 0, style, 0, style.length);
            for (int j = 0; j < options.length; j++)
                System.arraycopy(settings[j], 0, options[j], 0, COUNT);
            revision++;
        }
    }

    private static Path serverLayout;
    private static String lastServer;
    private static Properties global;
    private static final int[] TARGETS={-1,0,60,90,120,144,165,240};
    public static boolean scoped() { return serverLayout!=null; }
    public static int frameTarget() {return TARGETS[style[17]];}
    public static int alerts() {return style[16];}
    private static Path serverPath(String address) {
        String key=java.util.UUID.nameUUIDFromBytes(address.getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
        return Storage.FILE.resolveSibling("perch-server-"+key+".properties");
    }
    public static void connection(net.minecraft.client.Minecraft client) {
        var integrated=client.getSingleplayerServer();
        boolean restrict=integrated==null || integrated.isPublished();
        if (restrict!=multiplayer) { multiplayer=restrict; revision++; }
        var entry=client.getCurrentServer();
        String address=client.level==null || entry==null ? null : entry.ip;
        if (java.util.Objects.equals(address,lastServer)) return;
        if (global!=null) {
            restore(global);
            global=null;
            serverLayout=null;
            saved=null;
        }
        lastServer=address;
        if (address==null) return;
        Path file=serverPath(address);
        try {
            if(!Files.exists(file) && !Files.exists(previous(file))) return;
            Properties data=recover(file);
            if (!data.containsKey("style.scale")) return;
            global=snapshot();
            serverLayout=file;
            restore(data);
            saved=null;
        } catch (IOException|IllegalArgumentException ex) {
            BlossomClient.LOGGER.warn("Could not load server HUD settings");
        }
    }

    public static String toggleServer() {
        if (lastServer==null) return "Join a server first";
        if (scoped()) {
            try {Files.deleteIfExists(previous(serverLayout));Files.deleteIfExists(serverLayout);}
            catch(IOException e){return "Could not unlink layout";}
            restore(global);
            serverLayout=null;
            global=null;
            saved=null;
            return "Global settings restored";
        }
        Path path=serverPath(lastServer);
        if (!write(path)) return "Could not save server HUD";
        global=snapshot();
        serverLayout=path;
        saved=null;
        return "Server HUD linked";
    }

    private static EditState saved;
    private static int savedCore;
    public static void save() {
        BlossomConfig c = BlossomClient.config;
        int core = (c.fpsTpsDisplay ? 1 : 0) | (c.cpsCounter ? 2 : 0) | (c.comboCounter ? 4 : 0)
            | (c.reachDisplay ? 8 : 0) | (c.keystrokesHud ? 16 : 0);
        if (saved != null && savedCore == core && saved.matches() && Files.isRegularFile(scoped()?serverLayout:Storage.FILE)) return;
        if (!write(scoped()?serverLayout:Storage.FILE)) return;
        if (saved == null) saved = new EditState();
        saved.capture();
        savedCore = core;
    }

    private static Path profile(int slot) {
        return Storage.FILE.resolveSibling("perch-layout-" + Math.clamp(slot, 1, 3) + ".properties");
    }
    public static boolean exportLayout(int slot) { return write(profile(slot)); }
    public static boolean importLayout(int slot) {
        Path path = profile(slot);
        try {
            if (!Files.isRegularFile(path) || Files.size(path) > 131072) return false;
            Properties p = new Properties();
            try (var input = Files.newInputStream(path)) { p.load(input); }
            return shared(p);
        } catch (IOException | IllegalArgumentException e) { return false; }
    }
    public static String code() throws IOException {return LayoutCode.encode(snapshot());}
    public static boolean pasteCode(String code){
        try{return shared(LayoutCode.decode(code));}
        catch(IOException|IllegalArgumentException ex){return false;}
    }
    private static boolean shared(Properties p){
        try {
            if (!p.containsKey("fps.x") || !p.containsKey("style.scale")) return false;
            // Keep local privacy and accessibility choices when sharing layouts.
            // Layout imports must not turn on identity, server, or external data displays.
            for (int i = HudCatalog.FIRST; i < COUNT; i++)
                if (HudCatalog.entry(i).source() != HudCatalog.BUILT_IN ||
                    switch (HudCatalog.entry(i).number()) {
                        case 179, 71, 72, 168, 235, 8, 9, 10, 11, 13, 160, 163, 191, 198, 199, 200, 219, 240, 213, 214, 215, 218, 234, 238 -> true;
                        default -> false;
                    }) p.setProperty(KEYS[i], Boolean.toString(visible[i]));
            p.setProperty("music", Boolean.toString(visible[MUSIC]));
            p.setProperty("style.motion", Integer.toString(style[12]));
            p.setProperty("style.frameTarget", Integer.toString(style[17]));
            p.setProperty("style.alerts", Integer.toString(style[16]));
            restore(p);
            return true;
        } catch (IllegalArgumentException e) { return false; }
    }

    private static boolean write(Path path) {
        Properties p = snapshot();
        try {
            Files.createDirectories(Storage.FILE.getParent());
            Path tmp = Files.createTempFile(Storage.FILE.getParent(), "perch-hud-", ".tmp");
            try {
                try (var output = Files.newOutputStream(tmp)) { p.store(output, "Perch HUD"); }
                if(Files.isRegularFile(path,LinkOption.NOFOLLOW_LINKS)){
                    try{
                        Properties old=checked(path);
                        if(old.containsKey("style.scale"))Files.copy(path,previous(path),StandardCopyOption.REPLACE_EXISTING);
                    }catch(IllegalArgumentException|IOException ignored){/* Keep last usable recovery file. */}
                }
                try { Files.move(tmp, path, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE); }
                catch (AtomicMoveNotSupportedException e) { Files.move(tmp, path, StandardCopyOption.REPLACE_EXISTING); }
            } finally { Files.deleteIfExists(tmp); }
            return true;
        } catch (IOException e) {
            BlossomClient.LOGGER.warn("Could not save HUD layout", e);
            return false;
        }
    }


    private static final String[] fields = {"size", "accent", "panel", "lock", "group", "favorite", "shadow", "rgb", "opacity", "layer", "refresh"};
    private static final int[] limits = {10, 7, 6, 1, COUNT, 1, 2, 0x1000000, 4, 3, 2};
    private static final int[][] options = new int[fields.length][COUNT];
    private static final int[] sizes = {100, 50, 60, 70, 80, 90, 110, 120, 130, 140, 150};
    private static final int[] panels = {0, 0, 0x40111111, 0x80111111, 0xBF111111, 0xFF111111, 0xD4111111};
    private static int current = -1;
    public static int percent(int i) { return sizes[options[0][i]]; }
    public static int width(int i) { return (WIDTH[i] * percent(i) + 99) / 100; }
    public static int height(int i) { return (HEIGHT[i] * percent(i) + 99) / 100; }
    public static int opacity(int i) {return 100-options[8][i]*25;}
    private static int tint(int i,int color) {
        int alpha=(color>>>24)*opacity(i)/100;
        return alpha==0?0:(color & 0x00ffffff) | (alpha<<24);
    }
    public static int accent(int i) {return tint(i,rawAccent(i));}
    private static int rawAccent(int i) {
        if (options[7][i] != 0) return 0xFF000000 | (options[7][i] - 1);
        return INK[options[1][i] == 0 ? style[0] : options[1][i] - 1];
    }
    public static int gradientStart(){
        if(current<0 || options[2][current]!=6)return 0;
        int rgb=(rawAccent(current)&0x00fcfcfc)>>>2;
        return tint(current,0xdf000000|rgb);
    }
    public static int panel(int i) { return tint(i,options[2][i] == 0 ? BG[style[1]] : panels[options[2][i]]); }
    public static boolean locked(int i) { return options[3][i] != 0; }
    public static int group(int i) { return options[4][i]; }
    public static boolean favorite(int i) { return options[5][i] != 0; }
    public static boolean shadow(boolean fallback) {
        return current < 0 || options[6][current] == 0 ? fallback : options[6][current] == 1;
    }
    public static int option(int field, int i) { return options[field][i]; }
    public static void change(int field, int i, int value) {
        int next = Math.floorMod(value, limits[field] + 1);
        if (options[field][i] == next) return;
        options[field][i] = next;
        if(field>=8) revision++;
        if (field == 0) layoutWidth = layoutHeight = -1;
    }
    public static void resize(int i, int value) {
        int step = Math.clamp(Math.round(value / 10f), 5, 15);
        change(0, i, step == 10 ? 0 : step < 10 ? step - 4 : step - 5);
    }

    private static long entered, frameTime;
    private static boolean transformed;
    public static void startFrame(long now){
        if(now-frameTime>500_000_000L)entered=now;
        frameTime=now;
    }
    // One short entrance shared by all widgets. Skip animation in economy mode.

    public static void begin(net.minecraft.client.gui.GuiGraphicsExtractor g, int i, int x, int y) {
        current = i;
        long age=frameTime-entered;
        float offset=entered!=0 && age<150_000_000L && motion() && !eco()
            ? 4f*(1-age/150_000_000f)*(1-age/150_000_000f):0f;
        transformed=options[0][i]!=0 || offset>0;
        if(!transformed)return;
        float z = percent(i) * .01f;
        g.pose().pushMatrix().translate(x, y+offset).scale(z, z).translate(-x, -y);
    }
    public static int lineWidth() { return current < 0 ? Integer.MAX_VALUE : WIDTH[current]; }
    public static int rightLimit(int x, int screen) {
        return current < 0 || options[0][current] == 0 ? screen : x + (screen - x) * 100 / percent(current);
    }
    public static void end(net.minecraft.client.gui.GuiGraphicsExtractor g) {
        if (transformed) g.pose().popMatrix();
        current = -1;
    }

    private static int position(int units, int space, int fallback) {
        return Math.clamp(units < 0 ? fallback : Math.round(units * space / 10000f), 0, Math.max(space, 0));
    }
    private static int layoutWidth = -1, layoutHeight, layoutRevision;
    private static final int[] pixelX = new int[COUNT], pixelY = new int[COUNT];
    private static final int[] autoX = new int[COUNT], autoY = new int[COUNT];

    // Pack unset widgets along the edges once per layout change. Keep the hotbar and aim clear.
    // Keep occupied rectangles sorted top to bottom. Once a gap fits, nothing
    // farther down the column can block it. Include the two-pixel gutter.
    private static final int[] placed = new int[COUNT], rightEdge = new int[COUNT], bottom = new int[COUNT];
    private static void place(int i, int used) {
        rightEdge[i] = autoX[i] + width(i) + 2;
        bottom[i] = autoY[i] + height(i) + 2;
        int j = used;
        while (j > 0 && autoY[placed[j - 1]] > autoY[i]) {
            placed[j] = placed[j - 1];
            j--;
        }
        placed[j] = i;
    }

    public static void prepare(int w, int h) {
        if (layoutWidth == w && layoutHeight == h && layoutRevision == revision) return;
        layoutWidth = w;
        layoutHeight = h;
        layoutRevision = revision;
        int used = 0;
        for (int i = 0; i < COUNT; i++) {
            if (!editable(i)) continue;
            if (i == ISLAND && x[i] < 0 && y[i] < 0) {
                autoX[i] = Math.max(0, (w - width(i)) / 2);
                autoY[i] = 6;
                place(i, used++);
            } else if (x[i] >= 0 && y[i] >= 0) {
                autoX[i] = position(x[i], w - width(i), 0);
                autoY[i] = position(y[i], h - height(i), 0);
                place(i, used++);
            }
        }
        for (int i = 0; i < COUNT; i++) {
            if (!editable(i) || i == ISLAND || (x[i] >= 0 && y[i] >= 0)) continue;
            int width = width(i), height = height(i);
            boolean right = i == 4 || i >= 13 && i < 21;
            autoX[i] = right ? w - width - 6 : 6;
            autoY[i] = 6;
            find: for (int inset = 6; inset <= w / 2; inset += 16) {
                for (int side = 0; side < 2; side++) {
                    int px = (right == (side == 0)) ? w - inset - width : inset;
                    if (px < 0 || px + width > w) continue;
                    boolean middle = px < w / 2 + 12 && px + width > w / 2 - 12;
                    boolean hotbar = px < w / 2 + 105 && px + width > w / 2 - 105;
                    int limit = h - (hotbar ? 54 : 4) - height;
                    int py = 6;
                    if (middle && py < h / 2 + 12 && py + height > h / 2 - 12) py = h / 2 + 12;
                    for (int k = 0; k < used && py <= limit; k++) {
                        int j = placed[k];
                        if (autoY[j] >= py + height + 2) break;
                        if (bottom[j] <= py || px >= rightEdge[j] || px + width + 2 <= autoX[j]) continue;
                        py = bottom[j];
                        if (middle && py < h / 2 + 12 && py + height > h / 2 - 12) py = h / 2 + 12;
                    }
                    if (py <= limit) {
                        autoX[i] = px;
                        autoY[i] = py;
                        break find;
                    }
                }
            }
            place(i, used++);
        }
        for (int i = 0; i < COUNT; i++) {
            pixelX[i] = position(x[i], w - width(i), autoX[i]);
            pixelY[i] = position(y[i], h - height(i), autoY[i]);
        }
    }

    public static int left(int i, int w) {
        if (w == layoutWidth && layoutRevision == revision) return pixelX[i];
        return position(x[i], w - width(i), autoX[i]);
    }
    public static int top(int i, int h) {
        if (h == layoutHeight && layoutRevision == revision) return pixelY[i];
        return position(y[i], h - height(i), autoY[i]);
    }
    private static int normalize(int v, int space) {
        return Math.clamp(Math.round(v * 10000f / Math.max(1, space)), 0, 10000);
    }
    public static void move(int i, int px, int py, int w, int h) {
        x[i] = normalize(px, w - width(i));
        y[i] = normalize(py, h - height(i));
        // Dragging a widget must not repack the entire layout on every mouse move.
        pixelX[i] = position(x[i], layoutWidth - width(i), autoX[i]);
        pixelY[i] = position(y[i], layoutHeight - height(i), autoY[i]);
    }
    public static void reset(int i) { x[i] = y[i] = -1; layoutWidth = layoutHeight = -1; }
}
