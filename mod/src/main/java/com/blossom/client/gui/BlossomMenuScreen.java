package com.blossom.client.gui;

import com.blossom.client.BlossomClient;
import com.blossom.client.config.BlossomConfig;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.text.Text;
import org.lwjgl.glfw.GLFW;

/**
 * BlossomMenuScreen — In-game mod overlay.
 *
 * Open with Right Shift. Shows toggle buttons for all 7 Blossom modules.
 * Toggling a module calls its toggle() method, syncs the BlossomConfig,
 * and saves blossom.json so the launcher reflects the new state.
 *
 * shouldPause() = false so the game keeps running while the menu is open.
 */
public class BlossomMenuScreen extends Screen {

    // Panel geometry
    private static final int PANEL_W  = 220;
    private static final int ROW_H    = 26;
    private static final int ROWS     = 7;
    private static final int PANEL_H  = 34 + ROWS * ROW_H + 8;  // header + rows + footer
    private static final int BTN_W    = 188;
    private static final int BTN_H    = 20;

    // Blossom accent / palette
    private static final int COLOR_BG_FULL    = 0x88000000;  // full-screen dimmer
    private static final int COLOR_PANEL_BG   = 0xD0101820;  // dark navy panel
    private static final int COLOR_BORDER_TOP = 0xFFFF88AA;  // pink top border
    private static final int COLOR_BORDER_SIDE= 0x80FF88AA;  // translucent side border
    private static final int COLOR_TITLE      = 0xFFFF88AA;  // pink title text

    public BlossomMenuScreen() {
        super(Text.literal("✿ Blossom Mods"));
    }

    @Override
    public boolean shouldPause() {
        // Keep the game running while this menu is open
        return false;
    }

    @Override
    protected void init() {
        int panelX = (this.width  - PANEL_W) / 2;
        int panelY = (this.height - PANEL_H) / 2;
        int btnX   = panelX + (PANEL_W - BTN_W) / 2;
        int startY = panelY + 32;

        addModuleRow(btnX, startY,             "FPS & TPS Display",
            isOn(BlossomClient.fpsTpsDisplay),
            () -> { if (BlossomClient.fpsTpsDisplay != null) BlossomClient.fpsTpsDisplay.toggle(); });

        addModuleRow(btnX, startY + ROW_H,     "CPS Counter",
            isOn(BlossomClient.cpsCounter),
            () -> { if (BlossomClient.cpsCounter != null) BlossomClient.cpsCounter.toggle(); });

        addModuleRow(btnX, startY + ROW_H * 2, "Combo Counter",
            isOn(BlossomClient.comboCounter),
            () -> { if (BlossomClient.comboCounter != null) BlossomClient.comboCounter.toggle(); });

        addModuleRow(btnX, startY + ROW_H * 3, "Reach Display",
            isOn(BlossomClient.reachDisplay),
            () -> { if (BlossomClient.reachDisplay != null) BlossomClient.reachDisplay.toggle(); });

        addModuleRow(btnX, startY + ROW_H * 4, "Fullbright",
            isOn(BlossomClient.fullbright),
            () -> { if (BlossomClient.fullbright != null) BlossomClient.fullbright.toggle(); });

        addModuleRow(btnX, startY + ROW_H * 5, "Keystrokes HUD",
            isOn(BlossomClient.keystrokesHud),
            () -> { if (BlossomClient.keystrokesHud != null) BlossomClient.keystrokesHud.toggle(); });

        addModuleRow(btnX, startY + ROW_H * 6, "Free Camera",
            isOn(BlossomClient.freeCamera),
            () -> { if (BlossomClient.freeCamera != null) BlossomClient.freeCamera.toggle(); });
    }

    // ── Helper: build one toggle row ─────────────────────────────────────────

    private interface Toggler { void toggle(); }

    private void addModuleRow(int x, int y, String name, boolean enabled, Toggler toggler) {
        String label = buildLabel(name, enabled);
        addDrawableChild(
            ButtonWidget.builder(Text.literal(label), btn -> {
                toggler.toggle();
                syncConfig();
                // Reopen screen so button labels refresh
                this.client.setScreen(new BlossomMenuScreen());
            })
            .dimensions(x, y, BTN_W, BTN_H)
            .build()
        );
    }

    private static String buildLabel(String name, boolean enabled) {
        return "§f" + name + "   " + (enabled ? "§aON" : "§cOFF");
    }

    private static boolean isOn(Object module) {
        if (module instanceof com.blossom.client.modules.Fullbright  m) return m.isEnabled();
        if (module instanceof com.blossom.client.modules.FreeCamera   m) return m.isEnabled();
        if (module instanceof com.blossom.client.modules.CpsCounter   m) return m.isEnabled();
        if (module instanceof com.blossom.client.modules.ComboCounter  m) return m.isEnabled();
        if (module instanceof com.blossom.client.modules.ReachDisplay  m) return m.isEnabled();
        if (module instanceof com.blossom.client.modules.KeystrokesHud m) return m.isEnabled();
        if (module instanceof com.blossom.client.modules.FpsTpsDisplay m) return m.isEnabled();
        return false;
    }

    // ── Sync module states → config and persist ───────────────────────────────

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

        cfg.save();
    }

    // ── Rendering ─────────────────────────────────────────────────────────────

    @Override
    public void render(DrawContext context, int mouseX, int mouseY, float delta) {
        // Full-screen dim
        context.fill(0, 0, this.width, this.height, COLOR_BG_FULL);

        int px = (this.width  - PANEL_W) / 2;
        int py = (this.height - PANEL_H) / 2;

        // Panel background
        context.fill(px, py, px + PANEL_W, py + PANEL_H, COLOR_PANEL_BG);

        // Panel border
        context.fill(px,              py,              px + PANEL_W, py + 1,         COLOR_BORDER_TOP);
        context.fill(px,              py,              px + 1,        py + PANEL_H,   COLOR_BORDER_SIDE);
        context.fill(px + PANEL_W - 1, py,             px + PANEL_W, py + PANEL_H,   COLOR_BORDER_SIDE);
        context.fill(px,              py + PANEL_H - 1, px + PANEL_W, py + PANEL_H,  COLOR_BORDER_SIDE);

        // Divider below title
        context.fill(px + 6, py + 26, px + PANEL_W - 6, py + 27, COLOR_BORDER_SIDE);

        // Title
        context.drawCenteredTextWithShadow(this.textRenderer, this.title,
            this.width / 2, py + 9, COLOR_TITLE);

        // Hint: Right Shift to close
        context.drawCenteredTextWithShadow(this.textRenderer,
            Text.literal("§8[RShift] close"),
            this.width / 2, py + PANEL_H - 10, 0xFF666666);

        super.render(context, mouseX, mouseY, delta);
    }

    // ── Input ─────────────────────────────────────────────────────────────────

    @Override
    public boolean keyPressed(int keyCode, int scanCode, int modifiers) {
        if (keyCode == GLFW.GLFW_KEY_RIGHT_SHIFT) {
            close();
            return true;
        }
        return super.keyPressed(keyCode, scanCode, modifiers);
    }
}
