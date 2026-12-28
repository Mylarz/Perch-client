package com.perch.client.modules;

import com.perch.client.config.PerchConfig;
import net.minecraft.client.gui.GuiGraphicsExtractor;

/** A positioned text widget. Its saved layout slot is independent of draw order. */
public interface HudWidget {
    int slot();
    boolean visible(PerchConfig config);
    int render(GuiGraphicsExtractor graphics, int x, int y);
}
