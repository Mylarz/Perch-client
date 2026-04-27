package com.blossom.client.modules;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import java.util.ArrayDeque;
import java.util.Deque;

public class CpsCounter {

    private boolean enabled;
    private final Deque<Long> leftClicks  = new ArrayDeque<>();
    private final Deque<Long> rightClicks = new ArrayDeque<>();
    private int displayLeft  = 0;
    private int displayRight = 0;

    public CpsCounter(boolean enabled) { this.enabled = enabled; }

    public boolean isEnabled() { return enabled; }
    public void toggle() { enabled = !enabled; }
    public void recordLeft()  { leftClicks.addLast(System.currentTimeMillis()); }
    public void recordRight() { rightClicks.addLast(System.currentTimeMillis()); }

    public void tick() {
        long cutoff = System.currentTimeMillis() - 1000L;
        while (!leftClicks.isEmpty()  && leftClicks.peekFirst()  < cutoff) leftClicks.pollFirst();
        while (!rightClicks.isEmpty() && rightClicks.peekFirst() < cutoff) rightClicks.pollFirst();
        displayLeft  = leftClicks.size();
        displayRight = rightClicks.size();
    }

    public int render(GuiGraphicsExtractor ctx, int x, int y) {
        if (!enabled) return y;
        Font font = Minecraft.getInstance().font;
        ctx.text(font, String.format("§7CPS §f%d §7/ §f%d", displayLeft, displayRight), x, y, 0xFFFFFF, true);
        return y + font.lineHeight + 2;
    }
}
