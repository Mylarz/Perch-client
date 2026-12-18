package com.blossom.client;

import com.blossom.client.gui.BlossomMenuScreen;
import com.blossom.client.gui.HudEditorScreen;
import com.blossom.client.gui.WidgetScreen;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;

// Loaded only by the isolated Loom test client.
public final class PerchSmoke implements ClientModInitializer {
    private int ticks;
    private Screen expected;

    @Override public void onInitializeClient() {
        ClientLifecycleEvents.CLIENT_STARTED.register(client ->
            ClientTickEvents.END_CLIENT_TICK.register(this::tick));
    }

    private void tick(Minecraft client) {
        // Asset loading replaces the initial screen. Count only unobscured ticks.
        if (GameGui.hasOverlay(client) || (ticks == 0 && GameGui.screen(client) == null)) return;
        if (++ticks % 20 != 0) return;
        if (expected != null && GameGui.screen(client) != expected)
            throw new AssertionError("Lost " + expected.getClass().getName() + " to " + GameGui.screen(client));
        switch (ticks) {
            case 20 -> expected = new BlossomMenuScreen();
            case 40 -> expected = new WidgetScreen();
            case 60 -> expected = new HudEditorScreen();
            case 80 -> {
                expected.onClose();
                if (!(GameGui.screen(client) instanceof BlossomMenuScreen))
                    throw new AssertionError("Editor did not return to menu");
                BlossomClient.LOGGER.info("PERCH_SCREEN_TEST_PASSED");
                client.stop();
                return;
            }
            default -> { return; }
        }
        GameGui.open(client, expected);
    }
}
