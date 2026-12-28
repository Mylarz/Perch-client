package com.blossom.client.modules;

import com.blossom.client.HudLayout;
import com.blossom.client.gui.StudioPaint;
import net.minecraft.client.gui.Font;
import net.minecraft.locale.Language;
import net.minecraft.network.chat.Style;
import net.minecraft.util.FormattedCharSequence;
import net.minecraft.client.gui.GuiGraphicsExtractor;

final class HudLine {
    private HudLine() {}

    // One slot per line, including secondary lines for combo, reach and effects.
    static final int KEY_BASE = HudLayout.COUNT + 9;
    private static final String[] labels = new String[KEY_BASE + 7];
    private static final int[] widths = new int[labels.length];
    private static final FormattedCharSequence[] prepared = new FormattedCharSequence[labels.length];
    private static Language language;
    private static Font lastFont;
    private static boolean inter,bold;
    private static final int[] advances = new int[labels.length];
    private static final long[] recheck = new long[labels.length];
    private static long frameTime;
    private static int viewWidth;

    static void begin(Font font, long now, int width) {
        viewWidth = width;
        frameTime = now;
        Language current = Language.getInstance();
        if (font != lastFont || current != language || inter != HudLayout.inter() || bold!=HudLayout.bold()) {
            bold=HudLayout.bold();
            inter = HudLayout.inter();
            language = current;
            java.util.Arrays.fill(prepared, null);
            java.util.Arrays.fill(labels, null);
            lastFont = font;
        }
    }

    static int measure(Font font, String text, int slot) {
        boolean changed = text != labels[slot] && !text.equals(labels[slot]);
        if (changed) {
            advances[slot] = inter && language != null && !language.isDefaultRightToLeft() ? StudioPaint.advance(text) : 0;
            prepared[slot] = advances[slot] == 0 ? prepare(text) : null;
        }
        labels[slot] = text;
        // A resource reload may keep the same Font instance. Spread the fallback
        // width checks over time instead of flushing every widget on one frame.
        if (changed || frameTime - recheck[slot] >= 0) {
            widths[slot] = advances[slot] == 0 ? (bold && prepared[slot]!=null ? font.width(prepared[slot]) : font.width(text)) : (advances[slot] + 3) / 4;
            recheck[slot] = frameTime + 1_000_000_000L + (slot * 37 % labels.length) * (1_000_000_000L / labels.length);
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
        return FormattedCharSequence.forward(text, bold?Style.EMPTY.withBold(true):Style.EMPTY);
    }

    static void paint(GuiGraphicsExtractor ctx, Font font, String text, int slot,
                      int x, int y, int color, boolean shadow) {
        shadow = HudLayout.shadow(shadow);
        if (advances[slot] > 0) {
            StudioPaint.live(ctx, text, advances[slot], x, y, color, shadow);
            return;
        }
        var sequence = prepared[slot];
        if (sequence == null) ctx.text(font, text, x, y, color, shadow);
        else ctx.text(font, sequence, x, y, color, shadow);
    }

    static int draw(GuiGraphicsExtractor ctx, Font font, String text, int x, int y, int slot) {
        int measured = measure(font, text, slot);
        int width = Math.min(measured + 8, HudLayout.lineWidth());
        x = Math.min(x, Math.max(0, HudLayout.rightLimit(x, viewWidth) - width));
        int color = HudLayout.background();
        if(color!=0){
            int gradient=HudLayout.gradientStart();
            if(gradient!=0)ctx.fillGradient(x,y,x+width,y+font.lineHeight+4,gradient,color);
            else if(HudLayout.eco() || Performance.pressure()>=2)ctx.fill(x,y,x+width,y+font.lineHeight+4,color);
            else StudioPaint.box(ctx,x,y,width,font.lineHeight+4,color,false);
        }
        // Long values stay inside the rectangle shown in Studio, even with a wider resource-pack font.
        if (measured > width - 8) {
            ctx.pose().pushMatrix().translate(x + 4, y + 2).scale((width - 8f) / measured, 1);
            try { paint(ctx, font, text, slot, 0, 0, HudLayout.ink(), color == 0); }
            finally { ctx.pose().popMatrix(); }
        } else paint(ctx, font, text, slot, x + 4, y + 2, HudLayout.ink(), color == 0);
        return y + font.lineHeight + 5;
    }
}
