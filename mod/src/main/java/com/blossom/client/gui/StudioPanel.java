package com.blossom.client.gui;

import com.blossom.client.GameGui;
import com.blossom.client.HudLayout;
import java.util.function.Supplier;

final class StudioPanel extends PerchPanel {
    private static final String[] ACCENT = {"Theme", "White", "Lilac", "Mint", "Gold", "Sky blue", "Yellow", "Orange"};
    private static final String[] PANEL = {"Theme", "Off", "25%", "50%", "75%", "100%", "Gradient"};
    private static final String[] SHADOW = {"Auto", "On", "Off"};
    private static final int[] COPY = {0, 1, 2, 6, 7, 8};
    private final HudEditorScreen editor;
    private final Studio studio;
    private boolean layouts,sharing;
    private String status = "RMB to multi-select";
    private int confirm;

    StudioPanel(HudEditorScreen editor) {
        super("HUD Studio");
        this.editor = editor;
        studio = editor.studio;
    }

    private int id() { return editor.target(); }
    private void option(int cell, Supplier<String> name, Runnable click) {
        tile(cell % 2 * 150, 41 + cell / 2 * 20, 146, name, null, false, click);
    }
    private void edit(Runnable action) {
        studio.start();
        action.run();
        studio.commit();
    }
    private void each(java.util.function.IntConsumer action) {
        edit(() -> {
            for (int i = 0; i < HudLayout.COUNT; i++) if (studio.chosen[i]) action.accept(i);
        });
    }
    private void step(int field) {
        int value = HudLayout.option(field, id()) + 1;
        each(i -> {
            if (field == 1) HudLayout.change(7, i, 0);
            HudLayout.change(field, i, value);
        });
    }
    private void scale(int amount) {
        if (studio.fixed()) return;
        int value = HudLayout.percent(id()) + amount;
        each(i -> HudLayout.resize(i, value));
    }
    private void preset(int... widgets) {
        edit(() -> studio.preset(widgets));
        editor.select(id());
        status = "Applied / Z to undo";
    }
    private void files(boolean save) {
        if (save && confirm != studio.slot) {
            confirm = studio.slot;
            status = "Press Save again to replace slot " + studio.slot;
            return;
        }
        confirm = 0;
        studio.start();
        boolean ok = save ? HudLayout.exportLayout(studio.slot) : HudLayout.importLayout(studio.slot);
        studio.commit();
        if (ok && !save) editor.select(id());
        status = ok ? (save ? "Saved" : "Loaded") + " slot " + studio.slot : "Missing layout or file error";
    }
    @Override public void removed() { HudLayout.save(); super.removed(); }
    @Override public void onClose() { GameGui.open(minecraft, editor); }

    @Override protected void arrange() {
        tile(0, 20, 146, () -> HudLayout.LABEL[id()] + (studio.count() > 1 ? " +" + (studio.count()-1) : ""),
            null, !layouts, () -> { layouts = false; status = "RMB to multi-select"; confirm = 0; init(); });
        tile(150, 20, 146, () -> "Layouts", null, layouts, () -> { layouts = true; init(); });
        if (layouts && sharing) {
            option(0,()->"Copy layout code",()->{
                try{minecraft.keyboardHandler.setClipboard(HudLayout.code());status="Code copied";}
                catch(Exception e){status="Could not copy layout";}
            });
            option(1,()->"Load code",()->{
                studio.start();
                try{status=HudLayout.pasteCode(minecraft.keyboardHandler.getClipboard())?"Loaded. Z to undo":"Invalid layout code";}
                catch(Exception e){status="Could not load layout";}
                finally{studio.commit();}
            });
            option(2,()->"Back to layouts",()->{sharing=false;init();});
        } else if (layouts) {
            option(0, () -> "Survival", () -> preset(5, 6, 12, 23, 39, 41, 44));
            option(1, () -> "PvP", () -> preset(12, 17, 23, 28, 29, 30, 44));
            option(2, () -> "Building", () -> preset(5, 6, 11, 13, 14, 39, 40, 42));
            option(3, () -> "Speedrun", () -> preset(5, 6, 7, 24, 30, 36, 37));
            option(4, () -> "Minimal", () -> preset());
            option(5, () -> "Flight", () -> preset(5, 7, 15, 31, 43, 45));
            option(6, () -> "Slot " + studio.slot + " / 3", () -> { studio.slot = studio.slot % 3 + 1; confirm = 0; status = "Slot " + studio.slot; });
            option(7, () -> "Load slot", () -> files(false));
            option(8, () -> "Save slot", () -> files(true));
            option(9, () -> "Share layout", () -> {sharing=true;init();});
            option(10, () -> HudLayout.scoped() ? "Unlink server" : "Link this server", () -> {
                if (HudLayout.scoped() && confirm!=100) { confirm=100; status="Click again to remove server overrides"; return; }
                status=HudLayout.toggleServer();
                confirm=0;
            });
            option(11, () -> "Target / "+HudLayout.choice(17), () -> edit(()->HudLayout.cycle(17)));
            option(12, () -> "Alerts / "+HudLayout.choice(16), () -> edit(()->HudLayout.cycle(16)));
            option(13, () -> "Opacity / "+HudLayout.opacity(id())+"%", () -> step(8));
        } else {
            option(0, () -> "Smaller   " + HudLayout.percent(id()) + "%", () -> scale(-10));
            option(1, () -> "Larger   " + HudLayout.percent(id()) + "%", () -> scale(10));
            option(2, () -> HudLayout.option(7,id()) == 0 ? "Accent / " + ACCENT[HudLayout.option(1,id())] : "Accent / Custom", () -> step(1));
            option(3, () -> "Panel / " + PANEL[HudLayout.option(2,id())], () -> step(2));
            option(4, () -> "Shadow / " + SHADOW[HudLayout.option(6,id())], () -> step(6));
            option(5, () -> HudLayout.favorite(id()) ? "Unfavorite" : "Favorite", () -> step(5));
            option(6, () -> "Copy style", () -> {
                studio.clipboard = new int[COPY.length];
                for (int n = 0; n < COPY.length; n++) studio.clipboard[n] = HudLayout.option(COPY[n],id());
                status = "Style copied";
            });
            option(7, () -> "Paste style", () -> {
                if (studio.clipboard == null) { status = "Copy a style first"; return; }
                each(i -> {
                    for (int n = 0; n < COPY.length; n++)
                        if (n != 0 || !HudLayout.locked(i)) HudLayout.change(COPY[n],i,studio.clipboard[n]);
                });
            });
            option(8, () -> studio.fixed() ? "Unlock" : "Lock", () -> {
                int value = studio.fixed() ? 0 : 1;
                each(i -> HudLayout.change(3,i,value));
            });
            option(9, () -> HudLayout.group(id()) != 0 ? "Ungroup" : "Group", () -> {
                if (HudLayout.group(id()) != 0) each(i -> HudLayout.change(4,i,0));
                else if (studio.count() > 1) edit(studio::connect);
                else status = "RMB another widget";
            });
            option(10, () -> studio.magnets ? "Guides / On" : "Guides / Off", () -> {
                studio.magnets = !studio.magnets;
                if (HudLayout.grid() != 0) status = "Turn grid off first";
            });
            option(11, () -> studio.prevent ? "Overlap / Block" : "Overlap / Allow", () -> studio.prevent = !studio.prevent);
            option(12, () -> "Reset widget", () -> each(i -> {
                if (HudLayout.locked(i)) return;
                for (int field : COPY) HudLayout.change(field,i,0);
                HudLayout.reset(i);
            }));
            option(13, () -> "Find widgets", () -> GameGui.open(minecraft, new WidgetFinder(editor)));
        }
        if (layouts) tile(0, 181, 296, () -> status, null, false, () -> {});
        else {
            tile(0, 181, 146, () -> "Custom color", null, false,
                () -> GameGui.open(minecraft, new TintPanel(this, id(), color -> each(i -> HudLayout.change(7,i,color+1)))));
            tile(150, 181, 146, () -> status, null, false, () -> {});
        }
        tile(0, 202, 71, () -> "Undo Z", null, false, () -> editor.history(false));
        tile(75, 202, 71, () -> "Redo Y", null, false, () -> editor.history(true));
        tile(150, 202, 146, () -> "Back to editor", null, true, this::onClose);
    }
}
