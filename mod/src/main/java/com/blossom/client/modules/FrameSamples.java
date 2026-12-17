package com.blossom.client.modules;

import java.util.Arrays;

/** HUD frame intervals, independent of simulation ticks. One fixed-size rolling window. */
public final class FrameSamples {
    private static final int CAPACITY = 1024;
    private final long[] intervals = new long[CAPACITY];
    private final long[] sorted = new long[CAPACITY];
    private long previous, refreshed;
    private int count, cursor;
    private String label = "Sampling...";

    public void reset() {
        previous = refreshed = 0;
        cursor = count = 0;
        label = "Sampling...";
    }

    public void sample(long now) {
        long dt = now - previous;
        if (previous != 0 && dt > 0) {
            intervals[cursor] = dt;
            cursor = (cursor + 1) % CAPACITY;
            if (count < CAPACITY) count++;
        }
        previous = now;
        if (count >= 100 && now - refreshed >= 1_000_000_000L) {
            refreshed = now;
            System.arraycopy(intervals, 0, sorted, 0, count);
            Arrays.sort(sorted, 0, count);
            int slowest = (count + 99) / 100;
            long sum = 0;
            for (int i = count - slowest; i < count; i++) sum += sorted[i];
            long low = Math.round(slowest * 1_000_000_000.0 / sum);
            double p99 = Math.round(sorted[count - 1 - count / 100] / 100_000.0) / 10.0;
            label = "1% low " + low + "  P99 " + p99 + " ms";
        }
    }

    public String label() { return label; }
    public int count() { return count; }
    public long recent(int age) {
        if (age < 0 || age >= count) return 0;
        return intervals[(cursor + CAPACITY - 1 - age) % CAPACITY];
    }
}
