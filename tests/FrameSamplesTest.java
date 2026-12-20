import com.blossom.client.modules.FrameSamples;

import com.blossom.client.modules.HudValues;

public class FrameSamplesTest {
    public static void main(String[] args) {
        HudValues values = new HudValues(37);
        assert values.changed(5, 0, 0, 0);
        assert !values.changed(5, 0, 0, 0);
        assert values.changed(5, -1, 0, 0);
        assert values.changed(5, -1, 65, 0);
        assert values.changed(5, -1, 65, 1);
        assert values.changed(6, 0);
        assert !values.changed(5, -1, 65, 1);
        values.reset();
        assert values.changed(5, -1, 65, 1);
        FrameSamples f = new FrameSamples();
        long t = 1;
        f.sample(t);
        for (int i = 0; i < 100; i++) f.sample(t += 10_000_000);
        assert f.label().equals("1% low 100  P99 10.0 ms") : f.label();
        f.reset();
        f.sample(t);
        for (int i = 0; i < 99; i++) f.sample(t += 10_000_000);
        f.sample(t += 50_000_000);
        assert f.label().equals("1% low 20  P99 10.0 ms") : f.label();
        for (int i = 0; i < 2048; i++) f.sample(t += 5_000_000);
        assert f.count() == 1024;
        assert f.recent(0) == 5_000_000;
        assert f.recent(1024) == 0;
        f.reset();
        assert f.count() == 0 && f.recent(0) == 0;
        f.sample(t, false);
        for (int i = 0; i < 1440; i++) f.sample(t += 6_944_444L, false);
        assert f.count() == 1024 && f.label().equals("Sampling...");
        for (int i = 0; i < 64; i++) assert f.bar(i) == 6;
        f.sample(t += 16_666_667L, false);
        f.sample(t += 16_666_668L, false);
        f.sample(t += 80_000_000L, false);
        assert f.bar(0) == -30 && f.bar(1) == -16 && f.bar(2) == 16;
        f.sample(t += 500_000L, true);
        assert f.bar(0) == 1 && !f.label().equals("Sampling...");
        f.reset();
        f.sample(1, false);
        f.sample(5_000_001, false);
        assert f.prepareGraph(5_000_001) == 1;
        f.sample(40_000_001, false);
        assert f.prepareGraph(40_000_001) == 1 && f.graphBar(0) == 5;
        assert f.prepareGraph(55_000_001) == 2 && f.graphBar(0) == -30;
        f.reset();
        assert f.prepareGraph(55_000_002) == 0;
        for (int i = 0; i <= 64; i++) f.sample(1L + i * 5_000_000L, false);
        assert f.prepareGraph(400_000_000L) == 1;
        assert f.graphEnd(0) == 128 && f.graphBar(0) == 5;
        f.sample(340_000_001L, false);
        assert f.prepareGraph(450_000_000L) == 2;
        assert f.graphEnd(0) == 2 && f.graphEnd(1) == 128;
        f.reset();
        f.sample(1L, false);
        long now = 1;
        for (int n = 0; n < 64; n++)
            f.sample(now += (n == 62 ? 28 : 5 + n % 2) * 1_000_000L, false);
        String label = f.label();
        int runs = f.prepareGraph(now, 100_000_000L);
        assert runs <= 16 && f.graphBar(0) == -28 && f.graphEnd(runs - 1) == 128;
        assert f.count() == 64 && label.equals(f.label());
        assert f.prepareGraph(now + 100_000_000L) == 64;
        var random = new java.util.Random(27);
        for (int n = 100; n <= 1024; n++) {
            f.reset();
            t = 1;
            f.sample(t, false);
            long[] times = new long[n];
            for (int i = 0; i < n; i++) {
                times[i] = (1L + random.nextInt(50)) * 1_000_000;
                f.sample(t += times[i], i == n - 1);
            }
            java.util.Arrays.sort(times);
            int k = (n + 99) / 100;
            long sum = 0;
            for (int i = n - k; i < n; i++) sum += times[i];
            long low = Math.round(k * 1_000_000_000.0 / sum);
            double p99 = times[n - 1 - n / 100] / 1_000_000.0;
            assert f.label().equals("1% low " + low + "  P99 " + p99 + " ms") : n;
        }
        System.out.println("20 Hz graph cache and 925 comparisons against full sort passed");
        System.out.println("Graph-only mode, slow frames and bar limits passed");
        System.out.println("Stable cadence, outlier, wraparound and reset passed");
    }
}
