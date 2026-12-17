package com.blossom.client.modules;

import com.blossom.client.HudLayout;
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
    private static final int PADDING  = 10;
    private static final int COLOR_ACTIVE   = 0xFF555555;
    private static final int COLOR_INACTIVE = 0xED111111;
    private static final int COLOR_TEXT_ON  = 0xFFFFFFFF;
    private static final int COLOR_TEXT_OFF = 0xFFEEEEEE;

    public KeystrokesHud(boolean enabled) { this.enabled = enabled; }

    public boolean isEnabled() { return enabled; }
    public void toggle() { enabled = !enabled; }
    public void flashLmb() { flashLmb = System.nanoTime() + FLASH_DURATION; }
    public void flashRmb() { flashRmb = System.nanoTime() + FLASH_DURATION; }

    public void render(GuiGraphicsExtractor ctx, Minecraft client) {
        if (!enabled || client.player == null || client.screen != null) return;

        Font font   = client.font;
        int screenW = ctx.guiWidth();
        int screenH = ctx.guiHeight();
        int step    = KEY_SIZE + KEY_GAP;
        int baseX   = HudLayout.left(4, screenW);
        int baseY   = HudLayout.top(4, screenH);

        boolean w   = client.options.keyUp.isDown();
        boolean s   = client.options.keyDown.isDown();
        boolean a   = client.options.keyLeft.isDown();
        boolean d   = client.options.keyRight.isDown();
        long now = System.nanoTime();
        boolean lmb = client.options.keyAttack.isDown() || flashLmb - now > 0;
        boolean rmb = client.options.keyUse.isDown() || flashRmb - now > 0;
        drawKey(ctx, font, baseX + step,         baseY,        "W", w);
        drawKey(ctx, font, baseX,                baseY + step, "A", a);
        drawKey(ctx, font, baseX + step,         baseY + step, "S", s);
        drawKey(ctx, font, baseX + step * 2,     baseY + step, "D", d);

        int lmbW = KEY_SIZE + 4;
        drawWideKey(ctx, font, baseX,            baseY + step * 2, lmbW, "LMB", lmb);
        drawWideKey(ctx, font, baseX + lmbW + KEY_GAP, baseY + step * 2, lmbW, "RMB", rmb);
    }

    private void drawKey(GuiGraphicsExtractor ctx, Font font, int x, int y, String label, boolean pressed) {
        ctx.fill(x, y, x + KEY_SIZE, y + KEY_SIZE, pressed ? COLOR_ACTIVE : COLOR_INACTIVE);
        ctx.text(font, label, x + (KEY_SIZE - font.width(label)) / 2, y + (KEY_SIZE - font.lineHeight) / 2,
            pressed ? COLOR_TEXT_ON : COLOR_TEXT_OFF, false);
    }

    private void drawWideKey(GuiGraphicsExtractor ctx, Font font, int x, int y, int w, String label, boolean pressed) {
        ctx.fill(x, y, x + w, y + KEY_SIZE, pressed ? COLOR_ACTIVE : COLOR_INACTIVE);
        ctx.text(font, label, x + (w - font.width(label)) / 2, y + (KEY_SIZE - font.lineHeight) / 2,
            pressed ? COLOR_TEXT_ON : COLOR_TEXT_OFF, false);
    }
}
