package com.blossom.client.modules;

import com.blossom.client.config.BlossomConfig;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.phys.EntityHitResult;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;

public class ReachDisplay implements HudWidget {
    @Override public int slot() { return 3; }
    @Override public boolean visible(BlossomConfig config) { return config.reachDisplay && visible(); }

    private String lastEntity, lastName;
    private String label = "";
    private int centimeters = -1;
    private boolean enabled;
    private double  currentReach = 0.0;
    private String  targetType   = "";

    public ReachDisplay(boolean enabled) { this.enabled = enabled; }

    public boolean isEnabled() { return enabled; }
    public void toggle() { enabled = !enabled; }

    public void tick(Minecraft client) {
        if (!enabled || client.player == null || com.blossom.client.HudLayout.multiplayer()) {
            currentReach=0;
            return;
        }
        HitResult result = client.hitResult;
        if (result == null || result.getType() == HitResult.Type.MISS) {
            currentReach = 0.0; targetType = ""; return;
        }
        Vec3 eyePos = client.player.getEyePosition();
        currentReach = eyePos.distanceTo(result.getLocation());
        int nextDistance = (int)Math.round(currentReach * 100);
        if (nextDistance != centimeters) {
            centimeters = nextDistance;
            int fraction = centimeters % 100;
            label = "Reach  " + centimeters / 100 + (fraction < 10 ? ".0" : ".") + fraction + " m";
        }
        switch (result.getType()) {
            case BLOCK  -> targetType = "Block";
            case ENTITY -> {
                Entity entity = ((EntityHitResult) result).getEntity();
                String id = entity.getType().getDescriptionId();
                if (!id.equals(lastEntity)) {
                    lastEntity = id;
                    String name = id.replace("entity.minecraft.", "").replace('_', ' ');
                    lastName = name.isEmpty() ? name : Character.toUpperCase(name.charAt(0)) + name.substring(1);
                }
                targetType = lastName;
            }
            default -> targetType = "Unknown";
        }
    }

    public boolean visible() { return enabled && !com.blossom.client.HudLayout.multiplayer() && currentReach > 0; }

    @Override public int render(GuiGraphicsExtractor ctx, int x, int y) {
        if (!visible()) return y;
        Font font = Minecraft.getInstance().font;
        int next = HudLine.draw(ctx, font, label, x, y, slot());
        return targetType.isEmpty() ? next : HudLine.draw(ctx, font, targetType, x, next, com.blossom.client.HudLayout.COUNT + 1);
    }
}
