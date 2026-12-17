package com.blossom.client.modules;

import java.util.Arrays;

/** HUD frame intervals, independent of simulation ticks. One fixed-size rolling window. */
public final class FrameSamples {
    private static final int CAPACITY = 1024;
    private final long[] intervals = new long[CAPACITY];
    // Only the largest ceil(n/100) intervals and the P99 boundary matter.
    private final long[] tail = new long[CAPACITY / 100 + 1];
    private final int[] bars = new int[64];
    private final int[] ends = new int[bars.length];
    private long graphTime;
    private int graphSize;
    private long previous, refreshed;
    private int count, cursor;
    private String label = "Sampling...";

    public void reset() {
        previous = refreshed = 0;
        cursor = count = graphSize = 0;
        label = "Sampling...";
    }

    public void sample(long now) { sample(now, true); }

    public void sample(long now, boolean statistics) {
        long dt = now - previous;
        if (previous != 0 && dt > 0) {
            intervals[cursor] = dt;
            cursor = (cursor + 1) % CAPACITY;
            if (count < CAPACITY) count++;
        }
        previous = now;
        if (statistics && count >= 100 && (refreshed == 0 || now - refreshed >= 1_000_000_000L)) {
            refreshed = now;
            int slowest = (count + 99) / 100;
            int boundary = count / 100;
            Arrays.fill(tail, 0, boundary + 1, 0L);
            for (int i = 0; i < count; i++) {
                long value = intervals[i];
                if (value <= tail[boundary]) continue;
                int j = boundary;
                while (j > 0 && value > tail[j - 1]) {
                    tail[j] = tail[j - 1];
                    j--;
                }
                tail[j] = value;
            }
            long sum = 0;
            for (int i = 0; i < slowest; i++) sum += tail[i];
            long low = Math.round(slowest * 1_000_000_000.0 / sum);
            double p99 = Math.round(tail[boundary] / 100_000.0) / 10.0;
            label = "1% low " + low + "  P99 " + p99 + " ms";
        }
    }

    // Signed height keeps slow frames distinct even where the bars round to the same pixel.
    public int bar(int age) {
        long dt = recent(age);
        int height = (int)Math.max(1L, Math.min(30L, dt / 1_000_000L));
        return dt > 16_666_667L ? -height : height;
    }

    // Publish a consistent graph at 20 Hz while sampling every visible frame.
    public int prepareGraph(long now) {
        if (graphSize == 0 || now - graphTime >= 50_000_000L) {
            graphTime = now;
            graphSize = 0;
            int limit = Math.min(count, bars.length);
            for (int i = 0; i < limit; i++) {
                int height = bar(i);
                if (graphSize == 0 || bars[graphSize - 1] != height) bars[graphSize++] = height;
                ends[graphSize - 1] = (i + 1) * 2;
            }
        }
        return graphSize;
    }

    public int graphBar(int run) { return bars[run]; }
    public int graphEnd(int run) { return ends[run]; }

    public String label() { return label; }
    public int count() { return count; }
    public long recent(int age) {
        if (age < 0 || age >= count) return 0;
        return intervals[(cursor + CAPACITY - 1 - age) % CAPACITY];
    }
}
