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
        "movement", "chunk", "rotation", "level", "ping", "clock", "session", "heap"
    };
    public static final String[] LABEL = {
        "FPS / TPS", "CPS", "Combo", "Reach", "Keystrokes",
        "Coordinates", "Direction", "Speed", "Health", "Hunger", "Saturation", "Tool durability", "Armor durability",
        "Movement", "Chunk", "Rotation", "XP level", "Ping", "Local clock", "Session time", "JVM memory"
    };
    public static final int COUNT = KEYS.length;
    public static final int[] WIDTH = {
        108, 80, 84, 98, 58, 158, 95, 106, 115, 91, 112, 124, 156, 80, 125, 114, 94, 86, 85, 118, 148
    };
    public static final int[] HEIGHT = new int[COUNT];
    private static final int[] x = new int[COUNT], y = new int[COUNT];
    private static final boolean[] defaults = new boolean[EXTRA];
    private static final boolean[] visible = new boolean[COUNT];

    static {
        java.util.Arrays.fill(HEIGHT, 14);
        HEIGHT[2] = HEIGHT[3] = 28;
        HEIGHT[4] = 58;
    }
    public static boolean enabled(int i) { return visible[i]; }
    public static void toggle(int i) { visible[i] = !visible[i]; }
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
    public static int left(int i, int w) {
        return position(x[i], w - WIDTH[i], i == 4 || i >= 13 ? w - WIDTH[i] - 6 : 6);
    }
    public static int top(int i, int h) {
        return position(y[i], h - HEIGHT[i], switch (i) {
            case 0 -> 6; case 1 -> 22; case 2 -> 38; case 3 -> 68; case 4 -> h - 68;
            default -> i < 13 ? 98 + (i - EXTRA) * 15 : 6 + (i - 13) * 15;
        });
    }
    private static int normalize(int v, int space) {
        return Math.clamp(Math.round(v * 10000f / Math.max(1, space)), 0, 10000);
    }
    public static void move(int i, int px, int py, int w, int h) {
        x[i] = normalize(px, w - WIDTH[i]);
        y[i] = normalize(py, h - HEIGHT[i]);
    }
    public static void reset(int i) { x[i] = y[i] = -1; }
}
