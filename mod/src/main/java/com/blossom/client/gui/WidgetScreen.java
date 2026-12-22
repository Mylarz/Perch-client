package com.blossom.client.gui;

import com.blossom.client.GameGui;
import com.blossom.client.HudLayout;
import com.blossom.client.modules.SessionTools;
import com.blossom.client.modules.Telemetry;

public final class WidgetScreen extends PerchPanel {
    private static final String[] STYLES = {"Text", "Panel", "Scale", "Crosshair", "Snap", "Mouse keys", "Space key",
        "Scoreboard", "Boss bar", "Effect icons", "Titles", "Item tooltip", "Motion", "Refresh", "In menus", "Font"};
    private final int page;
    private boolean dirty;
    private String pinLabel = "Pin held item";

    public WidgetScreen() { this(0); }
    public static WidgetScreen tools() { return new WidgetScreen(2); }
    public static WidgetScreen plus() { return new WidgetScreen(5); }
    private WidgetScreen(int page) {
        super("HUD widgets");
        this.page = page;
    }
    @Override public boolean isPauseScreen() { return false; }
    @Override public void removed() { if (dirty) HudLayout.save(); super.removed(); }
    @Override public void onClose() { GameGui.open(minecraft, new BlossomMenuScreen()); }

    private void enable(int i) {
        if (!HudLayout.enabled(i)) HudLayout.toggle(i);
        dirty = true;
    }

    @Override protected void arrange() {
        String[] tabs = {"Basics", "More", "Tools", "Style", "Extra", "Plus"};
        for (int n = 0; n < tabs.length; n++) {
            int target = n;
            tile(n * 50, 20, 46, () -> tabs[target], null, page == target,
                () -> GameGui.open(minecraft, new WidgetScreen(target)));
        }
        int start = page == 5 ? HudLayout.CPU : page == 4 ? HudLayout.ISLAND : HudLayout.EXTRA + 16 * page;
        int count = page == 3 ? STYLES.length : page == 2 ? HudLayout.ISLAND - start : Math.min(16, HudLayout.COUNT - start);
        for (int n = 0; n < count; n++) {
            int i = page == 3 ? n : start + n;
            tile(n % 2 * 150, 41 + n / 2 * 20, 146,
                () -> page == 3 ? STYLES[i] + " / " + HudLayout.choice(i) : HudLayout.LABEL[i],
                page == 3 ? null : () -> HudLayout.enabled(i), false, () -> {
                    dirty = true;
                    if (page == 3) HudLayout.cycle(i);
                    else HudLayout.toggle(i);
                });
        }
        if (page == 2) {
            tile(150, 141, 146, () -> pinLabel, null, false, () -> {
                if (Telemetry.pin(minecraft)) {
                    enable(HudLayout.PIN);
                    pinLabel = "Pinned / repin";
                } else pinLabel = "Hold an item first";
            });
            var tools = Telemetry.TOOLS;
            tile(0, 161, 146, () -> tools.running() ? "Pause watch" : "Start / resume", null, false, () -> {
                enable(SessionTools.WATCH);
                tools.toggle(System.nanoTime());
            });
            tile(150, 161, 146, () -> "Reset watch", null, false, () -> tools.reset());
            tile(0, 181, 146, () -> "Mark here", null, false, () -> {
                if (minecraft.player == null || minecraft.level == null) return;
                enable(SessionTools.MARK);
                tools.mark(minecraft.player.getBlockX(), minecraft.player.getBlockZ());
            });
            tile(150, 181, 146, () -> tools.marked() ? "Clear marker" : "No marker", null, false,
                () -> tools.clear());
        }
        tile(0, 202, 96, () -> "Library", null, true, () -> GameGui.open(minecraft, new LibraryPanel()));
        tile(100, 202, 96, () -> "Edit positions", null, true,
            () -> GameGui.open(minecraft, new HudEditorScreen()));
        tile(200, 202, 96, () -> "Done", null, false, this::onClose);
    }
}
