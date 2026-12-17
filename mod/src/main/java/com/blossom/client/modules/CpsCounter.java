package com.blossom.client.modules;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import java.util.ArrayDeque;
import java.util.Deque;

public class CpsCounter {

    private String label = "CPS  0 / 0";
    private boolean enabled;
    private final Deque<Long> leftClicks  = new ArrayDeque<>();
    private final Deque<Long> rightClicks = new ArrayDeque<>();
    private int displayLeft  = 0;
    private int displayRight = 0;

    public CpsCounter(boolean enabled) { this.enabled = enabled; }

    public boolean isEnabled() { return enabled; }
    public void toggle() { enabled = !enabled; }
    public void recordLeft()  { if (enabled) leftClicks.addLast(System.nanoTime()); }
    public void recordRight() { if (enabled) rightClicks.addLast(System.nanoTime()); }

    public void tick() {
        if (leftClicks.isEmpty() && rightClicks.isEmpty()) return;
        long cutoff = System.nanoTime() - 1_000_000_000L;
        while (!leftClicks.isEmpty()  && leftClicks.peekFirst()  < cutoff) leftClicks.pollFirst();
        while (!rightClicks.isEmpty() && rightClicks.peekFirst() < cutoff) rightClicks.pollFirst();
        if (displayLeft == leftClicks.size() && displayRight == rightClicks.size()) return;
        displayLeft  = leftClicks.size();
        displayRight = rightClicks.size();
        label = "CPS  " + displayLeft + " / " + displayRight;
    }

    public int render(GuiGraphicsExtractor ctx, int x, int y) {
        if (!enabled) return y;
        Font font = Minecraft.getInstance().font;
        return HudLine.draw(ctx, font, label, x, y, 1);
    }
}
