package com.blossom.client.modules;

import com.blossom.client.HudLayout;
import com.blossom.client.HudCatalog;

/** Input and time-packet hooks. Store samples only, never retain a player or world. */
public final class HudSignals {
    static long packet, lastClick, gap, scrollTime;
    static double tps, dx, dy;
    static int clicks, scroll;
    static final int[] graph = new int[30];
    static int cursor;
    public static boolean on(int id) {
        int i = HudCatalog.slot(id);
        return i >= 0 && HudLayout.enabled(i);
    }
    public static void left() {
        CombatReadings.swing();
        if (!on(44) && !on(45) && !on(46)) return;
        long now = System.nanoTime();
        gap = lastClick == 0 ? 0 : (now-lastClick)/1000000L;
        lastClick = now;
        clicks++;
    }
    public static void move(double x,double y) {
        if (on(69) || on(70)) { dx += x; dy += y; }
    }
    public static void scroll(double value) {
        if (!on(73)) return;
        scroll = Double.compare(value,0);
        scrollTime = System.nanoTime();
    }
    public static void time() {
        long now = System.nanoTime();
        if (packet != 0 && now-packet > 100000000L) {
            tps = Math.min(20,20000000000.0/(now-packet));
            if (on(17)) graph[cursor++%graph.length] = (int)Math.round(tps);
        }
        packet = now;
    }
    static void reset() {
        CombatReadings.reset();
        clicks = cursor = scroll = 0;
        packet = gap = lastClick = scrollTime = 0;
        dx = dy = tps = 0;
        java.util.Arrays.fill(graph,0);
    }
}
