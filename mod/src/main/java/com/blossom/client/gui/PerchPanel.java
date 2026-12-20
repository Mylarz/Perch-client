package com.blossom.client.gui;

import com.blossom.client.HudLayout;
import java.util.ArrayList;
import java.util.List;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import org.lwjgl.glfw.GLFW;

abstract class PerchPanel extends Screen {
    private record Tile(int x, int y, int w, Supplier<String> label, BooleanSupplier toggle,
                        boolean accent, Runnable click) {
        boolean contains(double px, double py) {
            return px >= x && px < x + w && py >= y && py < y + 18;
        }
    }

    private final List<Tile> tiles = new ArrayList<>();
    private int focus = -1;
    protected int left, top;

    PerchPanel(String name) { super(Component.literal("PERCH   /   " + name)); }
    @Override public boolean isPauseScreen() { return false; }
    protected abstract void arrange();

    @Override protected void init() {
        left = width / 2 - 148;
        top = height / 2 - 110;
        tiles.clear();
        focus = -1;
        arrange();
    }

    protected void tile(int x, int y, int w, Supplier<String> label, BooleanSupplier toggle,
                        boolean accent, Runnable click) {
        tiles.add(new Tile(left + x, top + y, w, label, toggle, accent, click));
    }

    static void surface(GuiGraphicsExtractor g, int x, int y, int w, int h, int color) {
        g.fill(x + 2, y, x + w - 2, y + 1, color);
        g.fill(x, y + 1, x + w, y + h - 1, color);
        g.fill(x + 2, y + h - 1, x + w - 2, y + h, color);
    }

    @Override public void extractRenderState(GuiGraphicsExtractor g, int mx, int my, float delta) {
        g.fill(0, 0, width, height, 0x85040609);
        surface(g, left - 7, top - 4, 310, 229, 0x603F4148);
        surface(g, left - 6, top - 3, 308, 227, 0xF5101114);
        g.centeredText(font, title, width / 2, top + 5, HudLayout.ink());
        for (int i = 0; i < tiles.size(); i++) {
            Tile t = tiles.get(i);
            boolean hot = t.contains(mx, my) || focus == i;
            int x = t.x, y = t.y, w = t.w;
            if (hot) surface(g, x - 1, y - 1, w + 2, 20, 0xFF888D98);
            surface(g, x, y, w, 18, t.accent ? HudLayout.ink() : hot ? 0xFF373940 : 0xFF202226);
            int center = x + w / 2;
            if (t.toggle != null) {
                boolean on = t.toggle.getAsBoolean();
                surface(g, x + w - 23, y + 4, 18, 10, on ? HudLayout.ink() : 0xFF484A50);
                surface(g, x + w - (on ? 13 : 21), y + 6, 6, 6, on ? 0xFF151619 : 0xFFBBBBBB);
                center -= 12;
            }
            g.centeredText(font, Component.literal(t.label.get()), center, y + 5,
                t.accent ? 0xFF111215 : 0xFFF2F2F4);
        }
    }

    @Override public boolean mouseClicked(MouseButtonEvent event, boolean twice) {
        if (event.button() != 0) return false;
        for (Tile t : tiles) {
            if (t.contains(event.x(), event.y())) {
                focus = -1;
                t.click.run();
                return true;
            }
        }
        return false;
    }

    @Override public boolean keyPressed(KeyEvent event) {
        switch (event.key()) {
            case GLFW.GLFW_KEY_TAB, GLFW.GLFW_KEY_RIGHT, GLFW.GLFW_KEY_DOWN ->
                focus = (focus + 1) % tiles.size();
            case GLFW.GLFW_KEY_LEFT, GLFW.GLFW_KEY_UP ->
                focus = (Math.max(0, focus) + tiles.size() - 1) % tiles.size();
            case GLFW.GLFW_KEY_ENTER, GLFW.GLFW_KEY_SPACE -> {
                if (focus >= 0) tiles.get(focus).click.run();
            }
            case GLFW.GLFW_KEY_RIGHT_SHIFT -> onClose();
            default -> { return super.keyPressed(event); }
        }
        return true;
    }
}
