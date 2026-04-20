package com.blossom.client.hud;

import com.blossom.client.util.RenderUtil;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.render.RenderTickCounter;

/**
 * Displays the player's current attack reach distance.
 * In vanilla 1.21.4 the reach is 3.0 blocks in survival and 4.5 in creative.
 */
public class ReachDisplay {

    public void render(DrawContext ctx, RenderTickCounter ticker, int x, int y) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client.player == null || client.interactionManager == null) return;

        TextRenderer tr = client.textRenderer;

        double reach = client.interactionManager.getAttackReachDistance(client.player);
        String val = String.format("%.1f", reach) + "b";

        RenderUtil.drawHudPanel(ctx, x, y, 72, 14);
        RenderUtil.drawLabel(ctx, tr, "REACH", x + 4, y + 3);
        RenderUtil.drawValue(ctx, tr, val, x + 38, y + 3);
    }
}
