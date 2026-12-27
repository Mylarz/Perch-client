package com.blossom.client.modules;

/** Decisions use elapsed time, so high refresh monitors do not change the recovery delay. */
public final class FramePolicy {
    private final long budget;
    private long previous, window, total;
    private int count, misses, healthy, level, particles;

    public FramePolicy(int fps) {
        budget = fps > 0 ? 1_000_000_000L / fps : 0;
    }

    public int level() { return level; }

    public void reset() {
        previous = window = total = 0;
        count = misses = healthy = level = particles = 0;
    }

    public void frame(long now) {
        if (budget == 0) return;
        long dt = now - previous;
        if (previous == 0 || dt <= 0 || dt > 500_000_000L) {
            reset();
            previous = window = now;
            return;
        }
        previous = now;
        total += dt;
        count++;
        if (dt > budget * 11 / 10) misses++;
        if (now - window < 500_000_000L) return;
        if (misses * 4 >= count && total > budget * count * 105 / 100) {
            level = Math.min(3, level + 1);
            healthy = 0;
        } else if (misses * 10 <= count && total <= budget * count * 103 / 100) {
            if (++healthy >= 5) { level = Math.max(0, level - 1); healthy = 0; }
        } else healthy = 0;
        window = now;
        count = misses = 0;
        total = 0;
    }

    public void tick() { particles = 0; }

    public boolean skipDecoration(double squaredDistance) {
        if (level == 0 || squaredDistance <= 64) return false;
        int range = 64 >> (level - 1);
        return squaredDistance > range * range || ++particles > (256 >> level);
    }
}
