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
    int count, points;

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
                memory.write("elapsed_ms,used_heap_bytes\n");
                for (int i=0; i<points; i++) memory.write(elapsed[i]+","+heap[i]+"\n");
            }
            String summary = "frames,avg_fps,low_1,low_0_1,p50_ms,p99_ms,max_ms,peak_heap_mib,gc_ms,target_fps,preset,backend_requested,backend_active\n"
                + RunMetrics.summarize(frames, count) + "," + (peak >> 20) + "," + gc + "," + target + ","
                + System.getProperty("perch.preset","custom") + "," + System.getProperty("perch.backend","default") + "," + backend.replaceAll("[^A-Za-z0-9._ -]", "") + "\n";
            StringBuilder widgets = new StringBuilder("slot,draws,mean_cpu_us,total_cpu_ms\n");
            for (int i=0; i<calls.length; i++) if (calls[i]>0)
                widgets.append(String.format(Locale.ROOT,"%d,%d,%.3f,%.3f%n", i,calls[i],time[i]/1e3/calls[i],time[i]/1e6));
            Files.writeString(dir.resolve(name+"-widgets.csv"), widgets, StandardOpenOption.CREATE_NEW);
            Files.writeString(dir.resolve(name+".csv"), summary, StandardOpenOption.CREATE_NEW);
        } catch (java.io.IOException e) { throw new java.io.UncheckedIOException(e); }
    }
}
