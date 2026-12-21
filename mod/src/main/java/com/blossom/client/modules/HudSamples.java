package com.blossom.client.modules;

/** Fixed storage for one-second observations. */
final class HudSamples {
    private final int[] fps = new int[60], ping = new int[30];
    private int next, size, cursor, used;
    int average, min, max, latency;
    private int consecutive;

    void clear() {
        next = size = cursor = used = consecutive = 0;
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
            cursor = used = 0;
            return;
        }
        ping[cursor] = value;
        cursor = (cursor + 1) % ping.length;
        used = Math.min(used + 1, ping.length);
    }

    boolean slow() { return consecutive == 2; }
    int count() { return used; }
    int recent(int age) { return ping[(cursor + ping.length - 1 - age) % ping.length]; }
}
