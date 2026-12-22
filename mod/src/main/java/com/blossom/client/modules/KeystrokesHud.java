package com.blossom.client.modules;

import com.blossom.client.GameGui;
import com.blossom.client.HudLayout;
import com.blossom.client.gui.StudioPaint;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;

public class KeystrokesHud {

    private boolean enabled;
    private static final long FLASH_DURATION = 100_000_000L;
    private long flashLmb = 0;
    private long flashRmb = 0;
    private static final int KEY_SIZE = 18;
    private static final int KEY_GAP  = 2;
    private static final int COLOR_TEXT_ON  = 0xFF15151C;

    public KeystrokesHud(boolean enabled) { this.enabled = enabled; }

    public boolean isEnabled() { return enabled; }
    public void toggle() { enabled = !enabled; }
    public void flashLmb() { flashLmb = System.nanoTime() + FLASH_DURATION; }
    public void flashRmb() { flashRmb = System.nanoTime() + FLASH_DURATION; }

    public void render(GuiGraphicsExtractor ctx, Minecraft client, int screenW, int screenH, long now) {
        if (!enabled || client.player == null || GameGui.screen(client) != null) return;

        Font font   = client.font;
        int step    = KEY_SIZE + KEY_GAP;
        int baseX   = HudLayout.left(4, screenW);
        int baseY   = HudLayout.top(4, screenH);

        boolean w   = client.options.keyUp.isDown();
        boolean s   = client.options.keyDown.isDown();
        boolean a   = client.options.keyLeft.isDown();
        boolean d   = client.options.keyRight.isDown();
        drawKey(ctx, font, baseX + step, baseY, KEY_SIZE, "W", w, 0);
        drawKey(ctx, font, baseX, baseY + step, KEY_SIZE, "A", a, 1);
        drawKey(ctx, font, baseX + step, baseY + step, KEY_SIZE, "S", s, 2);
        drawKey(ctx, font, baseX + step * 2, baseY + step, KEY_SIZE, "D", d, 3);

        int row = baseY + step * 2;
        if (HudLayout.mouse()) {
            drawKey(ctx, font, baseX, row, 28, "LMB", client.options.keyAttack.isDown() || flashLmb - now > 0, 4);
            drawKey(ctx, font, baseX + 30, row, 28, "RMB", client.options.keyUse.isDown() || flashRmb - now > 0, 5);
            row += step;
        }
        if (HudLayout.space()) drawKey(ctx, font, baseX, row, 58, "Space", client.options.keyJump.isDown(), 6);
    }

    private static int contrast(int rgb) {
        int luma = 3 * (rgb >> 16 & 255) + 6 * (rgb >> 8 & 255) + (rgb & 255);
        return luma >= 1400 ? COLOR_TEXT_ON : 0xFFFFFFFF;
    }

    private void drawKey(GuiGraphicsExtractor ctx, Font font, int x, int y, int w, String label, boolean pressed, int slot) {
        int bg = pressed ? HudLayout.ink() : HudLayout.background();
        if (bg != 0) StudioPaint.box(ctx, x, y, w, KEY_SIZE, bg, false);
        int width = HudLine.measure(font, label, HudLine.KEY_BASE + slot);
        HudLine.paint(ctx, font, label, HudLine.KEY_BASE + slot, x + (w - width) / 2, y + (KEY_SIZE - font.lineHeight) / 2,
            pressed ? contrast(bg) : HudLayout.ink(), bg == 0);
    }
}
