package com.blossom.client.gui;

import com.blossom.client.GameGui;
import com.blossom.client.HudLayout;
import java.util.Locale;
import net.minecraft.client.input.KeyEvent;
import org.lwjgl.glfw.GLFW;

final class WidgetFinder extends PerchPanel {
    private final HudEditorScreen editor;
    private String query = "";
    private boolean favorites;
    private int page;

    WidgetFinder(HudEditorScreen editor) {
        super("Find widgets");
        this.editor = editor;
    }

    private void refresh() { page = 0; init(); }
    @Override public void removed() { HudLayout.save(); super.removed(); }
    @Override public void onClose() { GameGui.open(minecraft, editor); }

    @Override protected void arrange() {
        tile(0, 20, 196, () -> query.isEmpty() ? "Type to search" : query + "   /   Clear",
            null, false, () -> { query = ""; refresh(); });
        tile(200, 20, 96, () -> "Favorites", () -> favorites, false,
            () -> { favorites = !favorites; refresh(); });
        int matches = 0;
        for (int i = 0; i < HudLayout.COUNT; i++) {
            if (!com.blossom.client.HudSources.available(i)) continue;
            if (favorites && !HudLayout.favorite(i)) continue;
            if (!HudLayout.LABEL[i].toUpperCase(Locale.ROOT).contains(query)) continue;
            int n = matches++ - page * 16;
            if (n < 0 || n >= 16) continue;
            int id = i;
            tile(n % 2 * 150, 41 + n / 2 * 20, 146, () -> HudLayout.LABEL[id],
                id < HudLayout.EXTRA ? null : () -> HudLayout.enabled(id), false, () -> {
                    if (id >= HudLayout.EXTRA) {
                        editor.studio.start();
                        HudLayout.toggle(id);
                        editor.studio.commit();
                    }
                    editor.select(id);
                });
        }
        int pages = Math.max(1, (matches + 15) / 16);
        if (matches == 0) tile(0, 101, 296, () -> "No matches", null, false, () -> {});
        tile(0, 202, 146, () -> "Page " + (page + 1) + " / " + pages, null, false,
            () -> { page = (page + 1) % pages; init(); });
        tile(150, 202, 146, () -> "Back to editor", null, true, this::onClose);
    }

    @Override public boolean keyPressed(KeyEvent event) {
        int code = event.key();
        if (code == GLFW.GLFW_KEY_BACKSPACE && !query.isEmpty()) query = query.substring(0,query.length()-1);
        else if (query.length() < 20 && (code >= 'A' && code <= 'Z' || code >= '0' && code <= '9' || code == ' ' && !query.isEmpty()))
            query += (char)code;
        else return super.keyPressed(event);
        refresh();
        return true;
    }
}
