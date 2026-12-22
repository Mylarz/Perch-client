package com.blossom.client.modules;

import java.lang.management.ManagementFactory;
import java.util.concurrent.CompletableFuture;

/** One in-flight sample at most. Never access Minecraft state from the worker. */
final class SystemReadings {
    private CompletableFuture<Sample> pending;
    private record Sample(String cpu, String memory, String gc) {}
    private static final Sample EMPTY = new Sample("CPU  --", "System RAM  --", "GC  --");
    private Sample last = EMPTY;

    void poll(boolean cpu, boolean memory, boolean gc) {
        if (pending != null) {
            if (!pending.isDone()) return;
            last = pending.getNow(EMPTY);
        }
        pending = CompletableFuture.supplyAsync(() -> sample(cpu, memory, gc))
            .exceptionally(error -> EMPTY);
    }

    String cpu() { return last.cpu; }
    String memory() { return last.memory; }
    String gc() { return last.gc; }

    private static Sample sample(boolean cpu, boolean memory, boolean gc) {
        String load = EMPTY.cpu, ram = EMPTY.memory, collections = EMPTY.gc;
        if ((cpu || memory) && ManagementFactory.getOperatingSystemMXBean()
                instanceof com.sun.management.OperatingSystemMXBean os) {
            if (cpu) {
                double value = os.getCpuLoad();
                if (value >= 0) load = "CPU  " + Math.round(100 * value) + "%";
            }
            if (memory) {
                long total = os.getTotalMemorySize(), free = os.getFreeMemorySize();
                if (total > 0 && free >= 0 && free <= total)
                    ram = "System RAM  " + Math.round(100.0 * (total - free) / total) + "%";
            }
        }
        if (gc) {
            long count = 0, millis = 0;
            for (var pool : ManagementFactory.getGarbageCollectorMXBeans()) {
                count += Math.max(0, pool.getCollectionCount());
                millis += Math.max(0, pool.getCollectionTime());
            }
            collections = "GC  " + count + " / " + millis + " ms";
        }
        return new Sample(load, ram, collections);
    }
}
