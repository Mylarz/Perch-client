package com.blossom.client.hud;

import com.blossom.client.util.RenderUtil;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.render.RenderTickCounter;

/**
 * Displays client FPS and server-side TPS (estimated from ping trend).
 */
public class FpsTpsDisplay {

    public void render(DrawContext ctx, RenderTickCounter ticker, int x, int y) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client.player == null) return;

        TextRenderer tr = client.textRenderer;

        int fps = MinecraftClient.getInstance().getCurrentFps();

        // TPS: approximate from network ping; real TPS requires server-side mods.
        // Show ping as a proxy (ms).
        int ping = 0;
        if (client.getNetworkHandler() != null) {
            var entry = client.getNetworkHandler()
                    .getPlayerListEntry(client.player.getUuid());
            if (entry != null) ping = entry.getLatency();
        }

        String fpsStr  = fps  + " FPS";
        String pingStr = ping + "ms";

        RenderUtil.drawHudPanel(ctx, x, y, 86, 22);
        RenderUtil.drawLabel(ctx, tr, "FPS",  x + 4, y + 3);
        RenderUtil.drawValue(ctx, tr, fpsStr,  x + 24, y + 3);
        RenderUtil.drawLabel(ctx, tr, "PING", x + 4, y + 12);
        RenderUtil.drawValue(ctx, tr, pingStr, x + 28, y + 12);
    }
}
