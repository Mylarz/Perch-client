package com.blossom.client.modules;

import com.blossom.client.BlossomClient;
import com.blossom.client.GameGui;
import com.blossom.client.HudLayout;
import net.minecraft.client.CloudStatus;
import net.minecraft.client.Minecraft;
import net.minecraft.server.level.ParticleStatus;
import net.minecraft.network.chat.Component;
import net.fabricmc.loader.api.FabricLoader;
import java.lang.management.ManagementFactory;
import java.util.concurrent.CompletableFuture;

public final class Performance {
    private Performance() {}
    private static final int target = Integer.getInteger("perch.target", 0);
    private static final FramePolicy policy = new FramePolicy(target);
    private static final long SECOND = 1_000_000_000L;
    private static BenchmarkRun run;
    private static java.lang.ref.WeakReference<Object> world = new java.lang.ref.WeakReference<>(null);
    private static boolean writing;

    public static void configure(Minecraft mc) {
        String preset = System.getProperty("perch.preset", "custom");
        int[] values = switch (preset) {
            case "maximum" -> new int[]{6, 5, 50, 0, 0, 0, 0};
            case "competitive" -> new int[]{8, 5, 75, 0, 0, 0, 0};
            case "balanced" -> new int[]{12, 8, 100, 1, 1, 1, 2};
            case "quality" -> new int[]{20, 12, 125, 2, 1, 2, 5};
            default -> null;
        };
        if (values == null) return;
        var o = mc.options;
        o.renderDistance().set(values[0]);
        o.simulationDistance().set(values[1]);
        o.entityDistanceScaling().set(values[2]/100.0);
        o.particles().set(new ParticleStatus[]{ParticleStatus.MINIMAL,ParticleStatus.DECREASED,ParticleStatus.ALL}[values[3]]);
        o.entityShadows().set(values[4] != 0);
        o.cloudStatus().set(new CloudStatus[]{CloudStatus.OFF,CloudStatus.FAST,CloudStatus.FANCY}[values[5]]);
        o.biomeBlendRadius().set(values[6]);
        o.save();
    }

    public static int pressure() { return policy.level(); }
    public static boolean skipDecoration(double distanceSq) { return policy.skipDecoration(distanceSq); }

    private static void message(Minecraft mc, String text) {
        GameGui.notice(mc, Component.literal(text));
    }

    public static void tick(Minecraft mc, boolean toggle) {
        policy.tick();
        if (world.get() != mc.level) {
            policy.reset();
            world = new java.lang.ref.WeakReference<>(mc.level);
            run = null;
        }
        if (!toggle || mc.player == null) return;
        if (writing) { message(mc, "Saving the previous run"); return; }
        if (run != null) { run = null; message(mc, "Benchmark cancelled"); return; }
        run = new BenchmarkRun(HudLayout.COUNT);
        message(mc, "Benchmark: 15s warmup, then 60s recording. Press again to cancel.");
    }

    public static long startWidget() {
        return run != null && run.start != 0 ? System.nanoTime() : 0;
    }

    public static void endWidget(int id, long start) {
        if (start == 0 || run == null) return;
        run.time[id] += System.nanoTime() - start;
        run.calls[id]++;
    }

    public static void frame(Minecraft mc) {
        if (target == 0 && run == null) return;
        if (mc.level == null || mc.player == null || GameGui.screen(mc) != null || !mc.isWindowActive() || mc.isPaused()) {
            policy.reset();
            if (run != null) { run = null; message(mc, "Benchmark stopped: menu, pause or focus change"); }
            return;
        }
        long now = System.nanoTime();
        policy.frame(now);
        BenchmarkRun current = run;
        if (current == null || now < current.ready) return;
        if (current.start == 0) {
            message(mc, "Recording 60 seconds");
            current.gcStart = gcMillis();
            current.start = current.previous = System.nanoTime();
            return;
        }
        if (current.count == current.frames.length) {
            run = null;
            message(mc, "Benchmark stopped: frame buffer full");
            return;
        }
        current.frames[current.count++] = now - current.previous;
        current.previous = now;
        if (now >= current.nextMemory) {
            Runtime rt = Runtime.getRuntime();
            long heap = rt.totalMemory() - rt.freeMemory();
            current.peak = Math.max(current.peak, heap);
            if (current.points < current.heap.length) {
                current.elapsed[current.points] = (now-current.start)/1_000_000;
                current.heap[current.points++] = heap;
            }
            current.nextMemory = now + SECOND / 4;
        }
        if (now - current.start < 60 * SECOND) return;
        run = null;
        writing = true;
        long gc = gcMillis() - current.gcStart;
        String backend = GameGui.backend();
        var directory = FabricLoader.getInstance().getGameDir();
        CompletableFuture.runAsync(() -> current.save(directory, gc, target, backend)).whenComplete((ok, error) -> mc.execute(() -> {
            writing = false;
            if (error != null) BlossomClient.LOGGER.warn("Benchmark export failed", error);
            message(mc, error == null ? "Saved to perch-benchmarks" : "Benchmark export failed. Check latest.log");
        }));
    }

    private static long gcMillis() {
        long ms = 0;
        for (var bean : ManagementFactory.getGarbageCollectorMXBeans()) ms += Math.max(0, bean.getCollectionTime());
        return ms;
    }
}
