package com.blossom.client.modules;

import java.util.Arrays;

/** Last displayed numeric values. Compare primitives before formatting labels. */
public final class HudValues {
    private final long[] first;
    private final int[] second, third;
    private final boolean[] valid;

    public HudValues(int slots) {
        first = new long[slots];
        second = new int[slots];
        third = new int[slots];
        valid = new boolean[slots];
    }

    public void reset() { Arrays.fill(valid, false); }

    public boolean changed(int slot, long a) { return changed(slot, a, 0, 0); }
    public boolean changed(int slot, long a, int b) { return changed(slot, a, b, 0); }

    public boolean changed(int slot, long a, int b, int c) {
        if (valid[slot] && first[slot] == a && second[slot] == b && third[slot] == c) return false;
        valid[slot] = true;
        first[slot] = a;
        second[slot] = b;
        third[slot] = c;
        return true;
    }
}
