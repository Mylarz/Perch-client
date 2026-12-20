package dev.perch.sodium;

import java.util.function.LongUnaryOperator;

/** Monotonic frame timestamp in, HUD refresh period in nanoseconds out. */
public final class FrameBudget implements LongUnaryOperator {
    private static final long NORMAL = 50_000_000L, BUSY = 100_000_000L;
    private long previous;
    private int pressure;
    private boolean busy;

    @Override public long applyAsLong(long now) {
        long dt = now - previous;
        boolean reset = previous == 0 || dt <= 0 || dt > 250_000_000L;
        previous = now;
        if (reset) {
            pressure = 0;
            busy = false;
        } else {
            // Isolated hitches should not change cadence. Recover gradually.
            if (dt >= 20_000_000L) pressure = Math.min(24, pressure + 3);
            else if (dt <= 18_000_000L) pressure = Math.max(0, pressure - 1);
            if (pressure >= 18) busy = true;
            if (pressure <= 3) busy = false;
        }
        return busy ? BUSY : NORMAL;
    }
}
