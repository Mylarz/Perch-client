package com.blossom.client.modules;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.entity.LivingEntity;
import net.minecraft.entity.damage.DamageSource;
import net.fabricmc.fabric.api.entity.event.v1.ServerEntityCombatEvents;

/**
 * Combo Counter — Tracks consecutive hits on living entities.
 *
 * The mixin AbstractClientPlayerEntityMixin hooks into the entity hurt event
 * on the client side and calls recordHit(). If no hit occurs within the
 * reset window (3 seconds), the combo resets automatically.
 */
public class ComboCounter {

    private boolean enabled;

    private int   combo       = 0;
    private int   bestCombo   = 0;
    private long  lastHitTime = 0;
    private int   displayTicks = 0;  // how long to show the combo after a hit

    private static final long RESET_WINDOW_MS  = 3000L;  // reset after 3s no hit
    private static final int  DISPLAY_TICKS    = 60;     // ~3 seconds at 20tps

    public ComboCounter(boolean enabled) {
        this.enabled = enabled;
    }

    public boolean isEnabled() { return enabled; }
    public int getCombo()      { return combo; }

    public void toggle() { enabled = !enabled; }
    public int getBestCombo()  { return bestCombo; }

    /** Called by mixin when player's attack hits a living entity */
    public void recordHit() {
        long now = System.currentTimeMillis();
        if (now - lastHitTime > RESET_WINDOW_MS) {
            combo = 0; // missed window — reset before counting this hit
        }
        combo++;
        lastHitTime = now;
        displayTicks = DISPLAY_TICKS;
        if (combo > bestCombo) bestCombo = combo;
    }

    /** Manual reset (bound to a keybind) */
    public void reset() {
        combo = 0;
        displayTicks = 0;
    }

    /** Called every client tick — auto-resets on timeout */
    public void tick(MinecraftClient client) {
        if (!enabled) return;
        if (combo > 0 && System.currentTimeMillis() - lastHitTime > RESET_WINDOW_MS) {
            combo = 0;
        }
        if (displayTicks > 0) displayTicks--;
    }

    /** Renders combo streak HUD element. Returns next Y. */
    public int render(DrawContext ctx, int x, int y) {
        if (!enabled || combo < 2) return y;

        MinecraftClient client = MinecraftClient.getInstance();
        TextRenderer tr = client.textRenderer;

        // Animate color: white → yellow → red as combo grows
        int color;
        if (combo < 5)       color = 0xFFFFFF;
        else if (combo < 10) color = 0xFFD700;
        else if (combo < 20) color = 0xFF8C00;
        else                 color = 0xFF3030;

        String text = String.format("§7Combo §r%d§7x", combo);
        ctx.drawTextWithShadow(tr, text, x, y, color);

        if (bestCombo > 1) {
            String best = String.format("§8Best: %dx", bestCombo);
            ctx.drawTextWithShadow(tr, best, x, y + tr.fontHeight + 1, 0x888888);
            return y + tr.fontHeight * 2 + 4;
        }
        return y + tr.fontHeight + 2;
    }
}
