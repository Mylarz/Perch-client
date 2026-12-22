package com.blossom.client.gui;

import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;

/** Editor only. Shapes and labels share a filtered texture and the vanilla GUI pipeline. */
final class StudioPaint {
    private static final Identifier SHEET = Identifier.fromNamespaceAndPath("perch", "textures/gui/studio.png");

    private static void draw(GuiGraphicsExtractor g, int x, int y, int w, int h,
                             int u, int v, int sw, int sh, int color) {
        if (w <= 0 || h <= 0) return;
        g.blit(RenderPipelines.GUI_TEXTURED, SHEET, x, y, (float) u, (float) v,
            w, h, sw, sh, 1024, 1536, color);
    }

    static void dot(GuiGraphicsExtractor g, int x, int y, int size, int color) {
        draw(g, x, y, size, size, 260, 4, 96, 96, color);
    }

    static void box(GuiGraphicsExtractor g, int x, int y, int w, int h, int color, boolean outline) {
        int u = (outline ? 384 : 0) + (h <= 34 ? 4 : 132);
        if (h <= 34) {
            row(g, x, y, w, h, u, 4, 96, Math.min(w / 2, Math.round(h * 44f / 96)), 44, color);
        } else {
            int r = Math.min(12, Math.min(w,h) / 2);
            row(g, x, y, w, r, u, 4, 32, r, 32, color);
            row(g, x, y+r, w, h-2*r, u, 36, 32, r, 32, color);
            row(g, x, y+h-r, w, r, u, 68, 32, r, 32, color);
        }
    }

    private static void row(GuiGraphicsExtractor g, int x, int y, int w, int h,
                            int u, int v, int sh, int cap, int src, int color) {
        draw(g, x, y, cap, h, u, v, src, sh, color);
        draw(g, x+cap, y, w-2*cap, h, u+src, v, 96-2*src, sh, color);
        draw(g, x+w-cap, y, cap, h, u+96-src, v, src, sh, color);
    }

    static void text(GuiGraphicsExtractor g, Font font, String s, int cx, int cy, int limit, int color) {
        if (s.isEmpty() || limit <= 0) return;
        // Common labels take one quad. Only dynamic values need individual glyphs.
        StudioAtlas.Strip label = StudioAtlas.labels.get(s);
        int width = label == null ? 0 : label.width();
        if (label == null) {
            for (int i = 0; i < s.length(); i++) {
                char c = s.charAt(i);
                if (c < 32 || c > 126 || i >= 80) {
                    g.centeredText(font, Component.literal(font.plainSubstrByWidth(s, limit)),
                        cx, cy - font.lineHeight / 2, color);
                    return;
                }
                width += c == ' ' ? 10 : StudioAtlas.glyphs[c].width() - 4;
            }
        }
        float scale = Math.min(.25f, limit / (float)width);
        g.pose().pushMatrix().translate(cx - width * scale * .5f, cy).scale(scale, scale);
        try {
            if (label != null) {
                draw(g, 0, -24, width, 48, label.u(), label.v(), width, 48, color);
            } else {
                int x = -2;
                for (int i = 0; i < s.length(); i++) {
                    char c = s.charAt(i);
                    if (c == ' ') { x += 10; continue; }
                    var glyph = StudioAtlas.glyphs[c];
                    draw(g, x, -24, glyph.width(), 48, glyph.u(), glyph.v(), glyph.width(), 48, color);
                    x += glyph.width() - 4;
                }
            }
        } finally { g.pose().popMatrix(); }
    }
}
