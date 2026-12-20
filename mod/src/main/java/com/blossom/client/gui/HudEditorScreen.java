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
    private static final Component HELP = Component.literal("Drag or use arrows   /   Tab to cycle");
    private static final Component RESET = Component.literal("R resets selected   /   Esc saves");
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
        int middle = height / 2;
        if (!moving) {
            g.fill(width / 2 - 120, middle - 17, width / 2 + 120, middle + 17, 0xEA101010);
            g.centeredText(font, HELP, width / 2, middle - 11, 0xFFF7F7F7);
            g.centeredText(font, RESET, width / 2, middle + 2, 0xFFFAFAFA);
        }
        int vw = viewWidth(), vh = viewHeight();
        HudLayout.prepare(vw, vh);
        float scale = HudLayout.scale();
        g.pose().pushMatrix().scale(scale, scale);
        for (int n = 1; n <= HudLayout.COUNT; n++) {
            int i = (selected + n) % HudLayout.COUNT;
            if (!HudLayout.editable(i)) continue;
            int x = HudLayout.left(i, vw), y = HudLayout.top(i, vh);
            int w = HudLayout.WIDTH[i], h = HudLayout.HEIGHT[i];
            g.fill(x, y, x + w, y + h, selected == i ? 0xFFFAFAFA : 0xFF888888);
            g.fill(x + 1, y + 1, x + w - 1, y + h - 1, 0xFF161616);
            g.centeredText(font, LABELS[i], x + w / 2, y + (h - font.lineHeight) / 2, 0xFFFFFFFF);
        }
        g.pose().popMatrix();
    }

    private int viewWidth() { return HudLayout.view(width); }
    private int viewHeight() { return HudLayout.view(height); }

    @Override public boolean mouseClicked(MouseButtonEvent event, boolean twice) {
        if (event.button() != 0) return false;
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
        int x = HudLayout.left(selected, viewWidth()), y = HudLayout.top(selected, viewHeight());
        switch (event.key()) {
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
