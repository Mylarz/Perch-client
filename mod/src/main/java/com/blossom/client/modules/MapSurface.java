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
    private long revision;
    private final int[] pending = new int[CELLS];
    private final boolean[] queued = new boolean[CELLS];
    private int size, cursor;

    void queue(int index) {
        if (queued[index]) return;
        queued[index] = true;
        pending[size++] = index;
    }

    void chunk(int chunkX,int chunkZ,int centerX,int centerZ,int scale) {
        // Convert the inclusive block range to map indices, also west and north of zero.
        int x0 = Math.floorDiv(chunkX*16-1,scale)+1-centerX+SIDE/2;
        int x1 = Math.floorDiv(chunkX*16+15,scale)-centerX+SIDE/2;
        int z0 = Math.floorDiv(chunkZ*16-1,scale)+1-centerZ+SIDE/2;
        int z1 = Math.floorDiv(chunkZ*16+15,scale)-centerZ+SIDE/2;
        for (int z=Math.max(0,z0);z<=Math.min(SIDE-1,z1);z++)
            for (int x=Math.max(0,x0);x<=Math.min(SIDE-1,x1);x++) queue(z*SIDE+x);
    }

    long revision() { return revision; }
    int pixel(int index) { return cells[index]; }
    boolean refreshing() { return size != 0; }

    int next() {
        if (size != 0) {
            int k = pending[--size];
            queued[k] = false;
            return k;
        }
        cursor = (cursor + 73) % CELLS;
        return cursor;
    }

    private void prioritizeUnknown() {
        size = 0;
        Arrays.fill(queued,false);
        for (int i=0; i<CELLS; i++) {
            int k = (i * 73) % CELLS;
            if (cells[k] == 0) queue(k);
        }
    }

    void set(int index, int color) {
        if (cells[index] == color) return;
        cells[index] = color;
        revision++;
        dirty = true;
    }

    void clear() {
        Arrays.fill(cells, 0);
        revision++;
        prioritizeUnknown();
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
        prioritizeUnknown();
        revision++;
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
