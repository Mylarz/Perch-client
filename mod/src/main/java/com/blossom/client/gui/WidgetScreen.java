package com.blossom.client.gui;

import com.blossom.client.HudLayout;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.components.Button;
import net.minecraft.network.chat.Component;

public final class WidgetScreen extends Screen {
    private static final String[] STYLES = {"Text", "Panel", "Scale", "Crosshair", "Snap", "Mouse keys", "Space key",
        "Scoreboard", "Boss bar", "Effect icons", "Titles", "Item tooltip"};
    private final int page;

    public WidgetScreen() { this(0); }
    private WidgetScreen(int page) {
        super(Component.literal("Perch HUD widgets"));
        this.page = page;
    }
    @Override public boolean isPauseScreen() { return false; }
    @Override public void removed() { HudLayout.save(); super.removed(); }
    @Override public void onClose() { minecraft.setScreen(new BlossomMenuScreen()); }

    private Component label(int i) {
        return Component.literal(HudLayout.LABEL[i] + (HudLayout.enabled(i) ? "  ON" : "  OFF"));
    }

    private Component setting(int i) {
        return Component.literal(STYLES[i] + "  " + HudLayout.choice(i));
    }

    @Override protected void init() {
        int x = width / 2 - 150;
        int y = height / 2 - 108;
        String[] tabs = {"Basics", "More", "Style"};
        for (int n = 0; n < tabs.length; n++) {
            int target = n;
            var tab = Button.builder(Component.literal(tabs[n]),
                b -> minecraft.setScreen(new WidgetScreen(target))).bounds(x + n * 101, y, 98, 20).build();
            tab.active = n != page;
            addRenderableWidget(tab);
        }
        int start = HudLayout.EXTRA + 16 * page;
        int count = page == 2 ? STYLES.length : Math.min(16, HudLayout.COUNT - start);
        for (int n = 0; n < count; n++) {
            int i = page == 2 ? n : start + n;
            addRenderableWidget(Button.builder(page == 2 ? setting(i) : label(i), button -> {
                if (page == 2) {
                    HudLayout.cycle(i);
                    button.setMessage(setting(i));
                } else {
                    HudLayout.toggle(i);
                    button.setMessage(label(i));
                }
            }).bounds(x + n % 2 * 152, y + 24 + n / 2 * 21, 148, 20).build());
        }
        addRenderableWidget(Button.builder(Component.literal("Edit positions"),
            b -> minecraft.setScreen(new HudEditorScreen())).bounds(x, y + 196, 148, 20).build());
        addRenderableWidget(Button.builder(Component.literal("Done"),
            b -> onClose()).bounds(x + 152, y + 196, 148, 20).build());
    }
}
