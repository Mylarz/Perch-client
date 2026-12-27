package com.blossom.client.modules;

public final class PerformanceChecks {
    public static void main(String[] args) throws Exception {
        if (!PerformanceChecks.class.desiredAssertionStatus()) throw new IllegalStateException("Use -ea");
        FramePolicy policy = new FramePolicy(120);
        long now = 1;
        policy.frame(now);
        for (int i=0;i<120;i++) policy.frame(now+=16_000_000);
        assert policy.level()==3;
        assert policy.skipDecoration(300);
        for (int i=0;i<32;i++) assert !policy.skipDecoration(100);
        assert policy.skipDecoration(100);
        assert !policy.skipDecoration(60);
        policy.tick();
        assert !policy.skipDecoration(100);
        for (int i=0;i<1200;i++) policy.frame(now+=8_000_000);
        assert policy.level()==0;
        policy.frame(now+=300_000_000);
        assert policy.level()==0;
        var samples = new long[1000];
        java.util.Arrays.fill(samples,10_000_000L);
        samples[0]=100_000_000L;
        assert RunMetrics.summarize(samples,1000).equals("1000,99.11,52.63,10.00,10.000,10.000,100.000");
        var root = java.nio.file.Files.createTempDirectory("perch-benchmark");
        var run = new BenchmarkRun(3);
        run.count = 2;
        run.frames[0] = 20_000_000;
        run.frames[1] = 10_000_000;
        run.calls[1] = 2;
        run.time[1] = 4000;
        run.points = 1;
        run.heap[0] = 123456;
        run.save(root, 12, 144, "Vulkan");
        var output = root.resolve("perch-benchmarks");
        try (var files = java.nio.file.Files.list(output)) {
            var paths = files.toList();
            assert paths.size()==4;
            for (var path : paths) {
                String csv = java.nio.file.Files.readString(path);
                if (csv.startsWith("frame_ns")) assert csv.replace("\r","").equals("frame_ns\n20000000\n10000000\n");
                else if (csv.startsWith("elapsed_ms")) assert csv.contains("0,123456");
                else if (csv.startsWith("slot")) assert csv.contains("1,2,2.000,0.004");
                else assert csv.contains("2,66.67,50.00,50.00") && csv.contains(",12,144,custom,default,Vulkan");
                java.nio.file.Files.delete(path);
            }
        }
        java.nio.file.Files.delete(output);
        java.nio.file.Files.delete(root);
        System.out.println("Frame policy, particle budgets, recovery and benchmark metrics passed");
    }
}
