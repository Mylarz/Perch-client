package com.blossom.client;

import com.blossom.client.config.BlossomConfig;
import net.fabricmc.loader.api.FabricLoader;
import java.io.IOException;
import java.nio.file.*;
import java.util.Properties;

public final class HudLayout {
    private static final Path FILE = FabricLoader.getInstance().getConfigDir().resolve("perch-hud.properties");
    public static final int EXTRA = 5;
    private static final String[] KEYS = {
        "fps", "cps", "combo", "reach", "keys",
        "xyz", "direction", "speed", "health", "hunger", "saturation", "durability", "armor",
        "movement", "chunk", "rotation", "level", "ping", "clock", "session", "heap",
        "inventory", "equipment", "effects", "biome", "dimension", "server", "players", "arrows",
        "totems", "pearls", "rockets", "offhand", "lows", "framegraph", "weather", "portal",
        "stopwatch", "returnMark", "freeSlots", "heldStock", "toolAlert", "chunkLocal",
        "compass8", "healthAlert", "verticalSpeed", "airPercent", "music"
    };
    public static final String[] LABEL = {
        "FPS / TPS", "CPS", "Combo", "Reach", "Keystrokes",
        "Coordinates", "Direction", "Speed", "Health", "Hunger", "Saturation", "Tool durability", "Armor durability",
        "Movement", "Chunk", "Rotation", "XP level", "Ping", "Local clock", "Session time", "JVM memory",
        "Inventory", "Equipment", "Potion timers", "Biome", "Dimension", "Server", "Player count", "Arrows",
        "Totems", "Ender pearls", "Fireworks", "Offhand", "1% low / P99", "Frame times", "Weather", "Portal coords",
        "Stopwatch", "Return marker", "Free slots", "Held supply", "Tool alert", "Chunk local",
        "Compass", "Low health", "Vertical speed", "Air supply", "Music"
    };
    public static final int MUSIC = 47;
    public static final int COUNT = KEYS.length;
    public static final int[] WIDTH = {
        108, 80, 84, 98, 58, 158, 95, 106, 115, 91, 112, 124, 156, 80, 125, 114, 94, 86, 85, 118, 148,
        164, 110, 150, 152, 136, 136, 94, 86, 86, 86, 94, 142, 164, 132, 112, 150,
        128, 144, 106, 108, 132, 116, 92, 100, 124, 92, 176
    };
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
    }
    private static final int[] INK = {0xFFF9F9F9, 0xFFC4BAFF, 0xFF91F4CC, 0xFFFFCF85};
    private static final int[] BG = {0xED111111, 0x89111111, 0};
    private static final float[] SCALE = {1, .75f, 1.25f, 1.5f};
    private static final String[][] CHOICES = {
        {"White", "Lilac", "Mint", "Gold"}, {"Dark", "Glass", "Off"}, {"100%", "75%", "125%", "150%"},
        {"Vanilla", "Dot", "Cross", "Ring"}, {"Off", "4 px", "8 px"}, {"On", "Off"}, {"On", "Off"},
        {"On", "Small", "Off"}, {"On", "Off"}, {"On", "Off"}, {"On", "Off"}, {"On", "Off"},
        {"On", "Off"}
    };
    private static final String[] STYLE = {"color", "background", "scale", "crosshair", "grid", "mouse", "space",
        "scoreboard", "boss", "effects", "titles", "heldTip", "motion"};
    private static final int[] style = new int[STYLE.length];
    private static int revision;
    public static int revision() { return revision; }
    public static int ink() { return INK[style[0]]; }
    public static int background() { return BG[style[1]]; }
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
    public static int grid() { return style[4] * 4; }
    public static int snap(int v) {
        int grid = grid();
        return grid == 0 ? v : Math.round((float)v / grid) * grid;
    }
    public static String choice(int i) { return CHOICES[i][style[i]]; }
    public static void cycle(int i) { style[i] = (style[i] + 1) % CHOICES[i].length; revision++; }
    public static boolean enabled(int i) { return visible[i]; }
    public static void toggle(int i) {
        visible[i] = !visible[i];
        revision++;
    }
    public static boolean editable(int i) { return i < EXTRA || enabled(i); }

    public static void load(BlossomConfig config) {
        Properties p = new Properties();
        if (Files.exists(FILE)) {
            try (var input = Files.newInputStream(FILE)) {
                p.load(input);
            } catch (IOException | IllegalArgumentException e) {
                BlossomClient.LOGGER.warn("Could not load HUD layout", e);
                p.clear();
            }
        }
        for (int i = 0; i < KEYS.length; i++) {
            if (i >= EXTRA) visible[i] = flag(p, i, false);
            x[i] = read(p, KEYS[i] + ".x");
            y[i] = read(p, KEYS[i] + ".y");
        }
        for (int i = 0; i < STYLE.length; i++) {
            int value = read(p, "style." + STYLE[i]);
            style[i] = value >= 0 && value < CHOICES[i].length ? value : 0;
        }
        revision++;
        config.fpsTpsDisplay = flag(p, 0, config.fpsTpsDisplay);
        config.cpsCounter = flag(p, 1, config.cpsCounter);
        config.comboCounter = flag(p, 2, config.comboCounter);
        config.reachDisplay = flag(p, 3, config.reachDisplay);
        config.keystrokesHud = flag(p, 4, config.keystrokesHud);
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

    public static void save() {
        BlossomConfig c = BlossomClient.config;
        boolean[] flags = {c.fpsTpsDisplay, c.cpsCounter, c.comboCounter, c.reachDisplay, c.keystrokesHud};
        Properties p = new Properties();
        for (int i = 0; i < KEYS.length; i++) {
            p.setProperty(KEYS[i], Boolean.toString(i < EXTRA ? flags[i] : visible[i]));
            if (i < EXTRA) p.setProperty(KEYS[i] + ".default", Boolean.toString(defaults[i]));
            p.setProperty(KEYS[i] + ".x", Integer.toString(x[i]));
            p.setProperty(KEYS[i] + ".y", Integer.toString(y[i]));
        }
        for (int i = 0; i < STYLE.length; i++) p.setProperty("style." + STYLE[i], Integer.toString(style[i]));
        try {
            Files.createDirectories(FILE.getParent());
            Path tmp = Files.createTempFile(FILE.getParent(), "perch-hud-", ".tmp");
            try {
                try (var output = Files.newOutputStream(tmp)) { p.store(output, "Perch HUD"); }
                try { Files.move(tmp, FILE, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE); }
                catch (AtomicMoveNotSupportedException e) { Files.move(tmp, FILE, StandardCopyOption.REPLACE_EXISTING); }
            } finally { Files.deleteIfExists(tmp); }
        } catch (IOException e) {
            BlossomClient.LOGGER.warn("Could not save HUD layout", e);
        }
    }

    private static int position(int units, int space, int fallback) {
        return Math.clamp(units < 0 ? fallback : Math.round(units * space / 10000f), 0, Math.max(space, 0));
    }
    private static int layoutWidth = -1, layoutHeight, layoutRevision;
    private static final int[] pixelX = new int[COUNT], pixelY = new int[COUNT];
    private static final int[] autoX = new int[COUNT], autoY = new int[COUNT];

    // Pack unset widgets along the edges once per layout change. Keep the hotbar and aim clear.
    // Reuse scratch space on the client thread. Collect horizontal overlaps once
    // per column instead of scanning every widget after each vertical adjustment.
    private static final int[] placed = new int[COUNT], overlaps = new int[COUNT];

    public static void prepare(int w, int h) {
        if (layoutWidth == w && layoutHeight == h && layoutRevision == revision) return;
        layoutWidth = w;
        layoutHeight = h;
        layoutRevision = revision;
        int used = 0;
        for (int i = 0; i < COUNT; i++) {
            if (!editable(i)) continue;
            if (x[i] >= 0 && y[i] >= 0) {
                autoX[i] = position(x[i], w - WIDTH[i], 0);
                autoY[i] = position(y[i], h - HEIGHT[i], 0);
                placed[used++] = i;
            }
        }
        for (int i = 0; i < COUNT; i++) {
            if (!editable(i) || (x[i] >= 0 && y[i] >= 0)) continue;
            int width = WIDTH[i], height = HEIGHT[i];
            boolean right = i == 4 || i >= 13 && i < 21;
            autoX[i] = right ? w - width - 6 : 6;
            autoY[i] = 6;
            find: for (int inset = 6; inset <= w / 2; inset += 16) {
                for (int side = 0; side < 2; side++) {
                    int px = (right == (side == 0)) ? w - inset - width : inset;
                    if (px < 0 || px + width > w) continue;
                    int matches = 0;
                    for (int k = 0; k < used; k++) {
                        int j = placed[k];
                        if (px < autoX[j] + WIDTH[j] + 2 && px + width + 2 > autoX[j])
                            overlaps[matches++] = j;
                    }
                    int py = 6;
                    while (py + height <= h - 4) {
                        int next = py;
                        if (px < w / 2 + 12 && px + width > w / 2 - 12 &&
                            py < h / 2 + 12 && py + height > h / 2 - 12) next = h / 2 + 12;
                        if (py + height > h - 54 && px < w / 2 + 105 && px + width > w / 2 - 105) break;
                        for (int k = 0; k < matches; k++) {
                            int j = overlaps[k];
                            if (py < autoY[j] + HEIGHT[j] + 2 && py + height + 2 > autoY[j])
                                next = Math.max(next, autoY[j] + HEIGHT[j] + 2);
                        }
                        if (py == next) {
                            autoX[i] = px;
                            autoY[i] = py;
                            break find;
                        }
                        py = next;
                    }
                }
            }
            placed[used++] = i;
        }
        for (int i = 0; i < COUNT; i++) {
            pixelX[i] = position(x[i], w - WIDTH[i], autoX[i]);
            pixelY[i] = position(y[i], h - HEIGHT[i], autoY[i]);
        }
    }

    public static int left(int i, int w) {
        if (w == layoutWidth && layoutRevision == revision) return pixelX[i];
        return position(x[i], w - WIDTH[i], autoX[i]);
    }
    public static int top(int i, int h) {
        if (h == layoutHeight && layoutRevision == revision) return pixelY[i];
        return position(y[i], h - HEIGHT[i], autoY[i]);
    }
    private static int normalize(int v, int space) {
        return Math.clamp(Math.round(v * 10000f / Math.max(1, space)), 0, 10000);
    }
    public static void move(int i, int px, int py, int w, int h) {
        x[i] = normalize(px, w - WIDTH[i]);
        y[i] = normalize(py, h - HEIGHT[i]);
        // Dragging a widget must not repack the entire layout on every mouse move.
        pixelX[i] = position(x[i], layoutWidth - WIDTH[i], autoX[i]);
        pixelY[i] = position(y[i], layoutHeight - HEIGHT[i], autoY[i]);
    }
    public static void reset(int i) { x[i] = y[i] = -1; layoutWidth = layoutHeight = -1; }
}
