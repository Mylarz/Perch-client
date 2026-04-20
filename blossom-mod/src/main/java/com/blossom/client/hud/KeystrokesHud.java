package com.blossom.client.hud;

import com.blossom.client.util.RenderUtil;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.render.RenderTickCounter;

/**
 * WASD + Space + Shift keystroke display.
 *
 *    [ W ]
 * [A][ S ][D]
 *   [SPACE]
 *   [SHIFT]
 */
public class KeystrokesHud {

    private static final int KEY_W  = 14;
    private static final int KEY_H  = 12;
    private static final int GAP    = 2;

    public void render(DrawContext ctx, RenderTickCounter ticker, int x, int y) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client.player == null) return;
        TextRenderer tr = client.textRenderer;

        boolean w     = client.options.forwardKey.isPressed();
        boolean a     = client.options.leftKey.isPressed();
        boolean s     = client.options.backKey.isPressed();
        boolean d     = client.options.rightKey.isPressed();
        boolean space = client.options.jumpKey.isPressed();
        boolean shift = client.options.sneakKey.isPressed();

        int col = KEY_W + GAP;  // column width

        // Row 0: W centred over S
        drawKey(ctx, tr, "W", x + col, y, w);

        // Row 1: A S D
        drawKey(ctx, tr, "A", x,           y + KEY_H + GAP, a);
        drawKey(ctx, tr, "S", x + col,     y + KEY_H + GAP, s);
        drawKey(ctx, tr, "D", x + col * 2, y + KEY_H + GAP, d);

        // Row 2: SPACE (wider)
        drawWideKey(ctx, tr, "SPC", x, y + (KEY_H + GAP) * 2, col * 3 - GAP, space);

        // Row 3: SHIFT (wider)
        drawWideKey(ctx, tr, "SFT", x, y + (KEY_H + GAP) * 3, col * 3 - GAP, shift);
    }

    private void drawKey(DrawContext ctx, TextRenderer tr,
                         String label, int x, int y, boolean pressed) {
        int bg = pressed ? RenderUtil.PINK : RenderUtil.DARK_BG;
        int fg = pressed ? RenderUtil.WHITE : RenderUtil.GRAY;
        ctx.fill(x, y, x + KEY_W, y + KEY_H, bg);
        // thin border
        ctx.fill(x, y, x + KEY_W, y + 1, RenderUtil.BORDER);
        ctx.fill(x, y, x + 1, y + KEY_H, RenderUtil.BORDER);
        ctx.fill(x + KEY_W - 1, y, x + KEY_W, y + KEY_H, RenderUtil.BORDER);
        ctx.fill(x, y + KEY_H - 1, x + KEY_W, y + KEY_H, RenderUtil.BORDER);

        int tw = tr.getWidth(label);
        ctx.drawTextWithShadow(tr, label, x + (KEY_W - tw) / 2, y + 2, fg);
    }

    private void drawWideKey(DrawContext ctx, TextRenderer tr,
                              String label, int x, int y, int w, boolean pressed) {
        int bg = pressed ? RenderUtil.PINK : RenderUtil.DARK_BG;
        int fg = pressed ? RenderUtil.WHITE : RenderUtil.GRAY;
        ctx.fill(x, y, x + w, y + KEY_H, bg);
        ctx.fill(x, y, x + w, y + 1, RenderUtil.BORDER);
        ctx.fill(x, y, x + 1, y + KEY_H, RenderUtil.BORDER);
        ctx.fill(x + w - 1, y, x + w, y + KEY_H, RenderUtil.BORDER);
        ctx.fill(x, y + KEY_H - 1, x + w, y + KEY_H, RenderUtil.BORDER);

        int tw = tr.getWidth(label);
        ctx.drawTextWithShadow(tr, label, x + (w - tw) / 2, y + 2, fg);
    }
}
