package com.blossom.client.modules;

import com.blossom.client.HudLayout;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;

/** Single priority display. Events expire in real time, even while a warning takes priority. */
final class PerchIsland extends IslandEvents {
    private static final int ID = HudLayout.ISLAND;
    private static final int DETAIL = HudLayout.COUNT + 8;
    void draw(GuiGraphicsExtractor g, Font font, int x, int y, long now) {
        float t = HudLayout.motion() && since != 0 ? Math.clamp((now - since) / 180_000_000f, 0f, 1f) : 1f;
        float ease = 1 - (1 - t) * (1 - t) * (1 - t);
        float amount = opening ? ease : 1 - ease;
        int w = 56 + Math.round(124 * amount), h = 16 + Math.round(12 * amount);
        int px = x + (HudLayout.WIDTH[ID] - w) / 2;
        int bg = HudLayout.background();
        if (bg != 0) {
            g.fill(px + 5, y, px + w - 5, y + 1, bg);
            g.fill(px + 2, y + 1, px + w - 2, y + 3, bg);
            g.fill(px, y + 3, px + w, y + h - 3, bg);
            g.fill(px + 2, y + h - 3, px + w - 2, y + h - 1, bg);
            g.fill(px + 5, y + h - 1, px + w - 5, y + h, bg);
        }
        int ink = severity == 2 ? 0xFFFF827A : severity == 1 ? 0xFFFFCA77 : HudLayout.ink();
        int mid = y + h / 2;
        g.fill(px + 7, mid - 2, px + 9, mid + 3, ink);
        g.fill(px + 10, mid - 5, px + 12, mid + 3, ink);
        g.fill(px + 13, mid - 3, px + 15, mid + 1, ink);
        if (title == null || amount < .99f) {
            line(g, font, ID, "Perch", px + 20, mid - 4, ink, bg == 0);
            return;
        }
        line(g, font, ID, title, px + 21, y + 4, ink, bg == 0);
        line(g, font, DETAIL, detail, px + 21, y + 15, 0xFFD8D9DF, bg == 0);
    }

    private static void line(GuiGraphicsExtractor g, Font font, int slot, String text, int x, int y,
                             int color, boolean shadow) {
        HudLine.measure(font, text, slot);
        HudLine.paint(g, font, text, slot, x, y, color, shadow);
    }
}
