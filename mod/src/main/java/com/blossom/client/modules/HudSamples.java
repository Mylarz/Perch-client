package com.blossom.client.modules;

/** Fixed storage for one-second observations. */
final class HudSamples {
    private final int[] fps = new int[60], ping = new int[30];
    private int next, size, cursor, used;
    int average, min, max, latency;
    private int consecutive;
    private final int[] heights = new int[30], ends = new int[30];
    private int runs;

    void clear() {
        next = size = cursor = used = consecutive = runs = 0;
        latency = -1;
    }

    void fps(int value) {
        fps[next] = value;
        next = (next + 1) % fps.length;
        size = Math.min(size + 1, fps.length);
        min = max = value;
        long sum = 0;
        for (int i = 0; i < size; i++) {
            sum += fps[i];
            min = Math.min(min, fps[i]);
            max = Math.max(max, fps[i]);
        }
        average = (int)((sum + size / 2) / size);
    }

    void ping(int value) {
        latency = value;
        consecutive = value >= 200 ? Math.min(2, consecutive + 1) : 0;
        if (value < 0) {
            cursor = used = runs = 0;
            return;
        }
        ping[cursor] = value;
        cursor = (cursor + 1) % ping.length;
        used = Math.min(used + 1, ping.length);
        // Prepare the compact graph once per observation. Sign encodes the alert color.
        runs = 0;
        for (int i=0; i<used; i++) {
            int ms = recent(i);
            int height = Math.clamp(ms / 15, 1, 18) * (ms >= 200 ? -1 : 1);
            if (runs == 0 || heights[runs-1] != height) heights[runs++] = height;
            ends[runs-1] = i+1;
        }
    }

    int runs() { return runs; }
    int height(int run) { return heights[run]; }
    int end(int run) { return ends[run]; }
    boolean slow() { return consecutive == 2; }
    int count() { return used; }
    int recent(int age) { return ping[(cursor + ping.length - 1 - age) % ping.length]; }
}
