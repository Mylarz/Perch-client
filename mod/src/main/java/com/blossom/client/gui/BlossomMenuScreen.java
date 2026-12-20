package com.blossom.client.gui;

import com.blossom.client.GameGui;
import com.blossom.client.BlossomClient;
import com.blossom.client.HudLayout;
import com.blossom.client.config.BlossomConfig;

public final class BlossomMenuScreen extends PerchPanel {
    public BlossomMenuScreen() { super("Modules"); }

    @Override protected void arrange() {
        tile(0, 25, 146, () -> "Edit HUD layout", null, true,
            () -> GameGui.open(minecraft, new HudEditorScreen()));
        tile(150, 25, 146, () -> "More HUD widgets", null, false,
            () -> GameGui.open(minecraft, new WidgetScreen()));
        int btnX = 0, startY = 52;
        final int ROW_H = 20;
        addRow(btnX, startY,             "FPS & TPS Display", BlossomClient.fpsTpsDisplay,
            () -> { if (BlossomClient.fpsTpsDisplay  != null) BlossomClient.fpsTpsDisplay.toggle(); });
        addRow(btnX, startY + ROW_H,     "CPS Counter",       BlossomClient.cpsCounter,
            () -> { if (BlossomClient.cpsCounter     != null) BlossomClient.cpsCounter.toggle(); });
        addRow(btnX, startY + ROW_H * 2, "Combo Counter",     BlossomClient.comboCounter,
            () -> { if (BlossomClient.comboCounter   != null) BlossomClient.comboCounter.toggle(); });
        addRow(btnX, startY + ROW_H * 3, "Reach Display",     BlossomClient.reachDisplay,
            () -> { if (BlossomClient.reachDisplay   != null) BlossomClient.reachDisplay.toggle(); });
        addRow(btnX, startY + ROW_H * 4, "Fullbright",        BlossomClient.fullbright,
            () -> { if (BlossomClient.fullbright     != null) BlossomClient.fullbright.toggle(); });
        addRow(btnX, startY + ROW_H * 5, "Keystrokes HUD",    BlossomClient.keystrokesHud,
            () -> { if (BlossomClient.keystrokesHud  != null) BlossomClient.keystrokesHud.toggle(); });
        addRow(btnX, startY + ROW_H * 6, "Free Camera",       BlossomClient.freeCamera,
            () -> { if (BlossomClient.freeCamera     != null) BlossomClient.freeCamera.toggle(); });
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
        if (m instanceof com.blossom.client.modules.Fullbright    x) return x.isEnabled();
        if (m instanceof com.blossom.client.modules.FreeCamera     x) return x.isEnabled();
        if (m instanceof com.blossom.client.modules.CpsCounter     x) return x.isEnabled();
        if (m instanceof com.blossom.client.modules.ComboCounter   x) return x.isEnabled();
        if (m instanceof com.blossom.client.modules.ReachDisplay   x) return x.isEnabled();
        if (m instanceof com.blossom.client.modules.KeystrokesHud  x) return x.isEnabled();
        if (m instanceof com.blossom.client.modules.FpsTpsDisplay  x) return x.isEnabled();
        return false;
    }

    private void syncConfig() {
        BlossomConfig cfg = BlossomClient.config;
        if (cfg == null) return;
        if (BlossomClient.fpsTpsDisplay  != null) cfg.fpsTpsDisplay  = BlossomClient.fpsTpsDisplay.isEnabled();
        if (BlossomClient.cpsCounter     != null) cfg.cpsCounter     = BlossomClient.cpsCounter.isEnabled();
        if (BlossomClient.comboCounter   != null) cfg.comboCounter   = BlossomClient.comboCounter.isEnabled();
        if (BlossomClient.reachDisplay   != null) cfg.reachDisplay   = BlossomClient.reachDisplay.isEnabled();
        if (BlossomClient.fullbright     != null) cfg.fullbright     = BlossomClient.fullbright.isEnabled();
        if (BlossomClient.keystrokesHud  != null) cfg.keystrokesHud  = BlossomClient.keystrokesHud.isEnabled();
        if (BlossomClient.freeCamera     != null) cfg.freeCamera     = BlossomClient.freeCamera.isEnabled();
        HudLayout.save();
        cfg.save();
    }

}
