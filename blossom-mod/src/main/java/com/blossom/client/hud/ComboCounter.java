package com.blossom.client.hud;

import com.blossom.client.util.RenderUtil;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.render.RenderTickCounter;

/**
 * Tracks consecutive hits without taking damage.
 * Incremented by {@link com.blossom.client.mixin.ClientPlayerInteractionManagerMixin},
 * reset when the local player takes damage (checked each tick).
 */
public class ComboCounter {

    private int combo = 0;
    private float lastHealth = -1f;

    /** Called by the mixin when the player lands a hit. */
    public void registerHit() {
        combo++;
    }

    /** Call each tick to detect when the player takes damage and reset. */
    public void tick(MinecraftClient client) {
        if (client.player == null) { lastHealth = -1f; return; }
        float hp = client.player.getHealth();
        if (lastHealth > 0 && hp < lastHealth) {
            combo = 0;
        }
        lastHealth = hp;
    }

    public int getCombo() { return combo; }

    public void render(DrawContext ctx, RenderTickCounter ticker, int x, int y) {
        MinecraftClient client = MinecraftClient.getInstance();
        TextRenderer tr = client.textRenderer;

        RenderUtil.drawHudPanel(ctx, x, y, 68, 14);
        RenderUtil.drawLabel(ctx, tr, "COMBO", x + 4, y + 3);
        RenderUtil.drawValue(ctx, tr, String.valueOf(combo), x + 40, y + 3);
    }
}
