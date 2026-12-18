package com.blossom.client;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;

public final class GameGui {
    private GameGui() {}

    public static Screen screen(Minecraft client) {
        return client.gui.screen();
    }

    public static void open(Minecraft client, Screen screen) {
        client.gui.setScreen(screen);
    }

    public static boolean hasOverlay(Minecraft client) {
        return client.gui.overlay() != null;
    }

    public static boolean hidden(Minecraft client) {
        return client.gui.hud.isHidden();
    }
}
