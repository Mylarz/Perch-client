package com.blossom.client.modules;

/** Decisions use elapsed time, so high refresh monitors do not change the recovery delay. */
public final class FramePolicy {
    private final int requested;
    private int effective;
    private long budget;
    private final int[] histogram = new int[501];
    private final long[] recent = new long[128];
    private int head, spikes, p95, p99;
    private long intervention, hold;
    private double baseline, sum;
    private int windows;
    private double squares, variance;
    public int p95Millis() { return p95; }
    public int p99Millis() { return p99; }
    public double varianceMillis() { return variance; }
    public int recentSpikes() { return spikes; }
    private long previous, window, total;
    private int count, misses, healthy, level, particles;

    public FramePolicy(int fps) {
        requested = fps;
        limits(0, 0);
    }

    public int target() { return effective; }

    public void limits(int cap, int vsyncHz) {
        int fps = requested;
        if (cap > 0 && cap < 260) fps = Math.min(fps, cap);
        if (vsyncHz > 0) fps = Math.min(fps, vsyncHz);
        if (fps == effective) return;
        effective = fps;
        budget = fps > 0 ? 1_000_000_000L / fps : 0;
        reset();
    }

    public int level() { return level; }

    public void reset() {
        head = spikes = p95 = p99 = 0;
        squares = variance = 0;
        intervention = hold = 0; sum=0; windows=0;
        if (count != 0) java.util.Arrays.fill(histogram,0);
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
        double ms = dt / 1e6;
        squares += ms * ms;
        histogram[(int)Math.ceil(ms)]++;
        while (spikes > 0 && now - recent[head] > 4_000_000_000L) {
            head = (head + 1) % recent.length;
            spikes--;
        }
        if (dt > Math.max(50_000_000L, 2 * budget)) {
            if(spikes==recent.length){head=(head+1)%recent.length;spikes--;}
            recent[(head + spikes) % recent.length] = now;
            spikes++;
        }
        if (dt > budget * 11 / 10) misses++;
        if (now - window < 500_000_000L) return;
        int seen = 0;
        p95 = 0;
        for (int i=1;i<histogram.length;i++) {
            seen += histogram[i];
            if (p95==0 && seen*100 >= count*95) p95=i;
            if (seen*100 >= count*99) { p99=i; break; }
        }
        double mean = total / 1e6 / count;
        variance = Math.max(0, squares/count - mean*mean);
        boolean jitter = misses>=3 && p95*1e6 > budget*1.35 && mean > budget/1e6 && variance > 1;
        boolean late=spikes>=3 || jitter || (misses>=2 && misses*4>=count && total>budget*count*105/100);
        if (late && now >= hold) {
            if (level==0) {baseline=mean; intervention=now; windows=0; sum=0;}
            level=Math.min(3,level+1);
            // Give sustained reductions time to work. Release a stage if throughput never improved.
            if (level==3) {
                windows++; sum+=mean;
                if (now-intervention>=8_000_000_000L && windows>=8 && sum/windows>=baseline*0.98) {
                    level=2; hold=now+5_000_000_000L;
                    intervention=now; baseline=mean; sum=0; windows=0;
                }
            }
            healthy = 0;
        } else if (misses * 10 <= count && total <= budget * count * 103 / 100) {
            if (++healthy >= 5) { level = Math.max(0, level - 1); healthy = 0; }
        } else healthy = 0;
        java.util.Arrays.fill(histogram,0);
        squares = 0;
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
