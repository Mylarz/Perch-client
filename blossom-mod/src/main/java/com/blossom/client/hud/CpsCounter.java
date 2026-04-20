package com.blossom.client.hud;

import com.blossom.client.util.RenderUtil;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.render.RenderTickCounter;

import java.util.ArrayDeque;
import java.util.Deque;

/**
 * Clicks-per-second counter.
 * Counts left-click attacks registered through
 * {@link com.blossom.client.mixin.ClientPlayerInteractionManagerMixin}.
 */
public class CpsCounter {

    private static final long WINDOW_MS = 1000L;

    private final Deque<Long> clicks = new ArrayDeque<>();

    /** Called by the mixin every time the player attacks. */
    public void registerClick() {
        clicks.addLast(System.currentTimeMillis());
    }

    /** Prune old clicks and return current CPS. */
    public int getCps() {
        long now = System.currentTimeMillis();
        while (!clicks.isEmpty() && now - clicks.peekFirst() > WINDOW_MS) {
            clicks.pollFirst();
        }
        return clicks.size();
    }

    public void render(DrawContext ctx, RenderTickCounter ticker, int x, int y) {
        MinecraftClient client = MinecraftClient.getInstance();
        TextRenderer tr = client.textRenderer;

        int cps = getCps();
        RenderUtil.drawHudPanel(ctx, x, y, 58, 14);
        RenderUtil.drawLabel(ctx, tr, "CPS", x + 4, y + 3);
        RenderUtil.drawValue(ctx, tr, String.valueOf(cps), x + 26, y + 3);
    }
}
