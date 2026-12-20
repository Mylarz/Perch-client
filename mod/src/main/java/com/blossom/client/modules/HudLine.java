package com.blossom.client.modules;

import com.blossom.client.HudLayout;
import net.minecraft.client.gui.Font;
import net.minecraft.locale.Language;
import net.minecraft.network.chat.Style;
import net.minecraft.util.FormattedCharSequence;
import net.minecraft.client.gui.GuiGraphicsExtractor;

final class HudLine {
    private HudLine() {}

    // One slot per line, including secondary lines for combo, reach and effects.
    static final int KEY_BASE = HudLayout.COUNT + 8;
    private static final String[] labels = new String[KEY_BASE + 7];
    private static final int[] widths = new int[labels.length];
    private static final FormattedCharSequence[] prepared = new FormattedCharSequence[labels.length];
    private static Language language;
    private static Font lastFont;
    private static long nextCheck;
    private static int viewWidth;

    static void begin(Font font, long now, int width) {
        viewWidth = width;
        Language current = Language.getInstance();
        if (font != lastFont || current != language || now >= nextCheck) {
            language = current;
            java.util.Arrays.fill(prepared, null);
            java.util.Arrays.fill(labels, null);
            lastFont = font;
            nextCheck = now + 2_000_000_000L;
        }
    }

    static int measure(Font font, String text, int slot) {
        if (text == labels[slot]) return widths[slot];
        if (!text.equals(labels[slot])) {
            prepared[slot] = prepare(text);
            labels[slot] = text;
            widths[slot] = font.width(text);
        } else {
            labels[slot] = text;
        }
        return widths[slot];
    }

    // Only plain ASCII has a trivial visual order. Preserve vanilla formatting,
    // bidirectional shaping and resource-pack glyph handling for everything else.
    private static FormattedCharSequence prepare(String text) {
        if (language == null || language.isDefaultRightToLeft()) return null;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c < 32 || c > 126) return null;
        }
        return FormattedCharSequence.forward(text, Style.EMPTY);
    }

    static void paint(GuiGraphicsExtractor ctx, Font font, String text, int slot,
                      int x, int y, int color, boolean shadow) {
        var sequence = prepared[slot];
        if (sequence == null) ctx.text(font, text, x, y, color, shadow);
        else ctx.text(font, sequence, x, y, color, shadow);
    }

    static int draw(GuiGraphicsExtractor ctx, Font font, String text, int x, int y, int slot) {
        int width = measure(font, text, slot) + 8;
        x = Math.min(x, Math.max(0, viewWidth - width));
        int color = HudLayout.background();
        if (color != 0) ctx.fill(x, y, x + width, y + font.lineHeight + 4, color);
        paint(ctx, font, text, slot, x + 4, y + 2, HudLayout.ink(), color == 0);
        return y + font.lineHeight + 5;
    }
}
