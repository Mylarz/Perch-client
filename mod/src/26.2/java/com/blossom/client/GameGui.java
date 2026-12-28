package com.blossom.client;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;

public final class GameGui {
    private GameGui() {}
    public static String graphics() { var info=com.mojang.blaze3d.systems.RenderSystem.getDevice().getDeviceInfo(); return info.name()+" / "+info.driverInfo(); }
    public static String backend() { return com.mojang.blaze3d.systems.RenderSystem.getDevice().getDeviceInfo().backendName(); }
    public static void notice(Minecraft client, net.minecraft.network.chat.Component text) { client.gui.hud.setOverlayMessage(text, false); }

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
