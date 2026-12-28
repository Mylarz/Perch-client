package com.perch.client.gui;

import com.perch.client.GameGui;
import com.perch.client.PerchClient;
import com.perch.client.HudLayout;
import com.perch.client.config.PerchConfig;

public final class PerchMenuScreen extends PerchPanel {
    public PerchMenuScreen() { super("Modules"); }

    @Override protected void arrange() {
        tile(0, 25, 146, () -> "Edit HUD layout", null, true,
            () -> GameGui.open(minecraft, new HudEditorScreen()));
        tile(150, 25, 146, () -> "More HUD widgets", null, false,
            () -> GameGui.open(minecraft, new WidgetScreen()));
        int btnX = 0, startY = 52;
        final int ROW_H = 20;
        addRow(btnX, startY,             "FPS & TPS Display", PerchClient.fpsTpsDisplay,
            () -> { if (PerchClient.fpsTpsDisplay  != null) PerchClient.fpsTpsDisplay.toggle(); });
        addRow(btnX, startY + ROW_H,     "CPS Counter",       PerchClient.cpsCounter,
            () -> { if (PerchClient.cpsCounter     != null) PerchClient.cpsCounter.toggle(); });
        addRow(btnX, startY + ROW_H * 2, "Combo Counter",     PerchClient.comboCounter,
            () -> { if (PerchClient.comboCounter   != null) PerchClient.comboCounter.toggle(); });
        addRow(btnX, startY + ROW_H * 3, "Reach Display",     PerchClient.reachDisplay,
            () -> { if (PerchClient.reachDisplay   != null) PerchClient.reachDisplay.toggle(); });
        addRow(btnX, startY + ROW_H * 4, "Fullbright",        PerchClient.fullbright,
            () -> { if (PerchClient.fullbright     != null) PerchClient.fullbright.toggle(); });
        addRow(btnX, startY + ROW_H * 5, "Keystrokes HUD",    PerchClient.keystrokesHud,
            () -> { if (PerchClient.keystrokesHud  != null) PerchClient.keystrokesHud.toggle(); });
        addRow(btnX, startY + ROW_H * 6, "Free Camera",       PerchClient.freeCamera,
            () -> { if (PerchClient.freeCamera     != null) PerchClient.freeCamera.toggle(); });
        boolean loaded = net.fabricmc.loader.api.FabricLoader.getInstance().isModLoaded("hotwire");
        if (loaded) {
            tile(0, 201, 146, () -> "Hotwire", null, false, () -> {
                HotwirePanel panel = new HotwirePanel();
                if (panel.requestAccess()) GameGui.open(minecraft, panel);
            });
        }
        tile(loaded ? 150 : 0, 201, loaded ? 146 : 296, () -> "Done", null, false, this::onClose);
    }

    private void addRow(int x, int y, String name, Object module, Runnable toggler) {
        tile(x, y, 296, () -> name, () -> isOn(module), false, () -> {
            toggler.run();
            syncConfig();
        });
    }

    private static boolean isOn(Object m) {
        if (m instanceof com.perch.client.modules.Fullbright    x) return x.isEnabled();
        if (m instanceof com.perch.client.modules.FreeCamera     x) return x.isEnabled();
        if (m instanceof com.perch.client.modules.CpsCounter     x) return x.isEnabled();
        if (m instanceof com.perch.client.modules.ComboCounter   x) return x.isEnabled();
        if (m instanceof com.perch.client.modules.ReachDisplay   x) return x.isEnabled();
        if (m instanceof com.perch.client.modules.KeystrokesHud  x) return x.isEnabled();
        if (m instanceof com.perch.client.modules.FpsTpsDisplay  x) return x.isEnabled();
        return false;
    }

    private void syncConfig() {
        PerchConfig cfg = PerchClient.config;
        if (cfg == null) return;
        if (PerchClient.fpsTpsDisplay  != null) cfg.fpsTpsDisplay  = PerchClient.fpsTpsDisplay.isEnabled();
        if (PerchClient.cpsCounter     != null) cfg.cpsCounter     = PerchClient.cpsCounter.isEnabled();
        if (PerchClient.comboCounter   != null) cfg.comboCounter   = PerchClient.comboCounter.isEnabled();
        if (PerchClient.reachDisplay   != null) cfg.reachDisplay   = PerchClient.reachDisplay.isEnabled();
        if (PerchClient.fullbright     != null) cfg.fullbright     = PerchClient.fullbright.isEnabled();
        if (PerchClient.keystrokesHud  != null) cfg.keystrokesHud  = PerchClient.keystrokesHud.isEnabled();
        if (PerchClient.freeCamera     != null) cfg.freeCamera     = PerchClient.freeCamera.isEnabled();
        HudLayout.save();
        cfg.save();
    }

}
