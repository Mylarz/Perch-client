package com.blossom.client.modules;

import com.blossom.client.HudLayout;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;

final class HudLine {
    private HudLine() {}

    // One slot per line, including secondary lines for combo, reach and effects.
    static final int KEY_BASE = HudLayout.COUNT + 8;
    private static final String[] labels = new String[KEY_BASE + 7];
    private static final int[] widths = new int[labels.length];
    private static Font lastFont;
    private static long nextCheck;
    private static int viewWidth;

    static void begin(Font font, long now, int width) {
        viewWidth = width;
        if (font != lastFont || now >= nextCheck) {
            java.util.Arrays.fill(labels, null);
            lastFont = font;
            nextCheck = now + 2_000_000_000L;
        }
    }

    static int measure(Font font, String text, int slot) {
        if (!text.equals(labels[slot])) {
            labels[slot] = text;
            widths[slot] = font.width(text);
        } else if (labels[slot] != text) {
            labels[slot] = text;
        }
        return widths[slot];
    }

    static int draw(GuiGraphicsExtractor ctx, Font font, String text, int x, int y, int slot) {
        int width = measure(font, text, slot) + 8;
        x = Math.min(x, Math.max(0, viewWidth - width));
        int color = HudLayout.background();
        if (color != 0) ctx.fill(x, y, x + width, y + font.lineHeight + 4, color);
        ctx.text(font, text, x + 4, y + 2, HudLayout.ink(), color == 0);
        return y + font.lineHeight + 5;
    }
}
