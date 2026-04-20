package com.blossom.client.hud;

import com.blossom.client.BlossomClient;
import com.blossom.client.config.BlossomConfig;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.render.RenderTickCounter;

/**
 * Central HUD renderer — asks each widget to draw itself according to
 * the current config toggle states.
 */
public class HudManager {

    private final CpsCounter    cpsCounter   = new CpsCounter();
    private final ComboCounter  comboCounter = new ComboCounter();
    private final ReachDisplay  reachDisplay = new ReachDisplay();
    private final KeystrokesHud keystrokes   = new KeystrokesHud();
    private final FpsTpsDisplay fpsTps       = new FpsTpsDisplay();

    public void render(DrawContext ctx, RenderTickCounter ticker) {
        BlossomConfig cfg = BlossomClient.getInstance().getConfig();

        int x = 4;
        int y = 4;
        int step = 18;   // vertical spacing between panels

        if (cfg.cpsCounterEnabled) {
            cpsCounter.render(ctx, ticker, x, y);
            y += step;
        }
        if (cfg.comboCounterEnabled) {
            comboCounter.render(ctx, ticker, x, y);
            y += step;
        }
        if (cfg.reachDisplayEnabled) {
            reachDisplay.render(ctx, ticker, x, y);
            y += step;
        }
        if (cfg.fpsTpsEnabled) {
            fpsTps.render(ctx, ticker, x, y);
            y += step + 8; // fps panel is taller
        }
        if (cfg.keystrokesEnabled) {
            keystrokes.render(ctx, ticker, x, y);
        }
    }

    /** Tick — updates combo-counter health check. */
    public void tick(net.minecraft.client.MinecraftClient client) {
        comboCounter.tick(client);
    }

    // ── Accessors for mixins ──────────────────────────────────────────────

    public CpsCounter getCpsCounter() { return cpsCounter; }
    public ComboCounter getComboCounter() { return comboCounter; }
}
