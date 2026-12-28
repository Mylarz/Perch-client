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
    private static final String[] ACTIONS = {"Widgets", "Scale", "Snap", "Studio", "Done"};
    private boolean hidden;
    private int selected, offsetX, offsetY;
    private boolean moving, resizing;
    final Studio studio = new Studio();
    int target() { return selected; }
    void select(int i) {
        selected = HudLayout.editable(i) ? i : 0;
        studio.select(selected, false);
        feedback();
    }
    void history(boolean forward) {
        studio.history(forward);
        select(selected);
    }
    private void options() {
        GameGui.open(minecraft, new StudioPanel(this));
    }
    private final UiMotion motion = new UiMotion();
    private final float[] hover = new float[HudLayout.COUNT];
    private final float[] selection = new float[HudLayout.COUNT];
    private final float[] buttons = new float[ACTIONS.length];
    private float guides, toolbar = 1, pulse;
    private int toolbarOffset;

    private void feedback() {
        pulse = HudLayout.motion() ? 1 : 0;
    }

    public HudEditorScreen() { super(Component.literal("Perch HUD editor")); }
    @Override public boolean isPauseScreen() { return false; }
    @Override public void removed() { HudLayout.save(); super.removed(); }
    @Override public void onClose() { GameGui.open(minecraft, new BlossomMenuScreen()); }

    @Override public void extractRenderState(GuiGraphicsExtractor g, int mx, int my, float delta) {
        motion.frame();
        float enter = motion.enter();
        guides = motion.approach(guides, moving);
        toolbar = motion.approach(toolbar, !hidden && !moving);
        pulse = motion.approach(pulse, false);
        g.fill(0, 0, width, height, UiMotion.alpha(0x44000000, enter));
        int vw = viewWidth(), vh = viewHeight();
        HudLayout.prepare(vw, vh);
        float scale = HudLayout.scale();
        g.pose().pushMatrix().scale(scale, scale);
        if (guides > 0) {
            g.fill(vw / 2, 0, vw / 2 + 1, vh, UiMotion.alpha(0x80FFFFFF, guides));
            g.fill(0, vh / 2, vw, vh / 2 + 1, UiMotion.alpha(0x80FFFFFF, guides));
            if (studio.guideX >= 0) g.fill(studio.guideX, 0, studio.guideX + 1, vh, HudLayout.ink());
            if (studio.guideY >= 0) g.fill(0, studio.guideY, vw, studio.guideY + 1, HudLayout.ink());
            int grid = HudLayout.grid();
            if (grid > 0) {
                for (int x = 0; x < vw; x += grid) g.fill(x, 0, x + 1, vh, UiMotion.alpha(0x19FFFFFF, guides));
                for (int y = 0; y < vh; y += grid) g.fill(0, y, vw, y + 1, UiMotion.alpha(0x19FFFFFF, guides));
            }
        }
        for (int n = 1; n <= HudLayout.COUNT; n++) {
            int i = (selected + n) % HudLayout.COUNT;
            if (!HudLayout.editable(i)) continue;
            int x = HudLayout.left(i, vw), y = HudLayout.top(i, vh);
            int w = HudLayout.width(i), h = HudLayout.height(i);
            boolean hot = mx / scale >= x && mx / scale < x + w && my / scale >= y && my / scale < y + h;
            float heat = hover[i] = motion.approach(hover[i], hot && !moving);
            float focus = selection[i] = motion.approach(selection[i], studio.chosen[i]);
            int edge = UiMotion.mix(UiMotion.mix(0xFF686B73, 0xFFDDDDDD, heat), HudLayout.ink(), focus);
            int fill = UiMotion.mix(HudLayout.panel(i), 0xE1303239, focus * .45f);
            if (focus > 0 || (i == selected && pulse > 0)) {
                float flash = selected == i ? pulse : 0;
                int spread = 1 + Math.round(2 * flash);
                PerchPanel.surface(g, x - spread, y - spread, w + 2 * spread, h + 2 * spread,
                    UiMotion.alpha(HudLayout.ink(), .15f * focus + .32f * flash));
            }
            int border = UiMotion.alpha(edge, .55f + .45f * enter);
            StudioPaint.box(g, x, y, w, h, fill, false);
            StudioPaint.box(g, x, y, w, h, border, true);
            HudLayout.begin(g, i, x, y);
            try {
                StudioPaint.text(g, font, HudLayout.LABEL[i], x + HudLayout.WIDTH[i] / 2,
                    y + HudLayout.HEIGHT[i] / 2, HudLayout.WIDTH[i] - 14, HudLayout.accent(i));
            } finally { HudLayout.end(g); }
            if (HudLayout.locked(i)) StudioPaint.dot(g, x + 3, y + h / 2 - 2, 4, 0xFFFFCF85);
            else if (selected == i)
                StudioPaint.dot(g, x + w - 6, y + h - 6, 6, HudLayout.accent(i));
        }
        g.pose().popMatrix();
        toolbarOffset = Math.round(46 * (1 - toolbar));
        if (toolbar == 0) return;
        int x = barX(), y = height - 25 + toolbarOffset;
        g.pose().pushMatrix().translate(0, 46 * (1 - toolbar) - toolbarOffset);
        PerchPanel.surface(g, x - 5, y - 18, STEP * 5 + 7, 42, UiMotion.alpha(0xFA111116, .65f + .35f * enter));
        StudioPaint.box(g, x - 5, y - 18, STEP * 5 + 7, 42, 0x995B596F, true);
        StudioPaint.text(g, font, "PERCH", x + 22, y - 9, 36, HudLayout.ink());
        String subject = studio.count() > 1 ? studio.count() + " selected" : HudLayout.LABEL[selected];
        if(inspect)subject=com.blossom.client.modules.Performance.cost(selected);
        StudioPaint.text(g, font, subject, x + 101, y - 9, 98, 0xFFF3F3FA);
        StudioPaint.text(g, font, HudLayout.percent(selected) + "%", x + 172, y - 9, 36, HudLayout.ink());
        StudioPaint.text(g, font, inspect ? "Layer "+HudLayout.option(9,selected)+"  Rate "+HudLayout.option(10,selected) : studio.fixed() ? "Locked   H hide" : "RMB multi   I info",
            x + 243, y - 9, 93, 0xFFB8B8C6);
        for (int i = 0; i < ACTIONS.length; i++) {
            int px = x + i * STEP;
            boolean hot = !moving && !hidden && control(mx, my) == i;
            float heat = buttons[i] = motion.approach(buttons[i], hot);
            String label = switch (i) {
                case 1 -> HudLayout.choice(2);
                case 2 -> "Grid " + HudLayout.choice(4).replace(" px", "");
                default -> ACTIONS[i];
            };
            int color = i == 4 ? UiMotion.mix(HudLayout.ink(), 0xFFFFFFFF, heat)
                : i == 3 ? UiMotion.mix(0xFF484062, 0xFF605786, heat)
                : UiMotion.mix(0xFF26262F, 0xFF444450, heat);
            PerchPanel.surface(g, px, y, STEP - 3, 19, color);
            if (heat > 0) StudioPaint.box(g, px, y, STEP - 3, 19, UiMotion.alpha(HudLayout.ink(), .6f * heat), true);
            StudioPaint.text(g, font, label, px + 28, y + 9, STEP - 10, i == 4 ? 0xFF121315 : 0xFFFFFFFF);
        }
        g.pose().popMatrix();
    }

    private int barX() { return width / 2 - 146; }
    private int control(double px, double py) {
        double local = px - barX();
        py -= toolbarOffset;
        if (local < 0 || local >= STEP * 5 || local % STEP >= STEP - 3 ||
            py < height - 25 || py >= height - 6) return -1;
        return (int)local / STEP;
    }

    private int viewWidth() { return HudLayout.view(width); }
    private int viewHeight() { return HudLayout.view(height); }

    @Override public boolean mouseClicked(MouseButtonEvent event, boolean twice) {
        if (moving || event.button() < 0 || event.button() > 1) return false;
        if (!hidden && event.button() == 0) {
            switch (control(event.x(), event.y())) {
                case 0 -> { GameGui.open(minecraft, new WidgetFinder(this)); return true; }
                case 1 -> { cycle(2); return true; }
                case 2 -> { cycle(4); return true; }
                case 3 -> { options(); return true; }
                case 4 -> { onClose(); return true; }
            }
        }
        HudLayout.prepare(viewWidth(), viewHeight());
        for (int n = 0; n < HudLayout.COUNT; n++) {
            int i = (selected + HudLayout.COUNT - n) % HudLayout.COUNT;
            if (!HudLayout.editable(i)) continue;
            int dx = (int)(event.x() / HudLayout.scale()) - HudLayout.left(i, viewWidth());
            int dy = (int)(event.y() / HudLayout.scale()) - HudLayout.top(i, viewHeight());
            if (dx >= 0 && dy >= 0 && dx < HudLayout.width(i) && dy < HudLayout.height(i)) {
                if (event.button() == 1) {
                    if (studio.chosen[i]) select(i);
                    else { studio.select(i, true); selected = i; feedback(); }
                    return true;
                }
                if (!studio.chosen[i]) select(i);
                selected = i;
                if (studio.fixed()) return true;
                studio.start();
                studio.capture(viewWidth(), viewHeight());
                resizing = dx >= HudLayout.width(i) - 5 && dy >= HudLayout.height(i) - 5;
                offsetX = resizing ? dx - HudLayout.width(i) : dx;
                offsetY = dy;
                moving = true;
                feedback();
                return true;
            }
        }
        select(selected);
        return false;
    }

    private void cycle(int index) {
        studio.start();
        HudLayout.cycle(index);
        studio.commit();
        feedback();
    }

    @Override public boolean mouseDragged(MouseButtonEvent event, double dx, double dy) {
        if (!moving || event.button() != 0) return false;
        int x = (int)(event.x() / HudLayout.scale()) - offsetX;
        int y = (int)(event.y() / HudLayout.scale()) - offsetY;
        if (resizing) studio.size(selected, (x - studio.sx[selected]) * 100 / HudLayout.WIDTH[selected],
            viewWidth(), viewHeight());
        else studio.drag(selected, x, y, viewWidth(), viewHeight(), true);
        return true;
    }

    @Override public boolean mouseReleased(MouseButtonEvent event) {
        if (event.button() != 0 || !moving) return false;
        studio.commit();
        studio.guideX = studio.guideY = -1;
        feedback();
        moving = false;
        return true;
    }

    private boolean inspect;
    @Override public boolean keyPressed(KeyEvent event) {
        if (moving) {
            if (event.key() == GLFW.GLFW_KEY_ESCAPE) {
                studio.commit();
                moving = false;
            }
            return true;
        }
        HudLayout.prepare(viewWidth(), viewHeight());
        int x = HudLayout.left(selected, viewWidth()), y = HudLayout.top(selected, viewHeight());
        switch (event.key()) {
            case GLFW.GLFW_KEY_I -> {inspect=!inspect;return true;}
            case GLFW.GLFW_KEY_X, GLFW.GLFW_KEY_V -> {
                studio.distribute(event.key()==GLFW.GLFW_KEY_X,viewWidth(),viewHeight());feedback();return true;
            }
            case GLFW.GLFW_KEY_L, GLFW.GLFW_KEY_T -> {
                if(studio.fixed())return true;
                boolean layer=event.key()==GLFW.GLFW_KEY_L;
                int field=layer?9:10;
                studio.start();
                for(int i=5;i<HudLayout.COUNT;i++)if(studio.chosen[i] && (layer || (i<=16 && i!=7)))
                    HudLayout.change(field,i,HudLayout.option(field,i)+1);
                studio.commit();inspect=true;feedback();return true;
            }
            case GLFW.GLFW_KEY_H -> { hidden = !hidden; return true; }
            case GLFW.GLFW_KEY_G -> { cycle(4); return true; }
            case GLFW.GLFW_KEY_S -> { cycle(2); return true; }
            case GLFW.GLFW_KEY_E -> { options(); return true; }
            case GLFW.GLFW_KEY_Z -> { history(false); return true; }
            case GLFW.GLFW_KEY_Y -> { history(true); return true; }
            case GLFW.GLFW_KEY_TAB -> {
                do { selected = (selected + 1) % HudLayout.COUNT; } while (!HudLayout.editable(selected));
                select(selected);
                return true;
            }
            case GLFW.GLFW_KEY_R -> {
                if (!studio.fixed()) {
                    studio.start();
                    HudLayout.reset(selected);
                    studio.commit();
                    feedback();
                }
                return true;
            }
            case GLFW.GLFW_KEY_LEFT -> x--;
            case GLFW.GLFW_KEY_RIGHT -> x++;
            case GLFW.GLFW_KEY_UP -> y--;
            case GLFW.GLFW_KEY_DOWN -> y++;
            default -> { return super.keyPressed(event); }
        }
        if (!studio.fixed()) {
            studio.start();
            studio.capture(viewWidth(), viewHeight());
            studio.drag(selected, x, y, viewWidth(), viewHeight(), false);
            studio.commit();
        }
        return true;
    }
}
