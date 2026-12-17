package com.blossom.client.gui;

import com.blossom.client.HudLayout;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.components.Button;
import net.minecraft.network.chat.Component;

public final class WidgetScreen extends Screen {
    public WidgetScreen() { super(Component.literal("Perch HUD widgets")); }
    @Override public boolean isPauseScreen() { return false; }
    @Override public void removed() { HudLayout.save(); super.removed(); }
    @Override public void onClose() { minecraft.setScreen(new BlossomMenuScreen()); }

    private Component label(int i) {
        return Component.literal(HudLayout.LABEL[i] + (HudLayout.enabled(i) ? "  ON" : "  OFF"));
    }

    @Override protected void init() {
        int x = width / 2 - 150;
        int y = height / 2 - 99;
        for (int id = HudLayout.EXTRA; id < HudLayout.COUNT; id++) {
            int i = id;
            int n = i - HudLayout.EXTRA;
            addRenderableWidget(Button.builder(label(i), button -> {
                HudLayout.toggle(i);
                button.setMessage(label(i));
            }).bounds(x + n % 2 * 152, y + n / 2 * 22, 148, 20).build());
        }
        addRenderableWidget(Button.builder(Component.literal("Edit positions"),
            b -> minecraft.setScreen(new HudEditorScreen())).bounds(x, y + 178, 148, 20).build());
        addRenderableWidget(Button.builder(Component.literal("Done"),
            b -> onClose()).bounds(x + 152, y + 178, 148, 20).build());
    }
}
