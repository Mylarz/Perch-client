package com.blossom.client.modules;

import com.blossom.client.config.BlossomConfig;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;

public class ComboCounter implements HudWidget {
    @Override public int slot() { return 2; }
    @Override public boolean visible(BlossomConfig config) { return config.comboCounter && enabled && combo > 1; }

    private boolean enabled;
    private int  combo        = 0;
    private int  bestCombo    = 0;
    private long lastHitTime  = 0;
    private String currentLabel = "", bestLabel = "";
    private static final long RESET_WINDOW_MS = 3000L;


    public ComboCounter(boolean enabled) { this.enabled = enabled; }

    public boolean isEnabled() { return enabled; }
    public int  getCombo()     { return combo; }
    public void toggle()       { enabled = !enabled; }

    public void recordHit() {
        if (!enabled) return;
        long now = System.currentTimeMillis();
        if (now - lastHitTime > RESET_WINDOW_MS) combo = 0;
        combo++;
        lastHitTime  = now;
        currentLabel = "Combo  " + combo + "x";
        if (combo > bestCombo) {
            bestCombo = combo;
            bestLabel = "Best  " + bestCombo + "x";
        }
    }

    public void reset() { combo = 0; }

    public void tick(Minecraft client) {
        if (!enabled) return;
        if (combo > 0 && System.currentTimeMillis() - lastHitTime > RESET_WINDOW_MS) combo = 0;
    }

    @Override public int render(GuiGraphicsExtractor ctx, int x, int y) {
        if (!enabled || combo < 2) return y;
        Font font = Minecraft.getInstance().font;
        int next = HudLine.draw(ctx, font, currentLabel, x, y, slot());
        return bestCombo > 1 ? HudLine.draw(ctx, font, bestLabel, x, next, com.blossom.client.HudLayout.COUNT + 0) : next;
    }
}
