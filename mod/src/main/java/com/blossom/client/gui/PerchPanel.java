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
    private final UiMotion motion = new UiMotion();
    private float[] hover, switches;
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
        hover = new float[tiles.size()];
        switches = new float[tiles.size()];
        for (int i = 0; i < tiles.size(); i++) {
            BooleanSupplier toggle = tiles.get(i).toggle;
            if (toggle != null && toggle.getAsBoolean()) switches[i] = 1;
        }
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
        motion.frame();
        float enter = motion.enter();
        g.fill(0, 0, width, height, UiMotion.alpha(0x85040609, enter));
        surface(g, left - 7, top - 4, 310, 229, UiMotion.alpha(0x603F4148, enter));
        surface(g, left - 6, top - 3, 308, 227, UiMotion.alpha(0xF5101114, .75f + .25f * enter));
        g.centeredText(font, title, width / 2, top + 5, HudLayout.ink());
        for (int i = 0; i < tiles.size(); i++) {
            Tile t = tiles.get(i);
            boolean hot = t.contains(mx, my) || focus == i;
            int x = t.x, y = t.y, w = t.w;
            float heat = hover[i] = motion.approach(hover[i], hot);
            if (heat > 0) surface(g, x - 1, y - 1, w + 2, 20, UiMotion.alpha(0xFF888D98, heat));
            int fill = t.accent ? HudLayout.ink() : UiMotion.mix(0xFF202226, 0xFF373940, heat);
            int inset = Math.round((1 - enter) * 4);
            surface(g, x + inset, y, w - inset * 2, 18, fill);
            int center = x + w / 2;
            if (t.toggle != null) {
                boolean on = t.toggle.getAsBoolean();
                float pos = switches[i] = motion.approach(switches[i], on);
                surface(g, x + w - 23, y + 4, 18, 10, UiMotion.mix(0xFF484A50, HudLayout.ink(), pos));
                surface(g, x + w - 21 + Math.round(8 * pos), y + 6, 6, 6,
                    UiMotion.mix(0xFFBBBBBB, 0xFF151619, pos));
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
