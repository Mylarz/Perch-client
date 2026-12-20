package com.blossom.client.modules;

import com.blossom.client.config.BlossomConfig;
import net.minecraft.client.gui.GuiGraphicsExtractor;

/** A positioned text widget. Its saved layout slot is independent of draw order. */
public interface HudWidget {
    int slot();
    boolean visible(BlossomConfig config);
    int render(GuiGraphicsExtractor graphics, int x, int y);
}
