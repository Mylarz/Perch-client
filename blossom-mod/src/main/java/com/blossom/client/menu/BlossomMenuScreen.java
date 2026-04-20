package com.blossom.client.menu;

import com.blossom.client.BlossomClient;
import com.blossom.client.config.BlossomConfig;
import com.blossom.client.util.RenderUtil;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.text.Text;

import java.util.ArrayList;
import java.util.List;

/**
 * Full-screen Blossom overlay opened by pressing Right Shift.
 * Displays toggle cards for every HUD element and feature.
 */
public class BlossomMenuScreen extends Screen {

    // ── Layout constants ──────────────────────────────────────────────────
    private static final int CARD_W  = 160;
    private static final int CARD_H  = 46;
    private static final int COLS    = 3;
    private static final int COL_GAP = 12;
    private static final int ROW_GAP = 12;

    private final List<ToggleCard> cards = new ArrayList<>();

    public BlossomMenuScreen() {
        super(Text.literal("Blossom"));
    }

    @Override
    protected void init() {
        super.init();
        cards.clear();

        BlossomConfig cfg = BlossomClient.getInstance().getConfig();

        cards.add(new ToggleCard("CPS Counter",
                "Shows clicks per second",
                () -> cfg.cpsCounterEnabled,
                v -> cfg.cpsCounterEnabled = v));

        cards.add(new ToggleCard("Combo Counter",
                "Tracks hit combos",
                () -> cfg.comboCounterEnabled,
                v -> cfg.comboCounterEnabled = v));

        cards.add(new ToggleCard("Reach Display",
                "Shows attack reach (blocks)",
                () -> cfg.reachDisplayEnabled,
                v -> cfg.reachDisplayEnabled = v));

        cards.add(new ToggleCard("Keystrokes",
                "WASD + Space + Shift keys",
                () -> cfg.keystrokesEnabled,
                v -> cfg.keystrokesEnabled = v));

        cards.add(new ToggleCard("FPS / Ping",
                "Client FPS and latency",
                () -> cfg.fpsTpsEnabled,
                v -> cfg.fpsTpsEnabled = v));

        cards.add(new ToggleCard("Fullbright",
                "Forces maximum gamma",
                () -> cfg.fullbrightEnabled,
                v -> {
                    cfg.fullbrightEnabled = v;
                    if (!v) BlossomClient.getInstance()
                            .getFullbrightFeature().setActive(false);
                    else    BlossomClient.getInstance()
                            .getFullbrightFeature().setActive(true);
                }));

        cards.add(new ToggleCard("Free Camera",
                "Detach camera from player",
                () -> cfg.freeCameraEnabled,
                v -> {
                    cfg.freeCameraEnabled = v;
                    BlossomClient.getInstance()
                            .getFreeCameraFeature().toggle(this.client);
                }));
    }

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, float delta) {
        // ── Dark overlay ─────────────────────────────────────────────────
        ctx.fill(0, 0, width, height, 0xCC050510);

        // ── Title ─────────────────────────────────────────────────────────
        String title = "✿  BLOSSOM  ✿";
        int titleW = textRenderer.getWidth(title);
        ctx.drawTextWithShadow(textRenderer, title, (width - titleW) / 2, 20, RenderUtil.PINK);

        // Gradient underline
        ctx.fillGradient((width - 200) / 2, 32, (width + 200) / 2, 33,
                RenderUtil.PINK, RenderUtil.PURPLE);

        // ── Cards ─────────────────────────────────────────────────────────
        int gridW  = COLS * CARD_W + (COLS - 1) * COL_GAP;
        int startX = (width  - gridW)  / 2;
        int startY = 50;

        for (int i = 0; i < cards.size(); i++) {
            int col = i % COLS;
            int row = i / COLS;
            int cx  = startX + col * (CARD_W + COL_GAP);
            int cy  = startY + row * (CARD_H + ROW_GAP);
            cards.get(i).render(ctx, textRenderer, cx, cy, CARD_W, CARD_H,
                    mouseX, mouseY);
        }

        // ── Footer hint ───────────────────────────────────────────────────
        String hint = "Right Shift / ESC to close";
        int hw = textRenderer.getWidth(hint);
        ctx.drawTextWithShadow(textRenderer, hint,
                (width - hw) / 2, height - 16, RenderUtil.GRAY);

        super.render(ctx, mouseX, mouseY, delta);
    }

    @Override
    public boolean mouseClicked(double mouseX, double mouseY, int button) {
        if (button != 0) return super.mouseClicked(mouseX, mouseY, button);

        BlossomConfig cfg = BlossomClient.getInstance().getConfig();
        int gridW  = COLS * CARD_W + (COLS - 1) * COL_GAP;
        int startX = (width  - gridW) / 2;
        int startY = 50;

        for (int i = 0; i < cards.size(); i++) {
            int col = i % COLS;
            int row = i / COLS;
            int cx  = startX + col * (CARD_W + COL_GAP);
            int cy  = startY + row * (CARD_H + ROW_GAP);

            if (mouseX >= cx && mouseX < cx + CARD_W &&
                mouseY >= cy && mouseY < cy + CARD_H) {
                cards.get(i).toggle();
                cfg.save();
                return true;
            }
        }
        return super.mouseClicked(mouseX, mouseY, button);
    }

    @Override
    public boolean keyPressed(int keyCode, int scanCode, int modifiers) {
        // Right Shift closes the menu
        if (keyCode == org.lwjgl.glfw.GLFW.GLFW_KEY_RIGHT_SHIFT) {
            this.close();
            return true;
        }
        return super.keyPressed(keyCode, scanCode, modifiers);
    }

    @Override
    public boolean shouldPause() { return false; }

    // ─────────────────────────────────────────────────────────────────────────
    // Inner record for a toggle card
    // ─────────────────────────────────────────────────────────────────────────

    private static final class ToggleCard {
        final String label;
        final String description;
        final java.util.function.BooleanSupplier getter;
        final java.util.function.Consumer<Boolean> setter;

        ToggleCard(String label, String description,
                   java.util.function.BooleanSupplier getter,
                   java.util.function.Consumer<Boolean> setter) {
            this.label       = label;
            this.description = description;
            this.getter      = getter;
            this.setter      = setter;
        }

        boolean isOn() { return getter.getAsBoolean(); }

        void toggle() { setter.accept(!isOn()); }

        void render(DrawContext ctx, net.minecraft.client.font.TextRenderer tr,
                    int x, int y, int w, int h, int mx, int my) {
            boolean on      = isOn();
            boolean hovered = mx >= x && mx < x + w && my >= y && my < y + h;

            // background
            int bg = hovered ? 0xCC200040 : RenderUtil.PANEL_BG;
            ctx.fill(x, y, x + w, y + h, bg);

            // border — pink if on, grey if off
            int borderCol = on ? RenderUtil.PINK : RenderUtil.BORDER;
            ctx.fill(x,         y,         x + w,     y + 1,     borderCol);
            ctx.fill(x,         y + h - 1, x + w,     y + h,     borderCol);
            ctx.fill(x,         y,         x + 1,     y + h,     borderCol);
            ctx.fill(x + w - 1, y,         x + w,     y + h,     borderCol);

            // label
            ctx.drawTextWithShadow(tr, label, x + 8, y + 8, RenderUtil.WHITE);

            // description
            ctx.drawTextWithShadow(tr, description, x + 8, y + 20, RenderUtil.GRAY);

            // toggle pill
            String pillText = on ? "ON" : "OFF";
            int pillColor   = on ? RenderUtil.PINK : 0xFF555555;
            int pillX = x + w - 32;
            int pillY = y + h / 2 - 5;
            ctx.fill(pillX, pillY, pillX + 26, pillY + 10, pillColor);
            int tw = tr.getWidth(pillText);
            ctx.drawTextWithShadow(tr, pillText,
                    pillX + (26 - tw) / 2, pillY + 1, RenderUtil.WHITE);
        }
    }
}
