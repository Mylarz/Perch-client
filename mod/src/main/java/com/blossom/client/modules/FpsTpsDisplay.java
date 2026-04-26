package com.blossom.client.modules;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.network.packet.s2c.play.WorldTimeUpdateS2CPacket;

/**
 * FPS/TPS Display — Shows live FPS (from MinecraftClient) and server TPS.
 *
 * TPS is calculated from the WorldTimeUpdateS2CPacket's period.
 * The ClientPlayNetworkHandlerMixin intercepts that packet and calls
 * recordTimeUpdate() here with the real-world delta to compute TPS.
 *
 * TPS formula: packets arrive every 1 second from server (20 ticks = 1 update).
 * We measure the real-world interval between those packets.
 *   TPS = 20 / (interval_ms / 1000)   capped at 20.0
 */
public class FpsTpsDisplay {

    private boolean enabled;

    // TPS tracking
    private long   lastTimePacket  = 0;
    private double smoothedTps     = 20.0;
    private static final double ALPHA = 0.2; // EMA smoothing factor

    public FpsTpsDisplay(boolean enabled) {
        this.enabled = enabled;
    }

    public boolean isEnabled() { return enabled; }

    public void toggle() { enabled = !enabled; }

    /** Called by ClientPlayNetworkHandlerMixin each time a time-update packet arrives */
    public void recordTimeUpdate() {
        long now = System.currentTimeMillis();
        if (lastTimePacket != 0) {
            long delta = now - lastTimePacket;
            double rawTps = Math.min(20.0, 20000.0 / delta); // 20 ticks per second
            smoothedTps = ALPHA * rawTps + (1 - ALPHA) * smoothedTps;
        }
        lastTimePacket = now;
    }

    /** Called every client tick */
    public void tick(MinecraftClient client) {
        // If no time packet received for > 5s, we may be in singleplayer or disconnected
        if (System.currentTimeMillis() - lastTimePacket > 5000) {
            smoothedTps = 20.0;
        }
    }

    /** Renders FPS/TPS HUD, returns next Y coordinate */
    public int render(DrawContext ctx, int x, int y) {
        if (!enabled) return y;

        MinecraftClient client = MinecraftClient.getInstance();
        TextRenderer tr = client.textRenderer;

        int fps = client.getCurrentFps();
        double tps = smoothedTps;

        // Color-code FPS: green >60, yellow >30, red <30
        String fpsColor = fps >= 60 ? "§a" : fps >= 30 ? "§e" : "§c";
        // Color-code TPS: green >18, yellow >10, red <10
        String tpsColor = tps >= 18 ? "§a" : tps >= 10 ? "§e" : "§c";

        String line = String.format("§7FPS %s%d  §7TPS %s%.1f",
            fpsColor, fps, tpsColor, tps);
        ctx.drawTextWithShadow(tr, line, x, y, 0xFFFFFF);
        return y + tr.fontHeight + 2;
    }
}
