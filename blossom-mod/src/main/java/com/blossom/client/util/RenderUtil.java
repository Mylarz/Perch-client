package com.blossom.client.util;

import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;

public final class RenderUtil {

    private RenderUtil() {}

    // ── Blossom palette ──────────────────────────────────────────────────────
    public static final int PINK     = 0xFFE879B8;
    public static final int PURPLE   = 0xFFA855F7;
    public static final int WHITE    = 0xFFFFFFFF;
    public static final int GRAY     = 0xFFAAAAAA;
    public static final int DARK_BG  = 0xCC080810;
    public static final int PANEL_BG = 0xCC12002A;
    public static final int BORDER   = 0x88E879B8;

    // ── Helpers ──────────────────────────────────────────────────────────────

    /** Dark panel with pink-to-purple border. */
    public static void drawPanel(DrawContext ctx, int x, int y, int w, int h) {
        ctx.fill(x, y, x + w, y + h, PANEL_BG);
        // top / bottom border
        ctx.fill(x, y,         x + w, y + 1,     PINK);
        ctx.fill(x, y + h - 1, x + w, y + h,     PURPLE);
        // left / right border
        ctx.fill(x,         y, x + 1,     y + h, PINK);
        ctx.fill(x + w - 1, y, x + w,     y + h, PURPLE);
    }

    /** Small panel with a single pink border line on the left. */
    public static void drawHudPanel(DrawContext ctx, int x, int y, int w, int h) {
        ctx.fill(x, y, x + w, y + h, DARK_BG);
        ctx.fill(x, y, x + 2, y + h, PINK);   // accent bar on left
    }

    /** Pink label text with shadow. */
    public static void drawLabel(DrawContext ctx, TextRenderer tr,
                                  String label, int x, int y) {
        ctx.drawTextWithShadow(tr, label, x, y, PINK);
    }

    /** White value text with shadow. */
    public static void drawValue(DrawContext ctx, TextRenderer tr,
                                  String value, int x, int y) {
        ctx.drawTextWithShadow(tr, value, x, y, WHITE);
    }

    /** Centered text in a given width, pink colour. */
    public static void drawCenteredLabel(DrawContext ctx, TextRenderer tr,
                                          String text, int cx, int y) {
        int tw = tr.getWidth(text);
        ctx.drawTextWithShadow(tr, text, cx - tw / 2, y, PINK);
    }

    /** Draw a horizontal gradient bar (pink → purple). */
    public static void drawGradientBar(DrawContext ctx, int x, int y, int w, int h) {
        ctx.fillGradient(x, y, x + w, y + h, PINK, PURPLE);
    }
}
