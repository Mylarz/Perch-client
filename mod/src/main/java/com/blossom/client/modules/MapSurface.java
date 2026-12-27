package com.blossom.client.modules;

import java.util.Arrays;

/** Client-thread cache of opaque 3x3 map cells. Zero means an unknown column. */
final class MapSurface {
    static final int SIDE = 24;
    static final int CELLS = SIDE * SIDE;
    private static final int STEP = 3;
    private int[] cells = new int[CELLS], scratch = new int[CELLS];
    private final int[] column = new int[SIDE];
    private final int[] colors = new int[CELLS];
    private final byte[] left = new byte[CELLS], top = new byte[CELLS];
    private final byte[] right = new byte[CELLS], bottom = new byte[CELLS];
    private int count;
    private boolean dirty;

    void set(int index, int color) {
        if (cells[index] == color) return;
        cells[index] = color;
        dirty = true;
    }

    void clear() {
        Arrays.fill(cells, 0);
        count = 0;
        dirty = false;
    }

    void shift(int dx, int dz) {
        if (dx == 0 && dz == 0) return;
        if (Math.abs(dx) >= SIDE || Math.abs(dz) >= SIDE) {
            clear();
            return;
        }
        Arrays.fill(scratch, 0);
        int start = Math.max(0, -dx);
        int width = SIDE - Math.abs(dx);
        for (int z = Math.max(0, -dz); z < Math.min(SIDE, SIDE - dz); z++) {
            int target = z * SIDE + start;
            System.arraycopy(cells, target + dz * SIDE + dx, scratch, target, width);
        }
        int[] old = cells;
        cells = scratch;
        scratch = old;
        dirty = true;
    }

    // Only a changed sample or a move needs a new draw list. Merge vertically
    // when adjacent rows have exactly the same run, without covering holes.
    void prepare() {
        if (!dirty) return;
        dirty = false;
        count = 0;
        Arrays.fill(column, -1);
        for (int row = 0; row < SIDE; row++) {
            int offset = row * SIDE;
            for (int x = 0; x < SIDE;) {
                int color = cells[offset + x];
                int end = x + 1;
                while (end < SIDE && cells[offset + end] == color) end++;
                if (color != 0) {
                    int run = column[x];
                    if (run < 0 || bottom[run] != row * STEP || right[run] != end * STEP || colors[run] != color) {
                        run = column[x] = count++;
                        colors[run] = color;
                        left[run] = (byte)(x * STEP);
                        top[run] = (byte)(row * STEP);
                        right[run] = (byte)(end * STEP);
                    }
                    bottom[run] = (byte)((row + 1) * STEP);
                }
                x = end;
            }
        }
    }

    int count() { return count; }
    int color(int i) { return colors[i]; }
    int left(int i) { return left[i]; }
    int right(int i) { return right[i]; }
    int top(int i) { return top[i]; }
    int bottom(int i) { return bottom[i]; }
}
