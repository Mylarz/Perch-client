package com.blossom.client.gui;

import com.blossom.client.GameGui;
import com.blossom.client.HudLayout;
import com.blossom.client.modules.SessionTools;
import com.blossom.client.modules.Telemetry;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.components.Button;
import net.minecraft.network.chat.Component;

public final class WidgetScreen extends Screen {
    private static final String[] STYLES = {"Text", "Panel", "Scale", "Crosshair", "Snap", "Mouse keys", "Space key",
        "Scoreboard", "Boss bar", "Effect icons", "Titles", "Item tooltip"};
    private final int page;
    private boolean dirty;

    public WidgetScreen() { this(0); }
    public static WidgetScreen tools() { return new WidgetScreen(2); }
    private WidgetScreen(int page) {
        super(Component.literal("Perch HUD widgets"));
        this.page = page;
    }
    @Override public boolean isPauseScreen() { return false; }
    @Override public void removed() { if (dirty) HudLayout.save(); super.removed(); }
    @Override public void onClose() { GameGui.open(minecraft, new BlossomMenuScreen()); }

    private Component label(int i) {
        return Component.literal(HudLayout.LABEL[i] + (HudLayout.enabled(i) ? "  ON" : "  OFF"));
    }

    private Component setting(int i) {
        return Component.literal(STYLES[i] + "  " + HudLayout.choice(i));
    }

    private Component timerLabel() {
        return Component.literal(Telemetry.TOOLS.running() ? "Pause watch" : "Start / resume");
    }

    private void enable(int i, Button button) {
        if (HudLayout.enabled(i)) return;
        HudLayout.toggle(i);
        button.setMessage(label(i));
        dirty = true;
    }

    @Override protected void init() {
        int x = width / 2 - 150;
        int y = height / 2 - 108;
        String[] tabs = {"Basics", "More", "Tools", "Style"};
        for (int n = 0; n < tabs.length; n++) {
            int target = n;
            var tab = Button.builder(Component.literal(tabs[n]),
                b -> GameGui.open(minecraft, new WidgetScreen(target))).bounds(x + n * 76, y, 72, 20).build();
            tab.active = n != page;
            addRenderableWidget(tab);
        }
        int start = HudLayout.EXTRA + 16 * page;
        int count = page == 3 ? STYLES.length : Math.min(16, HudLayout.COUNT - start);
        Button[] toggles = new Button[count];
        for (int n = 0; n < count; n++) {
            int i = page == 3 ? n : start + n;
            toggles[n] = Button.builder(page == 3 ? setting(i) : label(i), button -> {
                dirty = true;
                if (page == 3) {
                    HudLayout.cycle(i);
                    button.setMessage(setting(i));
                } else {
                    HudLayout.toggle(i);
                    button.setMessage(label(i));
                }
            }).bounds(x + n % 2 * 152, y + 24 + n / 2 * 21, 148, 20).build();
            addRenderableWidget(toggles[n]);
        }
        if (page == 2) {
            var tools = Telemetry.TOOLS;
            var timer = Button.builder(timerLabel(), button -> {
                enable(SessionTools.WATCH, toggles[0]);
                tools.toggle(System.nanoTime());
                button.setMessage(timerLabel());
            }).bounds(x, y + 150, 148, 20).build();
            addRenderableWidget(timer);
            addRenderableWidget(Button.builder(Component.literal("Reset watch"), button -> {
                tools.reset();
                timer.setMessage(timerLabel());
            }).bounds(x + 152, y + 150, 148, 20).build());
            var clear = Button.builder(Component.literal("Clear marker"), button -> {
                tools.clear();
                button.active = false;
            }).bounds(x + 152, y + 171, 148, 20).build();
            clear.active = tools.marked();
            addRenderableWidget(Button.builder(Component.literal("Mark here"), button -> {
                if (minecraft.player == null || minecraft.level == null) return;
                enable(SessionTools.MARK, toggles[1]);
                tools.mark(minecraft.player.getBlockX(), minecraft.player.getBlockZ());
                clear.active = true;
            }).bounds(x, y + 171, 148, 20).build());
            addRenderableWidget(clear);
        }
        addRenderableWidget(Button.builder(Component.literal("Edit positions"),
            b -> GameGui.open(minecraft, new HudEditorScreen())).bounds(x, y + 196, 148, 20).build());
        addRenderableWidget(Button.builder(Component.literal("Done"),
            b -> onClose()).bounds(x + 152, y + 196, 148, 20).build());
    }
}
