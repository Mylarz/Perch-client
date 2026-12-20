package com.blossom.client.modules;

import com.blossom.client.config.BlossomConfig;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;

public class FpsTpsDisplay implements HudWidget {
    @Override public int slot() { return 0; }
    @Override public boolean visible(BlossomConfig config) { return config.fpsTpsDisplay && enabled; }

    private boolean enabled;
    private boolean available, cachedAvailable;
    private int cachedFps = -1;
    private double cachedTps = -1;
    private String label = "";
    private long    lastTimePacket = 0;
    private double  smoothedTps    = 20.0;
    private static final double ALPHA = 0.2;

    public FpsTpsDisplay(boolean enabled) { this.enabled = enabled; }

    public boolean isEnabled() { return enabled; }
    public void toggle() { enabled = !enabled; }

    public void recordTimeUpdate() {
        long now = System.currentTimeMillis();
        if (lastTimePacket != 0 && now > lastTimePacket && now - lastTimePacket <= 5000) {
            long delta = now - lastTimePacket;
            double rawTps = Math.min(20.0, 20000.0 / delta);
            smoothedTps = available ? ALPHA * rawTps + (1 - ALPHA) * smoothedTps : rawTps;
            available = true;
        } else {
            available = false;
        }
        lastTimePacket = now;
    }

    public void tick(Minecraft client) {
        if (client.level == null || System.currentTimeMillis() - lastTimePacket > 5000) {
            available = false;
            lastTimePacket = 0;
        }
    }

    @Override public int render(GuiGraphicsExtractor ctx, int x, int y) {
        if (!enabled) return y;
        Minecraft client = Minecraft.getInstance();
        Font font = client.font;
        int fps = client.getFps();
        if (fps != cachedFps || cachedTps != smoothedTps || available != cachedAvailable) {
            cachedFps = fps;
            cachedTps = smoothedTps;
            cachedAvailable = available;
            String value = available ? String.format("%.1f", smoothedTps) : "n/a";
            label = "FPS  " + fps + "    TPS  " + value;
        }
        return HudLine.draw(ctx, font, label, x, y, slot());
    }
}
