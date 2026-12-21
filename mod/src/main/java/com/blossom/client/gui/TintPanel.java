package com.blossom.client.gui;

import com.blossom.client.GameGui;
import com.blossom.client.HudLayout;
import java.util.function.IntConsumer;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.input.KeyEvent;
import org.lwjgl.glfw.GLFW;

final class TintPanel extends PerchPanel {
    private final StudioPanel parent;
    private final IntConsumer apply;
    private int rgb;
    private String hex;
    private boolean fresh = true;

    TintPanel(StudioPanel parent, int id, IntConsumer apply) {
        super("Widget color");
        this.parent = parent;
        this.apply = apply;
        set(HudLayout.accent(id) & 0xFFFFFF);
    }
    private void set(int color) {
        rgb = color;
        hex = String.format("%06X", color);
        fresh = true;
    }
    private void adjust(int shift, int amount) {
        int value = Math.clamp((rgb >> shift & 255) + amount, 0, 255);
        set((rgb & ~(255 << shift)) | (value << shift));
    }
    @Override public void onClose() { GameGui.open(minecraft, parent); }
    @Override protected void arrange() {
        tile(0, 62, 296, () -> "Type hex   /   #" + hex, null, false, () -> { hex = ""; fresh = false; });
        String[] channels = {"Red", "Green", "Blue"};
        for (int n = 0; n < 3; n++) {
            int shift = 16 - n * 8, y = 90 + n * 25;
            String name = channels[n];
            tile(0, y, 50, () -> "-16", null, false, () -> adjust(shift,-16));
            tile(54, y, 42, () -> "-1", null, false, () -> adjust(shift,-1));
            tile(100, y, 96, () -> name + " " + (rgb >> shift & 255), null, false, () -> {});
            tile(200, y, 42, () -> "+1", null, false, () -> adjust(shift,1));
            tile(246, y, 50, () -> "+16", null, false, () -> adjust(shift,16));
        }
        tile(0, 202, 146, () -> "Cancel", null, false, this::onClose);
        tile(150, 202, 146, () -> hex.length() == 6 ? "Apply" : "Enter 6 digits", null, true, () -> {
            if (hex.length() == 6) { apply.accept(rgb); onClose(); }
        });
    }
    @Override public void extractRenderState(GuiGraphicsExtractor g, int mx, int my, float delta) {
        super.extractRenderState(g, mx, my, delta);
        surface(g, left, top + 23, 296, 30, 0xFF000000 | rgb);
    }
    @Override public boolean keyPressed(KeyEvent event) {
        int code = event.key();
        if (code == GLFW.GLFW_KEY_BACKSPACE && !hex.isEmpty()) hex = hex.substring(0,hex.length()-1);
        else if (code >= '0' && code <= '9' || code >= 'A' && code <= 'F') {
            if (fresh) hex = "";
            if (hex.length() < 6) hex += (char)code;
        } else return super.keyPressed(event);
        fresh = false;
        if (hex.length() == 6) rgb = Integer.parseInt(hex,16);
        return true;
    }
}
