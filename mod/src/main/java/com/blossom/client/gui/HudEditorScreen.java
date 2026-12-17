package com.blossom.client.gui;

import com.blossom.client.HudLayout;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import org.lwjgl.glfw.GLFW;

public final class HudEditorScreen extends Screen {
    private int selected, offsetX, offsetY;
    private boolean moving;

    public HudEditorScreen() { super(Component.literal("Perch HUD editor")); }
    @Override public boolean isPauseScreen() { return false; }
    @Override public void removed() { HudLayout.save(); super.removed(); }
    @Override public void onClose() { minecraft.setScreen(new BlossomMenuScreen()); }

    @Override public void extractRenderState(GuiGraphicsExtractor g, int mx, int my, float delta) {
        g.fill(0, 0, width, height, 0x44000000);
        int middle = height / 2;
        if (!moving) {
            g.fill(width / 2 - 120, middle - 17, width / 2 + 120, middle + 17, 0xEA101010);
            g.centeredText(font, Component.literal("Drag or use arrows   /   Tab to cycle"), width / 2, middle - 11, 0xFFF7F7F7);
            g.centeredText(font, Component.literal("R resets selected   /   Esc saves"), width / 2, middle + 2, 0xFFFAFAFA);
        }
        for (int n = 1; n <= HudLayout.COUNT; n++) {
            int i = (selected + n) % HudLayout.COUNT;
            if (!HudLayout.editable(i)) continue;
            int x = HudLayout.left(i, width), y = HudLayout.top(i, height);
            int w = HudLayout.WIDTH[i], h = HudLayout.HEIGHT[i];
            g.fill(x, y, x + w, y + h, selected == i ? 0xFFFAFAFA : 0xFF888888);
            g.fill(x + 1, y + 1, x + w - 1, y + h - 1, 0xFF161616);
            g.centeredText(font, Component.literal(HudLayout.LABEL[i]), x + w / 2, y + (h - font.lineHeight) / 2, 0xFFFFFFFF);
        }
    }

    @Override public boolean mouseClicked(MouseButtonEvent event, boolean twice) {
        if (event.button() != 0) return false;
        for (int n = 0; n < HudLayout.COUNT; n++) {
            int i = (selected + HudLayout.COUNT - n) % HudLayout.COUNT;
            if (!HudLayout.editable(i)) continue;
            int dx = (int)event.x() - HudLayout.left(i, width);
            int dy = (int)event.y() - HudLayout.top(i, height);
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
        HudLayout.move(selected, (int)event.x() - offsetX, (int)event.y() - offsetY, width, height);
        return true;
    }

    @Override public boolean mouseReleased(MouseButtonEvent event) {
        if (event.button() != 0) return false;
        moving = false;
        return true;
    }

    @Override public boolean keyPressed(KeyEvent event) {
        int x = HudLayout.left(selected, width), y = HudLayout.top(selected, height);
        switch (event.key()) {
            case GLFW.GLFW_KEY_TAB -> { do { selected = (selected + 1) % HudLayout.COUNT; } while (!HudLayout.editable(selected)); return true; }
            case GLFW.GLFW_KEY_R -> { HudLayout.reset(selected); return true; }
            case GLFW.GLFW_KEY_LEFT -> x--;
            case GLFW.GLFW_KEY_RIGHT -> x++;
            case GLFW.GLFW_KEY_UP -> y--;
            case GLFW.GLFW_KEY_DOWN -> y++;
            default -> { return super.keyPressed(event); }
        }
        HudLayout.move(selected, x, y, width, height);
        return true;
    }
}
