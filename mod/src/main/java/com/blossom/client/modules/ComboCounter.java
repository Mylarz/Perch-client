package com.blossom.client.modules;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;

public class ComboCounter {

    private boolean enabled;
    private int  combo        = 0;
    private int  bestCombo    = 0;
    private long lastHitTime  = 0;
    private int  displayTicks = 0;
    private static final long RESET_WINDOW_MS = 3000L;
    private static final int  DISPLAY_TICKS   = 60;

    public ComboCounter(boolean enabled) { this.enabled = enabled; }

    public boolean isEnabled() { return enabled; }
    public int  getCombo()     { return combo; }
    public void toggle()       { enabled = !enabled; }

    public void recordHit() {
        long now = System.currentTimeMillis();
        if (now - lastHitTime > RESET_WINDOW_MS) combo = 0;
        combo++;
        lastHitTime  = now;
        displayTicks = DISPLAY_TICKS;
        if (combo > bestCombo) bestCombo = combo;
    }

    public void reset() { combo = 0; displayTicks = 0; }

    public void tick(Minecraft client) {
        if (!enabled) return;
        if (combo > 0 && System.currentTimeMillis() - lastHitTime > RESET_WINDOW_MS) combo = 0;
        if (displayTicks > 0) displayTicks--;
    }

    public int render(GuiGraphicsExtractor ctx, int x, int y) {
        if (!enabled || combo < 2) return y;
        Font font = Minecraft.getInstance().font;
        int color = combo < 5 ? 0xFFFFFF : combo < 10 ? 0xFFD700 : combo < 20 ? 0xFF8C00 : 0xFF3030;
        ctx.text(font, String.format("§7Combo §r%d§7x", combo), x, y, color, true);
        if (bestCombo > 1) {
            ctx.text(font, String.format("§8Best: %dx", bestCombo), x, y + font.lineHeight + 1, 0x888888, true);
            return y + font.lineHeight * 2 + 4;
        }
        return y + font.lineHeight + 2;
    }
}
