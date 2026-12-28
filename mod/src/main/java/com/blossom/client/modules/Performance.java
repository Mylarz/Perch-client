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
    private static final boolean battery=Boolean.getBoolean("perch.battery");
    private static int activeTarget=target;
    private static FramePolicy policy = new FramePolicy(target);
    private static final long SECOND = 1_000_000_000L;
    private static BenchmarkRun run;
    private static java.lang.ref.WeakReference<Object> world = new java.lang.ref.WeakReference<>(null);
    private static boolean writing;
    private static final boolean adaptive=Boolean.getBoolean("perch.distance");
    private static final DistanceBudget distance=new DistanceBudget();
    public static int limitDistance(int requested){
        return adaptive && run==null && activeTarget>0 ? distance.limit(requested) : requested;
    }
    private static long nextHeap, floor=Long.MAX_VALUE,previousFloor;
    private static int samples,rising;
    private static void watchHeap(Minecraft mc,long now){
        if(now<nextHeap)return;
        nextHeap=now+5*SECOND;
        Runtime rt=Runtime.getRuntime();
        floor=Math.min(floor,rt.totalMemory()-rt.freeMemory());
        if(++samples<12)return;
        rising=previousFloor>0 && floor>previousFloor+rt.maxMemory()/40 ? rising+1:0;
        if(rising>=3 && floor>rt.maxMemory()*8/10){
            message(mc,"Heap use has risen for several minutes. Check resource packs and mods.");
            rising=0;
        }
        samples=0;previousFloor=floor;floor=Long.MAX_VALUE;
    }
    private static long poll;
    private static final java.util.List<java.lang.management.GarbageCollectorMXBean> collectors =
        ManagementFactory.getGarbageCollectorMXBeans();

    public static void configure(Minecraft mc) {
        BenchmarkRun.startup = ManagementFactory.getRuntimeMXBean().getUptime();
        String preset = System.getProperty("perch.preset", "custom");
        int[] values = switch (preset) {
            case "maximum" -> new int[]{6, 5, 50, 0, 0, 0, 0};
            case "competitive" -> new int[]{8, 5, 75, 0, 0, 0, 0};
            case "balanced" -> new int[]{12, 8, 100, 1, 1, 1, 2};
            case "quality" -> new int[]{20, 12, 125, 2, 1, 2, 5};
            case "survival" -> new int[]{14,8,100,1,1,1,2};
            case "exploration" -> new int[]{18,5,75,1,0,0,1};
            case "megabase" -> new int[]{10,6,75,0,0,0,1};
            case "creative" -> new int[]{20,6,100,1,1,1,3};
            case "shaders" -> new int[]{10,6,100,1,0,0,2};
            case "laptop" -> new int[]{8,5,75,1,0,0,1};
            case "low-end" -> new int[]{4,5,50,0,0,0,0};
            default -> null;
        };
        if (battery) mc.getFramerateLimitTracker().setFramerateLimit(Math.min(60,mc.options.framerateLimit().get()));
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

    private static long nextShaders;
    private static boolean shaders;
    static boolean shaderPressure(){return shaders && policy.level()>0;}
    public static int pressure() { return policy.level(); }
    public static boolean skipDecoration(double distanceSq) { return policy.skipDecoration(distanceSq); }

    private static void message(Minecraft mc, String text) {
        GameGui.notice(mc, Component.literal(text));
    }

    public static void chunkLoaded() {
        if (run == null || run.start == 0) return;
        if (run.chunkLoads++ == 0) run.firstChunk = (System.nanoTime()-run.start)/1_000_000L;
    }

    private static void cancel() {
        if (run != null) run.cancel();
        run = null;
    }

    public static void tick(Minecraft mc, boolean toggle) {
        int selected=HudLayout.frameTarget()<0?target:HudLayout.frameTarget();
        if (selected!=activeTarget) { distance.reset(); activeTarget=selected; policy=new FramePolicy(selected); poll=0; }
        policy.tick();
        if(activeTarget>0 && mc.player!=null){
            long now=System.nanoTime();
            if(now>=nextShaders){shaders=HudPersonal.usingShaders();nextShaders=now+5*SECOND;}
        }else shaders=false;
        if (world.get() != mc.level) {
            policy.reset();
            distance.reset();
            world = new java.lang.ref.WeakReference<>(mc.level);
            cancel();
        }
        if (mc.player!=null && mc.isWindowActive() && !mc.isPaused() && run==null) watchHeap(mc,System.nanoTime());
        if (!toggle || mc.player == null) return;
        if (writing) { message(mc, "Saving the previous run"); return; }
        if (run != null) { cancel(); message(mc, "Benchmark cancelled"); return; }
        distance.reset();
        run = new BenchmarkRun(HudLayout.COUNT);
        if (Boolean.getBoolean("perch.jfr")) run.profile();
        message(mc, "Benchmark: 15s warmup, then 60s recording. Press again to cancel.");
    }

    private static String[] costs;
    public static String cost(int slot){return costs==null || costs[slot]==null?"No F8 sample":costs[slot];}
    public static long startWidget() {
        return run != null && run.start != 0 ? System.nanoTime() : 0;
    }

    public static void endWidget(int id, long start) {
        if (start == 0 || run == null) return;
        long cost=System.nanoTime()-start;
        run.time[id] += cost;
        run.worst[id] = Math.max(run.worst[id],cost);
        if (cost > 100_000) run.slow[id]++;
        run.calls[id]++;
    }

    private static String captureSettings(Minecraft mc) {
        var w=mc.getWindow(); var o=mc.options;
        return w.getWidth()+"x"+w.getHeight()+"-"+o.renderDistance().get()+"-"+o.simulationDistance().get()
            +"-"+o.fov().get()+"-"+o.enableVsync().get()+"-"+o.framerateLimit().get()+"-"+o.entityDistanceScaling().get()+"-"+WorldScope.token(String.valueOf(HudPersonal.shaders()));
    }

    public static void frame(Minecraft mc) {
        if (activeTarget == 0 && run == null) return;
        if (mc.level == null || mc.player == null || GameGui.screen(mc) != null || !mc.isWindowActive() || mc.isPaused()) {
            policy.reset();
            if (run != null) { cancel(); message(mc, "Benchmark stopped: menu, pause or focus change"); }
            return;
        }
        long now = System.nanoTime();
        if (activeTarget > 0 && now >= poll) {
            policy.limits(mc.getFramerateLimitTracker().getFramerateLimit(), mc.options.enableVsync().get() ? mc.getWindow().getRefreshRate() : 0);
            poll = now + SECOND;
        }
        policy.frame(now);
        if(adaptive && run==null) distance.sample(now,policy.level(),policy.p95Millis(),policy.target());
        BenchmarkRun current = run;
        if (current == null || now < current.ready) return;
        if (current.start == 0) {
            message(mc, "Recording 60 seconds");
            String scope=WorldScope.id(mc);
            if(scope!=null) {
                var p=mc.player;
                current.scene=WorldScope.token(scope+"/"+mc.level.dimension()+"/"+p.getBlockX()+"/"+p.getBlockY()+"/"+p.getBlockZ()+"/"+Math.round(p.getYRot())+"/"+Math.round(p.getXRot()));
            }
            current.settings=captureSettings(mc);
            current.gcStart = gcMillis();
            current.start = current.previous = System.nanoTime();
            return;
        }
        if (current.count == current.frames.length) {
            cancel();
            message(mc, "Benchmark stopped: frame buffer full");
            return;
        }
        current.frames[current.count++] = now - current.previous;
        current.previous = now;
        current.peakPressure = Math.max(current.peakPressure, policy.level());
        if (now >= current.nextMemory) {
            Runtime rt = Runtime.getRuntime();
            long heap = rt.totalMemory() - rt.freeMemory();
            current.peak = Math.max(current.peak, heap);
            if (current.points < current.heap.length) {
                current.sample(current.points);
                current.pressure[current.points]=policy.level();
                current.jitter[current.points]=policy.varianceMillis();
                current.p99[current.points]=policy.p99Millis();
                current.spikes[current.points]=policy.recentSpikes();
                current.elapsed[current.points] = (now-current.start)/1_000_000;
                current.heap[current.points++] = heap;
            }
            current.nextMemory = now + SECOND / 4;
        }
        if (now - current.start < 60 * SECOND) return;
        run = null;
        writing = true;
        long gc = gcMillis() - current.gcStart;
        int effective = policy.target();
        if(!current.settings.equals(captureSettings(mc)))current.settings="";
        costs=new String[current.calls.length];
        for(int i=0;i<costs.length;i++) if(current.calls[i]>0)
            costs[i]=(Math.round(current.time[i]/(100.0*current.calls[i]))/10.0)+" us/draw";
        String backend = GameGui.backend();
        current.graphics=GameGui.graphics();
        current.game=FabricLoader.getInstance().getModContainer("minecraft")
            .map(mod->mod.getMetadata().getVersion().getFriendlyString()).orElse("unknown");
        var directory = FabricLoader.getInstance().getGameDir();
        CompletableFuture.runAsync(() -> current.save(directory, gc, effective, backend)).whenComplete((ok, error) -> mc.execute(() -> {
            writing = false;
            if (error != null) BlossomClient.LOGGER.warn("Benchmark export failed", error);
            message(mc, error == null ? "Saved to perch-benchmarks" : "Benchmark export failed. Check latest.log");
        }));
    }

    static long gcMillis() {
        long ms = 0;
        for (var bean : collectors) ms += Math.max(0, bean.getCollectionTime());
        return ms;
    }
}
