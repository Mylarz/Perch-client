package com.blossom.client.modules;

import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;

final class HudLine {
    private HudLine() {}

    static int draw(GuiGraphicsExtractor ctx, Font font, String text, int x, int y) {
        int width = font.width(text) + 8;
        x = Math.min(x, Math.max(0, ctx.guiWidth() - width));
        ctx.fill(x, y, x + width, y + font.lineHeight + 4, 0xED111111);
        ctx.text(font, text, x + 4, y + 2, 0xFFF9F9F9, false);
        return y + font.lineHeight + 5;
    }
}
