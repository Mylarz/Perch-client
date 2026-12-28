package com.blossom.client;

import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;

public final class GameGui {
    private GameGui() {}
    public static String graphics() { return com.mojang.blaze3d.systems.RenderSystem.getDevice().getRenderer()+" / "+com.mojang.blaze3d.systems.RenderSystem.getDevice().getVersion(); }
    public static String backend() { return com.mojang.blaze3d.systems.RenderSystem.getDevice().getBackendName(); }
    public static void notice(Minecraft client, net.minecraft.network.chat.Component text) { client.gui.setOverlayMessage(text, false); }

    public static Screen screen(Minecraft client) {
        return client.screen;
    }

    public static void open(Minecraft client, Screen screen) {
        client.setScreen(screen);
    }

    public static boolean hasOverlay(Minecraft client) {
        return client.getOverlay() != null;
    }

    public static boolean hidden(Minecraft client) {
        return client.options.hideGui;
    }
}
