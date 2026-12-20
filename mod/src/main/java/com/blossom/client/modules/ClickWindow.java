package com.blossom.client.modules;

/** Grow only at peak concurrency. No boxed timestamps or fixed CPS limit. */
final class ClickWindow {
    private long[] times = new long[32];
    private int first, size;

    int size() { return size; }

    void add(long now) {
        if (size == times.length) {
            expire(now);
            if (size == times.length) {
                long[] next = new long[size * 2];
                System.arraycopy(times, first, next, 0, size - first);
                System.arraycopy(times, 0, next, size - first, first);
                first = 0;
                times = next;
            }
        }
        times[(first + size) & (times.length - 1)] = now;
        size++;
    }

    void expire(long now) {
        while (size != 0 && now - times[first] > 1_000_000_000L) {
            first = (first + 1) & (times.length - 1);
            size--;
        }
    }
}
