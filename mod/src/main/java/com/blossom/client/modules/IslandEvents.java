package com.blossom.client.modules;

/** Alert priority and expiry independent of the frame rate and game APIs. */
class IslandEvents {
    private static final long SHOW = 4_000_000_000L;
    String title, detail;
    private String event, subtitle, lastTrack;
    private int level;
    int severity, priority;
    long since;
    private long posted;
    private boolean initialized;
    boolean opening;

    void clear() {
        initialized = opening = false;
        title = detail = event = subtitle = lastTrack = null;
        severity = 0;
    }

    void update(long now, int xp, String track, String artist, boolean lowHealth, boolean lowAir,
                boolean tool, String armor, boolean full, boolean slow) {
        if (priority!=3 && track != null && !track.equals(lastTrack)) {
            event = track;
            subtitle = artist == null ? "Now playing" : artist;
            posted = now;
        }
        lastTrack = track;
        if (initialized && xp > level) {
            event = "Level up";
            subtitle = "XP level " + xp;
            posted = now;
        }
        initialized = true;
        level = xp;
        if (event != null && now - posted >= SHOW) event = subtitle = null;
        if (lowAir) show(now, "Low air", "Return to the surface", 2);
        else if (lowHealth) show(now, "Low health", "3 hearts or less", 2);
        else if (priority==2) show(now,null,null,0);
        else if (priority==1 && event!=null) show(now,event,subtitle,0);
        else if (tool) show(now, "Tool almost broken", "Switch tools", 1);
        else if (armor != null) show(now, "Armor almost broken", armor, 1);
        else if (full) show(now, "Inventory full", "No free slots", 1);
        else if (slow) show(now, "High ping", "200 ms or higher", 1);
        else show(now, event, subtitle, 0);
    }

    private void show(long now, String next, String sub, int priority) {
        if (!java.util.Objects.equals(title, next) || severity != priority) {
            since = now;
            opening = next != null;
        }
        title = next;
        detail = sub;
        severity = priority;
    }

    String title() { return title; }
}
