package com.blossom.client.modules;

import java.util.Arrays;
import java.util.Locale;

public final class RunMetrics {
    private RunMetrics() {}

    public static String summarize(long[] frames, int count) {
        if (count < 1 || count > frames.length) throw new IllegalArgumentException("Invalid sample count");
        Arrays.sort(frames, 0, count);
        return String.format(Locale.ROOT, "%d,%.2f,%.2f,%.2f,%.3f,%.3f,%.3f", count,
            rate(frames, count, count), rate(frames, count, (count+99)/100),
            rate(frames, count, (count+999)/1000), frames[(count-1)/2]/1e6,
            frames[(count*99-1)/100]/1e6, frames[count-1]/1e6);
    }

    private static double rate(long[] frames, int count, int tail) {
        long sum = 0;
        for (int i = count-tail; i < count; i++) sum += frames[i];
        return tail * 1e9 / sum;
    }
}
