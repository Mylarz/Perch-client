package com.blossom.client.modules;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.entity.Entity;
import net.minecraft.util.hit.BlockHitResult;
import net.minecraft.util.hit.EntityHitResult;
import net.minecraft.util.hit.HitResult;
import net.minecraft.util.math.Vec3d;

/**
 * Reach Display — Shows the exact distance to the block or entity the player
 * is currently looking at, updating in real time every tick.
 *
 * Uses MinecraftClient.crosshairTarget (the raycast result Minecraft already
 * computes every frame) — zero extra raycast overhead.
 */
public class ReachDisplay {

    private boolean enabled;
    private double currentReach = 0.0;
    private String targetType = "";

    public ReachDisplay(boolean enabled) {
        this.enabled = enabled;
    }

    public boolean isEnabled() { return enabled; }

    public void toggle() { enabled = !enabled; }

    /** Called every client tick */
    public void tick(MinecraftClient client) {
        if (!enabled || client.player == null) return;

        HitResult result = client.crosshairTarget;
        if (result == null || result.getType() == HitResult.Type.MISS) {
            currentReach = 0.0;
            targetType = "";
            return;
        }

        Vec3d eyePos = client.player.getEyePos();
        currentReach = eyePos.distanceTo(result.getPos());

        switch (result.getType()) {
            case BLOCK  -> targetType = "Block";
            case ENTITY -> {
                Entity entity = ((EntityHitResult) result).getEntity();
                targetType = entity.getType().getTranslationKey()
                    .replace("entity.minecraft.", "")
                    .replace("_", " ");
                // Capitalize first letter
                if (!targetType.isEmpty()) {
                    targetType = Character.toUpperCase(targetType.charAt(0)) + targetType.substring(1);
                }
            }
            default -> targetType = "Unknown";
        }
    }

    /** Renders reach HUD, returns next Y */
    public int render(DrawContext ctx, int x, int y) {
        if (!enabled || currentReach <= 0) return y;

        MinecraftClient client = MinecraftClient.getInstance();
        TextRenderer tr = client.textRenderer;

        String reachStr = String.format("§7Reach §f%.2f§7m", currentReach);
        ctx.drawTextWithShadow(tr, reachStr, x, y, 0xFFFFFF);

        if (!targetType.isEmpty()) {
            String targetStr = "§8→ " + targetType;
            ctx.drawTextWithShadow(tr, targetStr, x, y + tr.fontHeight + 1, 0x888888);
            return y + tr.fontHeight * 2 + 4;
        }
        return y + tr.fontHeight + 2;
    }
}
