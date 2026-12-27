package com.blossom.client.modules;

import java.nio.file.Files;
import java.nio.file.StandardOpenOption;
import java.util.Locale;

/** The render thread hands this buffer to one writer on completion. */
final class BenchmarkRun {
    final long[] frames = new long[240000];
    final long[] time, calls;
    BenchmarkRun(int slots) {
        time = new long[slots];
        calls = new long[slots];
    }
    final long ready = System.nanoTime() + 15_000_000_000L;
    long start, previous, nextMemory, peak, gcStart;
    final long[] elapsed = new long[242], heap = new long[242];
    int count, points, chunkLoads, peakPressure;
    static long startup;
    long firstChunk = -1;
    final long[] gcTime = new long[242], cpu = new long[242], collected = new long[242];
    private java.util.concurrent.CompletableFuture<jdk.jfr.Recording> recording;
    private final java.util.List<java.lang.management.MemoryPoolMXBean> pools =
        java.lang.management.ManagementFactory.getMemoryPoolMXBeans();

    void profile() {
        recording = java.util.concurrent.CompletableFuture.supplyAsync(() -> {
            try {
                var trace = new jdk.jfr.Recording(jdk.jfr.Configuration.getConfiguration("default"));
                try {
                    trace.setMaxSize(64L << 20);
                    trace.setDuration(java.time.Duration.ofSeconds(100));
                    trace.start();
                    return trace;
                } catch (RuntimeException e) { trace.close(); throw e; }
            } catch (Exception e) { throw new java.util.concurrent.CompletionException(e); }
        });
    }

    void cancel() {
        if (recording != null) recording.thenAcceptAsync(jdk.jfr.Recording::close);
    }

    void sample(int index) {
        var os = java.lang.management.ManagementFactory.getOperatingSystemMXBean();
        cpu[index] = os instanceof com.sun.management.OperatingSystemMXBean ext ? ext.getProcessCpuTime() : -1;
        gcTime[index] = Performance.gcMillis() - gcStart;
        long used = 0;
        boolean supported = false;
        for (var pool : pools) {
            if (pool.getType() != java.lang.management.MemoryType.HEAP) continue;
            var usage = pool.getCollectionUsage();
            if (usage != null) { used += usage.getUsed(); supported = true; }
        }
        collected[index] = supported ? used : -1;
    }

    void save(java.nio.file.Path root, long gc, int target, String backend) {
        try {
            var dir = Files.createDirectories(root.resolve("perch-benchmarks"));
            String name = "run-" + System.currentTimeMillis();
            // Preserve temporal order before the percentile calculation sorts the buffer.
            try (var raw = Files.newBufferedWriter(dir.resolve(name+"-frames.csv"), StandardOpenOption.CREATE_NEW)) {
                raw.write("frame_ns\n");
                for (int i=0; i<count; i++) {
                    raw.write(Long.toString(frames[i]));
                    raw.newLine();
                }
            }
            try (var memory = Files.newBufferedWriter(dir.resolve(name+"-heap.csv"), StandardOpenOption.CREATE_NEW)) {
                memory.write("elapsed_ms,used_heap_bytes,gc_ms,process_cpu_ns,last_collection_pool_bytes\n");
                for (int i=0; i<points; i++) memory.write(elapsed[i]+","+heap[i]+","+gcTime[i]+","+cpu[i]+","+collected[i]+"\n");
            }
            int stalls = 0;
            for (int i=0; i<count; i++) if (frames[i] > 50_000_000L) stalls++;
            String summary = "frames,avg_fps,low_1,low_0_1,p50_ms,p99_ms,max_ms,peak_heap_mib,gc_ms,target_fps,preset,backend_requested,backend_active,p95_ms,stalls_50ms,chunk_loads,first_chunk_ms,peak_pressure,jfr,os,startup_ms\n"
                + RunMetrics.summarize(frames, count) + "," + (peak >> 20) + "," + gc + "," + target + ","
                + System.getProperty("perch.preset","custom") + "," + System.getProperty("perch.backend","default") + "," + backend.replaceAll("[^A-Za-z0-9._ -]", "") + ","
                + (frames[(count*95-1)/100]/1e6) + "," + stalls + "," + chunkLoads + "," + firstChunk + ","
                + peakPressure + "," + (recording != null) + "," + System.getProperty("os.name","").replace(","," ") + "," + startup + "\n";
            StringBuilder widgets = new StringBuilder("slot,draws,mean_cpu_us,total_cpu_ms\n");
            for (int i=0; i<calls.length; i++) if (calls[i]>0)
                widgets.append(String.format(Locale.ROOT,"%d,%d,%.3f,%.3f%n", i,calls[i],time[i]/1e3/calls[i],time[i]/1e6));
            Files.writeString(dir.resolve(name+"-widgets.csv"), widgets, StandardOpenOption.CREATE_NEW);
            Files.writeString(dir.resolve(name+".csv"), summary, StandardOpenOption.CREATE_NEW);
            if (recording != null) {
                try (var trace = recording.join()) {
                    if (trace.getState() == jdk.jfr.RecordingState.RUNNING) trace.stop();
                    trace.dump(dir.resolve(name+".jfr"));
                }
            }
        } catch (java.io.IOException e) { throw new java.io.UncheckedIOException(e); }
        finally { cancel(); }
    }
}
