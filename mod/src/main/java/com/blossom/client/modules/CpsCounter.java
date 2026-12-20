package com.blossom.client.modules;

import com.blossom.client.config.BlossomConfig;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;

public class CpsCounter implements HudWidget {
    @Override public int slot() { return 1; }
    @Override public boolean visible(BlossomConfig config) { return config.cpsCounter && enabled; }

    private String label = "CPS  0 / 0";
    private boolean enabled;
    private final ClickWindow leftClicks  = new ClickWindow();
    private final ClickWindow rightClicks = new ClickWindow();
    private int displayLeft  = 0;
    private int displayRight = 0;

    public CpsCounter(boolean enabled) { this.enabled = enabled; }

    public boolean isEnabled() { return enabled; }
    public void toggle() { enabled = !enabled; }
    public void recordLeft()  { if (enabled) leftClicks.add(System.nanoTime()); }
    public void recordRight() { if (enabled) rightClicks.add(System.nanoTime()); }

    public void tick() {
        if (leftClicks.size() == 0 && rightClicks.size() == 0) return;
        long now = System.nanoTime();
        leftClicks.expire(now);
        rightClicks.expire(now);
        if (displayLeft == leftClicks.size() && displayRight == rightClicks.size()) return;
        displayLeft  = leftClicks.size();
        displayRight = rightClicks.size();
        label = "CPS  " + displayLeft + " / " + displayRight;
    }

    @Override public int render(GuiGraphicsExtractor ctx, int x, int y) {
        if (!enabled) return y;
        Font font = Minecraft.getInstance().font;
        return HudLine.draw(ctx, font, label, x, y, slot());
    }
}
