package com.blossom.client.gui;

import com.blossom.client.GameGui;
import com.blossom.client.BlossomClient;
import com.blossom.client.HudLayout;
import com.blossom.client.config.BlossomConfig;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.network.chat.Component;
import org.lwjgl.glfw.GLFW;

public class BlossomMenuScreen extends Screen {

    private static final int PANEL_W    = 220;
    private static final int ROW_H      = 21;
    private static final int ROWS       = 9;
    private static final int PANEL_H    = 32 + ROWS * ROW_H + 14;
    private static final int BTN_W      = 188;
    private static final int BTN_H      = 20;
    private static final int COLOR_BG   = 0x88000000;
    private static final int COLOR_PANEL= 0xF5101010;
    private static final int COLOR_ACCENT = 0xFFFAFAFA;
    private static final int COLOR_DIM  = 0xFF393939;

    public BlossomMenuScreen() { super(Component.literal("Perch  /  Modules")); }

    @Override public boolean isPauseScreen() { return false; }

    @Override
    protected void init() {
        int panelX = (this.width  - PANEL_W) / 2;
        int panelY = (this.height - PANEL_H) / 2;
        int btnX   = panelX + (PANEL_W - BTN_W) / 2;
        int startY = panelY + 32;

        addRenderableWidget(Button.builder(Component.literal("Edit HUD layout"),
            button -> GameGui.open(minecraft, new HudEditorScreen()))
            .bounds(btnX, startY + ROW_H * 7, BTN_W, BTN_H).build());
        addRenderableWidget(Button.builder(Component.literal("More HUD widgets"),
            button -> GameGui.open(minecraft, new WidgetScreen()))
            .bounds(btnX, startY + ROW_H * 8, BTN_W, BTN_H).build());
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
    }

    private void addRow(int x, int y, String name, Object module, Runnable toggler) {
        boolean on = isOn(module);
        addRenderableWidget(Button.builder(
            Component.literal("§f" + name + "   " + (on ? "§aON" : "§cOFF")),
            btn -> { toggler.run(); syncConfig(); GameGui.open(minecraft, new BlossomMenuScreen()); }
        ).bounds(x, y, BTN_W, BTN_H).build());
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

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        g.fill(0, 0, this.width, this.height, COLOR_BG);
        int px = (this.width  - PANEL_W) / 2;
        int py = (this.height - PANEL_H) / 2;
        g.fill(px, py, px + PANEL_W, py + PANEL_H, COLOR_PANEL);
        g.fill(px,              py,               px + PANEL_W,   py + 1,          COLOR_ACCENT);
        g.fill(px,              py,               px + 1,          py + PANEL_H,    COLOR_DIM);
        g.fill(px + PANEL_W-1,  py,               px + PANEL_W,   py + PANEL_H,    COLOR_DIM);
        g.fill(px,              py + PANEL_H - 1, px + PANEL_W,   py + PANEL_H,    COLOR_DIM);
        g.fill(px + 6,          py + 26,          px + PANEL_W-6, py + 27,         COLOR_DIM);
        g.centeredText(this.font, this.title, this.width / 2, py + 9, COLOR_ACCENT);
        g.centeredText(this.font, Component.literal("Esc to close"), this.width / 2, py + PANEL_H - 13, 0xFFBBBBBB);
        super.extractRenderState(g, mouseX, mouseY, delta);
    }

    @Override
    public boolean keyPressed(KeyEvent e) {
        if (e.key() == GLFW.GLFW_KEY_RIGHT_SHIFT) { onClose(); return true; }
        return super.keyPressed(e);
    }
}
