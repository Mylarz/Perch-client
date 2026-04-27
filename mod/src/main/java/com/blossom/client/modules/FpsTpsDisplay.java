package com.blossom.client.modules;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;

public class FpsTpsDisplay {

    private boolean enabled;
    private long    lastTimePacket = 0;
    private double  smoothedTps    = 20.0;
    private static final double ALPHA = 0.2;

    public FpsTpsDisplay(boolean enabled) { this.enabled = enabled; }

    public boolean isEnabled() { return enabled; }
    public void toggle() { enabled = !enabled; }

    public void recordTimeUpdate() {
        long now = System.currentTimeMillis();
        if (lastTimePacket != 0) {
            long delta = now - lastTimePacket;
            double rawTps = Math.min(20.0, 20000.0 / delta);
            smoothedTps = ALPHA * rawTps + (1 - ALPHA) * smoothedTps;
        }
        lastTimePacket = now;
    }

    public void tick(Minecraft client) {
        if (System.currentTimeMillis() - lastTimePacket > 5000) smoothedTps = 20.0;
    }

    public int render(GuiGraphicsExtractor ctx, int x, int y) {
        if (!enabled) return y;
        Minecraft client = Minecraft.getInstance();
        Font font = client.font;
        int fps = client.getFps();
        String fpsColor = fps >= 60 ? "§a" : fps >= 30 ? "§e" : "§c";
        String tpsColor = smoothedTps >= 18 ? "§a" : smoothedTps >= 10 ? "§e" : "§c";
        ctx.text(font, String.format("§7FPS %s%d  §7TPS %s%.1f", fpsColor, fps, tpsColor, smoothedTps), x, y, 0xFFFFFF, true);
        return y + font.lineHeight + 2;
    }
}
