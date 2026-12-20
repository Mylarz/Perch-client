package com.blossom.client.gui;

import com.blossom.client.GameGui;
import com.blossom.client.HudLayout;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import org.lwjgl.glfw.GLFW;

public final class HudEditorScreen extends Screen {
    private static final int STEP = 59;
    private static final String[] ACTIONS = {"Widgets", "Scale", "Snap", "Reset", "Done"};
    private boolean hidden;
    private static final Component[] LABELS = new Component[HudLayout.COUNT];
    static {
        for (int i = 0; i < LABELS.length; i++) LABELS[i] = Component.literal(HudLayout.LABEL[i]);
    }

    private int selected, offsetX, offsetY;
    private boolean moving;

    public HudEditorScreen() { super(Component.literal("Perch HUD editor")); }
    @Override public boolean isPauseScreen() { return false; }
    @Override public void removed() { HudLayout.save(); super.removed(); }
    @Override public void onClose() { GameGui.open(minecraft, new BlossomMenuScreen()); }

    @Override public void extractRenderState(GuiGraphicsExtractor g, int mx, int my, float delta) {
        g.fill(0, 0, width, height, 0x44000000);
        int vw = viewWidth(), vh = viewHeight();
        HudLayout.prepare(vw, vh);
        float scale = HudLayout.scale();
        g.pose().pushMatrix().scale(scale, scale);
        if (moving) {
            g.fill(vw / 2, 0, vw / 2 + 1, vh, 0x80FFFFFF);
            g.fill(0, vh / 2, vw, vh / 2 + 1, 0x80FFFFFF);
            int grid = HudLayout.grid();
            if (grid > 0) {
                for (int x = 0; x < vw; x += grid) g.fill(x, 0, x + 1, vh, 0x19FFFFFF);
                for (int y = 0; y < vh; y += grid) g.fill(0, y, vw, y + 1, 0x19FFFFFF);
            }
        }
        for (int n = 1; n <= HudLayout.COUNT; n++) {
            int i = (selected + n) % HudLayout.COUNT;
            if (!HudLayout.editable(i)) continue;
            int x = HudLayout.left(i, vw), y = HudLayout.top(i, vh);
            int w = HudLayout.WIDTH[i], h = HudLayout.HEIGHT[i];
            boolean hot = mx / scale >= x && mx / scale < x + w && my / scale >= y && my / scale < y + h;
            int edge = selected == i ? HudLayout.ink() : hot ? 0xFFDDDDDD : 0xFF686B73;
            PerchPanel.surface(g, x, y, w, h, edge);
            PerchPanel.surface(g, x + 1, y + 1, w - 2, h - 2, selected == i ? 0xFF303239 : 0xFF141518);
            g.centeredText(font, LABELS[i], x + w / 2, y + (h - font.lineHeight) / 2, edge == HudLayout.ink() ? edge : 0xFFE2E3E8);
        }
        g.pose().popMatrix();
        if (moving || hidden) return;
        int x = barX(), y = height - 25;
        PerchPanel.surface(g, x - 5, y - 18, STEP * 5 + 7, 42, 0xF5101114);
        String info = HudLayout.LABEL[selected] + "   " + HudLayout.left(selected, vw) + ", " +
            HudLayout.top(selected, vh) + "   /   Tab next   /   H hide";
        g.centeredText(font, Component.literal(info), width / 2, y - 13, HudLayout.ink());
        for (int i = 0; i < ACTIONS.length; i++) {
            int px = x + i * STEP;
            boolean hot = control(mx, my) == i;
            String label = switch (i) {
                case 1 -> HudLayout.choice(2);
                case 2 -> "Grid " + HudLayout.choice(4).replace(" px", "");
                default -> ACTIONS[i];
            };
            PerchPanel.surface(g, px, y, STEP - 3, 19, i == 4 ? HudLayout.ink() : hot ? 0xFF44464C : 0xFF26282E);
            g.centeredText(font, Component.literal(label), px + 28, y + 5, i == 4 ? 0xFF121315 : 0xFFFFFFFF);
        }
    }

    private int barX() { return width / 2 - 146; }
    private int control(double px, double py) {
        double local = px - barX();
        if (local < 0 || local >= STEP * 5 || local % STEP >= STEP - 3 ||
            py < height - 25 || py >= height - 6) return -1;
        return (int)local / STEP;
    }

    private int viewWidth() { return HudLayout.view(width); }
    private int viewHeight() { return HudLayout.view(height); }

    @Override public boolean mouseClicked(MouseButtonEvent event, boolean twice) {
        if (event.button() != 0) return false;
        if (!hidden) {
            switch (control(event.x(), event.y())) {
                case 0 -> { GameGui.open(minecraft, new WidgetScreen()); return true; }
                case 1 -> { HudLayout.cycle(2); return true; }
                case 2 -> { HudLayout.cycle(4); return true; }
                case 3 -> { HudLayout.reset(selected); return true; }
                case 4 -> { onClose(); return true; }
            }
        }
        HudLayout.prepare(viewWidth(), viewHeight());
        for (int n = 0; n < HudLayout.COUNT; n++) {
            int i = (selected + HudLayout.COUNT - n) % HudLayout.COUNT;
            if (!HudLayout.editable(i)) continue;
            int dx = (int)(event.x() / HudLayout.scale()) - HudLayout.left(i, viewWidth());
            int dy = (int)(event.y() / HudLayout.scale()) - HudLayout.top(i, viewHeight());
            if (dx >= 0 && dy >= 0 && dx < HudLayout.WIDTH[i] && dy < HudLayout.HEIGHT[i]) {
                selected = i;
                offsetX = dx;
                offsetY = dy;
                moving = true;
                return true;
            }
        }
        return false;
    }

    @Override public boolean mouseDragged(MouseButtonEvent event, double dx, double dy) {
        if (!moving || event.button() != 0) return false;
        HudLayout.move(selected, HudLayout.snap((int)(event.x() / HudLayout.scale()) - offsetX),
            HudLayout.snap((int)(event.y() / HudLayout.scale()) - offsetY), viewWidth(), viewHeight());
        return true;
    }

    @Override public boolean mouseReleased(MouseButtonEvent event) {
        if (event.button() != 0) return false;
        moving = false;
        return true;
    }

    @Override public boolean keyPressed(KeyEvent event) {
        HudLayout.prepare(viewWidth(), viewHeight());
        int x = HudLayout.left(selected, viewWidth()), y = HudLayout.top(selected, viewHeight());
        switch (event.key()) {
            case GLFW.GLFW_KEY_H -> { hidden = !hidden; return true; }
            case GLFW.GLFW_KEY_G -> { HudLayout.cycle(4); return true; }
            case GLFW.GLFW_KEY_S -> { HudLayout.cycle(2); return true; }
            case GLFW.GLFW_KEY_TAB -> { do { selected = (selected + 1) % HudLayout.COUNT; } while (!HudLayout.editable(selected)); return true; }
            case GLFW.GLFW_KEY_R -> { HudLayout.reset(selected); return true; }
            case GLFW.GLFW_KEY_LEFT -> x--;
            case GLFW.GLFW_KEY_RIGHT -> x++;
            case GLFW.GLFW_KEY_UP -> y--;
            case GLFW.GLFW_KEY_DOWN -> y++;
            default -> { return super.keyPressed(event); }
        }
        HudLayout.move(selected, x, y, viewWidth(), viewHeight());
        return true;
    }
}
