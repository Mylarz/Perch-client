package com.blossom.client.modules;

/** Client-only session state. No player, connection or level references are retained. */
public final class SessionTools {
    public static final int WATCH = 37, MARK = 38, FREE = 39, STOCK = 40, TOOL = 41,
        LOCAL = 42, COMPASS = 43, HEALTH = 44, CLIMB = 45, AIR = 46;
    private static final String[] HEADINGS = {"S", "SW", "W", "NW", "N", "NE", "E", "SE"};
    private long started, accumulated;
    private boolean running, marked;
    private int x, z, revision;

    public boolean running() { return running; }
    public void toggle(long now) {
        if (running) accumulated += now - started;
        else started = now;
        running = !running;
    }
    public long seconds(long now) {
        return (accumulated + (running ? now - started : 0)) / 1_000_000_000L;
    }
    public void reset() {
        running = false;
        accumulated = started = 0;
    }

    public void mark(int x, int z) {
        this.x = x;
        this.z = z;
        marked = true;
        revision++;
    }
    public void clear() { marked = false; revision++; }
    public int revision() { return revision; }
    public boolean marked() { return marked; }
    public String guidance(int px, int pz) {
        if (!marked) return null;
        int dx = x - px, dz = z - pz;
        if (dx == 0 && dz == 0) return "At marker";
        return "Mark  " + Math.round(Math.hypot(dx, dz)) + " m  " +
            heading(Math.toDegrees(Math.atan2(-dx, dz)));
    }
    public static String heading(double yaw) {
        return HEADINGS[Math.floorMod((int)Math.floor(yaw / 45.0 + 0.5), 8)];
    }
    public static boolean worn(int remaining, int max) {
        return max > 0 && remaining <= Math.max(1, max / 10);
    }
    public static int airPercent(int current, int max) {
        return max <= 0 ? 100 : Math.clamp(100L * current / max, 0, 100);
    }
}
