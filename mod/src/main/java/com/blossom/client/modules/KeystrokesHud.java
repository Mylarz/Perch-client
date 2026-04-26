package com.blossom.client.modules;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.option.KeyBinding;

/**
 * Keystrokes HUD — Renders an on-screen WASD + LMB/RMB keystroke visualizer.
 *
 * Layout (bottom-right corner):
 *
 *      [ W ]
 *  [ A ][ S ][ D ]
 *  [ LMB ][ RMB ]
 *
 * Keys light up (accent color) while held, and briefly flash on release
 * for visual feedback.
 */
public class KeystrokesHud {

    private boolean enabled;

    // Flash durations (frames)
    private static final int FLASH_DURATION = 4;

    private int flashLmb = 0;
    private int flashRmb = 0;

    private static final int KEY_SIZE   = 18;
    private static final int KEY_GAP    = 2;
    private static final int PADDING    = 10;

    // Colors
    private static final int COLOR_ACTIVE   = 0xCCAA88FF; // pressed
    private static final int COLOR_INACTIVE = 0x66FFFFFF; // not pressed
    private static final int COLOR_TEXT_ON  = 0xFFFFFFFF;
    private static final int COLOR_TEXT_OFF = 0xAAFFFFFF;

    public KeystrokesHud(boolean enabled) {
        this.enabled = enabled;
    }

    public boolean isEnabled() { return enabled; }

    public void toggle() { enabled = !enabled; }

    /** Called by MouseMixin */
    public void flashLmb() { flashLmb = FLASH_DURATION; }
    public void flashRmb() { flashRmb = FLASH_DURATION; }

    /**
     * Renders the keystroke HUD at the bottom-right of the screen.
     */
    public void render(DrawContext ctx, MinecraftClient client) {
        if (!enabled || client.player == null || client.currentScreen != null) return;

        int screenW = client.getWindow().getScaledWidth();
        int screenH = client.getWindow().getScaledHeight();
        TextRenderer tr = client.textRenderer;

        int step = KEY_SIZE + KEY_GAP;

        // Anchor to bottom-right
        int baseX = screenW - PADDING - KEY_SIZE * 3 - KEY_GAP * 2;
        int baseY = screenH - PADDING - KEY_SIZE * 3 - KEY_GAP * 2;

        boolean w  = client.options.forwardKey.isPressed();
        boolean s  = client.options.backKey.isPressed();
        boolean a  = client.options.leftKey.isPressed();
        boolean d  = client.options.rightKey.isPressed();
        boolean lmb = flashLmb > 0; if (flashLmb > 0) flashLmb--;
        boolean rmb = flashRmb > 0; if (flashRmb > 0) flashRmb--;

        // Row 0: W centered above ASD
        int wX = baseX + step;
        drawKey(ctx, tr, wX, baseY,              "W",  w);
        drawKey(ctx, tr, baseX,        baseY + step, "A",  a);
        drawKey(ctx, tr, baseX + step, baseY + step, "S",  s);
        drawKey(ctx, tr, baseX + step * 2, baseY + step, "D", d);

        // Row 2: LMB / RMB — wider keys
        int lmbW = KEY_SIZE + 4;
        int rmbX = baseX + lmbW + KEY_GAP;
        drawWideKey(ctx, tr, baseX, baseY + step * 2, lmbW, "LMB", lmb);
        drawWideKey(ctx, tr, rmbX,  baseY + step * 2, lmbW, "RMB", rmb);
    }

    private void drawKey(DrawContext ctx, TextRenderer tr, int x, int y, String label, boolean pressed) {
        int bg   = pressed ? COLOR_ACTIVE : COLOR_INACTIVE;
        int text = pressed ? COLOR_TEXT_ON : COLOR_TEXT_OFF;
        ctx.fill(x, y, x + KEY_SIZE, y + KEY_SIZE, bg);
        int tx = x + (KEY_SIZE - tr.getWidth(label)) / 2;
        int ty = y + (KEY_SIZE - tr.fontHeight) / 2;
        ctx.drawText(tr, label, tx, ty, text, false);
    }

    private void drawWideKey(DrawContext ctx, TextRenderer tr, int x, int y, int w, String label, boolean pressed) {
        int bg   = pressed ? COLOR_ACTIVE : COLOR_INACTIVE;
        int text = pressed ? COLOR_TEXT_ON : COLOR_TEXT_OFF;
        ctx.fill(x, y, x + w, y + KEY_SIZE, bg);
        int tx = x + (w - tr.getWidth(label)) / 2;
        int ty = y + (KEY_SIZE - tr.fontHeight) / 2;
        ctx.drawText(tr, label, tx, ty, text, false);
    }
}
