package com.blossom.client.modules;

import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.MinecraftClient;
import java.util.ArrayDeque;
import java.util.Deque;

/**
 * CPS Counter — Tracks left and right mouse button clicks per second.
 *
 * Uses a sliding 1-second window via timestamp deques.
 * The MouseMixin calls recordLeft()/recordRight() on each raw click.
 * The HUD renderer calls render() each frame.
 */
public class CpsCounter {

    private boolean enabled;

    private final Deque<Long> leftClicks  = new ArrayDeque<>();
    private final Deque<Long> rightClicks = new ArrayDeque<>();

    // Smoothed display values (updated each tick, not each click)
    private int displayLeft  = 0;
    private int displayRight = 0;

    public CpsCounter(boolean enabled) {
        this.enabled = enabled;
    }

    public boolean isEnabled() { return enabled; }

    public void toggle() { enabled = !enabled; }

    /** Called by MouseMixin when left mouse button pressed */
    public void recordLeft() {
        leftClicks.addLast(System.currentTimeMillis());
    }

    /** Called by MouseMixin when right mouse button pressed */
    public void recordRight() {
        rightClicks.addLast(System.currentTimeMillis());
    }

    /** Called every client tick to purge old clicks */
    public void tick() {
        long cutoff = System.currentTimeMillis() - 1000L;
        while (!leftClicks.isEmpty()  && leftClicks.peekFirst()  < cutoff) leftClicks.pollFirst();
        while (!rightClicks.isEmpty() && rightClicks.peekFirst() < cutoff) rightClicks.pollFirst();
        displayLeft  = leftClicks.size();
        displayRight = rightClicks.size();
    }

    /** Renders the CPS HUD element, returns next available Y coordinate */
    public int render(DrawContext ctx, int x, int y) {
        if (!enabled) return y;

        MinecraftClient client = MinecraftClient.getInstance();
        TextRenderer tr = client.textRenderer;

        String text = String.format("§7CPS §f%d §7/ §f%d", displayLeft, displayRight);
        ctx.drawTextWithShadow(tr, text, x, y, 0xFFFFFF);
        return y + tr.fontHeight + 2;
    }
}
