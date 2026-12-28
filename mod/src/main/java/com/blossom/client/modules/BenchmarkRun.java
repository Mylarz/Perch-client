package com.blossom.client.modules;

import java.nio.file.Files;
import java.nio.file.StandardOpenOption;
import java.util.Locale;

/** The render thread hands this buffer to one writer on completion. */
final class BenchmarkRun {
    final long[] frames = new long[240000];
    final long[] time, calls, slow, worst;
    final int[] pressure=new int[242],p99=new int[242],spikes=new int[242];
    final double[] jitter=new double[242];
    String graphics="", game="", scene="", settings="";
    BenchmarkRun(int slots) {
        time = new long[slots];
        calls = new long[slots];
        slow=new long[slots]; worst=new long[slots];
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

    static final java.util.Set<String> PROFILE_EVENTS = java.util.Set.of(
        "jdk.GarbageCollection","jdk.GCPhasePause","jdk.GCHeapSummary","jdk.ObjectAllocationSample",
        "jdk.ExecutionSample","jdk.CPULoad","jdk.ThreadPark","jdk.JavaMonitorEnter","jdk.DataLoss");

    // Other simultaneous recordings share JVM events. Reject unexpected events before publication.
    private static void publish(jdk.jfr.Recording trace, java.nio.file.Path output) throws java.io.IOException {
        var tmp = Files.createTempFile(output.getParent(),".perch-",".tmp");
        try {
            trace.dump(tmp);
            try (var reader = new jdk.jfr.consumer.RecordingFile(tmp)) {
                while (reader.hasMoreEvents()) {
                    if (!PROFILE_EVENTS.contains(reader.readEvent().getEventType().getName()))
                        throw new java.io.IOException("Unexpected JFR events. Close other profilers and retry.");
                }
            }
            Files.move(tmp,output);
        } finally { Files.deleteIfExists(tmp); }
    }

    void profile() {
        recording = java.util.concurrent.CompletableFuture.supplyAsync(() -> {
            try {
                // Never enable command-line, environment, properties, process or file events.
                var trace = new jdk.jfr.Recording();
                try {
                    for (String event : PROFILE_EVENTS) trace.enable(event);
                    trace.enable("jdk.ExecutionSample").withPeriod(java.time.Duration.ofMillis(20));
                    trace.enable("jdk.CPULoad").withPeriod(java.time.Duration.ofSeconds(1));
                    trace.enable("jdk.ThreadPark").withThreshold(java.time.Duration.ofMillis(20));
                    trace.enable("jdk.JavaMonitorEnter").withThreshold(java.time.Duration.ofMillis(20));
                    trace.setMaxSize(64L << 20);
                    trace.enable("jdk.ObjectAllocationSample").with("throttle","100/s");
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

    private long firstBytes=-1,lastBytes=-1;
    private String allocationRate() {
        if (points<2 || firstBytes<0 || lastBytes<firstBytes || elapsed[points-1]<=elapsed[0]) return "";
        return String.format(Locale.ROOT,"%.2f",(lastBytes-firstBytes)*1000.0/1048576/(elapsed[points-1]-elapsed[0]));
    }

    void sample(int index) {
        if (java.lang.management.ManagementFactory.getThreadMXBean() instanceof com.sun.management.ThreadMXBean threads &&
            threads.isThreadAllocatedMemorySupported() && threads.isThreadAllocatedMemoryEnabled()) {
            lastBytes=threads.getTotalThreadAllocatedBytes();
            if (index==0) firstBytes=lastBytes;
        }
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
                memory.write("elapsed_ms,used_heap_bytes,gc_ms,process_cpu_ns,last_collection_pool_bytes,pressure,window_p99_ms,variance_ms2,stalls_4s\n");
                for (int i=0; i<points; i++) memory.write(elapsed[i]+","+heap[i]+","+gcTime[i]+","+cpu[i]+","+collected[i]+","+pressure[i]+","+p99[i]+","+jitter[i]+","+spikes[i]+"\n");
            }
            int stalls = 0;
            for (int i=0; i<count; i++) if (frames[i] > 50_000_000L) stalls++;
            String summary = "frames,avg_fps,low_1,low_0_1,p50_ms,p99_ms,max_ms,peak_heap_mib,gc_ms,target_fps,preset,backend_requested,backend_active,p95_ms,stalls_50ms,chunk_loads,first_chunk_ms,peak_pressure,jfr,os,startup_ms,game,gpu_driver,allocated_mib_per_s,scene,settings,perch_version\n"
                + RunMetrics.summarize(frames, count) + "," + (peak >> 20) + "," + gc + "," + target + ","
                + System.getProperty("perch.preset","custom") + "," + System.getProperty("perch.backend","default") + "," + backend.replaceAll("[^A-Za-z0-9._ -]", "") + ","
                + (frames[(count*95-1)/100]/1e6) + "," + stalls + "," + chunkLoads + "," + firstChunk + ","
                + peakPressure + "," + (recording != null) + "," + System.getProperty("os.name","").replace(","," ") + "," + startup + "," + game.replaceAll("[^a-zA-Z0-9._-]","") + "," + graphics.replaceAll("[^a-zA-Z0-9._ /()-]","") + "," + allocationRate() + "," + scene + "," + settings + ",1.1.0-rc.1\n";
            StringBuilder widgets = new StringBuilder("slot,draws,mean_cpu_us,total_cpu_ms,max_us,over_100us\n");
            for (int i=0; i<calls.length; i++) if (calls[i]>0)
                widgets.append(String.format(Locale.ROOT,"%d,%d,%.3f,%.3f,%.3f,%d%n", i,calls[i],time[i]/1e3/calls[i],time[i]/1e6,worst[i]/1e3,slow[i]));
            Files.writeString(dir.resolve(name+"-widgets.csv"), widgets, StandardOpenOption.CREATE_NEW);
            Files.writeString(dir.resolve(name+".csv"), summary, StandardOpenOption.CREATE_NEW);
            if (recording != null) {
                try (var trace = recording.join()) {
                    if (trace.getState() == jdk.jfr.RecordingState.RUNNING) trace.stop();
                    publish(trace,dir.resolve(name+".jfr"));
                }
            }
        } catch (java.io.IOException e) { throw new java.io.UncheckedIOException(e); }
        finally { cancel(); }
    }
}
