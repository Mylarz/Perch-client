package com.blossom.client.gui;

import com.blossom.client.GameGui;
import com.blossom.client.HudCatalog;
import com.blossom.client.HudLayout;
import com.blossom.client.HudSources;
import com.blossom.client.modules.HudTimers;
import com.blossom.client.modules.Navigation;

final class LibraryPanel extends PerchPanel {
    private int group = -1, page;
    private String note = "Select a category";
    LibraryPanel() { super("Widget library"); }
    private void show(int category) {
        group = category;
        page = 0;
        note = group == -1 ? "Select a category" : "S sidebar     F local feed     + needs mod";
        init();
    }
    @Override public void onClose() {
        if (group >= 0) show(-1);
        else GameGui.open(minecraft, new WidgetScreen());
    }
    @Override public void removed() { HudLayout.save(); super.removed(); }
    @Override protected void arrange() {
        if (group == -1) {
            for (int i = 0; i < HudCatalog.GROUPS.length; i++) {
                int id = i;
                tile(i%2*150, 25+i/2*23, 146, () -> HudCatalog.GROUPS[id], null, false, () -> show(id));
            }
            tile(0, 144, 146, () -> "Timer controls", null, true, () -> show(10));
            tile(150, 144, 146, () -> "Search all", null, true,
                () -> GameGui.open(minecraft, new WidgetFinder(new HudEditorScreen())));
            tile(0, 168, 296, () -> "Waypoints and parkour", null, false, () -> show(11));
        } else if (group == 11) {
            tile(0,25,296, Navigation::label,null,true,Navigation::next);
            tile(0,49,146, () -> "Mark here",null,false,Navigation::mark);
            tile(150,49,146, () -> "Clear slot",null,false,Navigation::remove);
            tile(0,73,146, () -> "Save all slots",null,false,Navigation::save);
            tile(150,73,146, () -> "Load / import",null,false,Navigation::load);
            tile(0,100,146, () -> "Set start",null,false, () -> Navigation.gate(true));
            tile(150,100,146, () -> "Set finish",null,false, () -> Navigation.gate(false));
            tile(0,180,296, Navigation::groupLabel,null,false,Navigation::group);
            tile(0,132,296, Navigation::status,null,false, () -> {});
            tile(0,158,146, () -> "Name from clipboard",null,false,Navigation::rename);
            tile(150,158,146, () -> "Nearest point",null,false,Navigation::nearest);
        } else if (group == 10) {
            for (int i = 0; i < 3; i++) {
                int id = i;
                tile(0,25+i*24,96, () -> HudTimers.label(id),null,false, () -> HudTimers.adjust(id));
                tile(100,25+i*24,96, () -> "Start / restart",null,true, () -> HudTimers.start(id));
                tile(200,25+i*24,96, () -> "Clear",null,false, () -> HudTimers.clear(id));
            }
            tile(0,100,146, () -> "Start run",null,true,HudTimers::run);
            tile(150,100,146, () -> "Split",null,false,HudTimers::split);
            tile(0,124,146, () -> "Finish run",null,false,HudTimers::finish);
            tile(150,124,146, () -> "Reset run",null,false,HudTimers::reset);
            tile(0,148,146, HudTimers::alarmLabel,null,false,HudTimers::alarm);
            tile(150,148,146, HudTimers::goalLabel,null,false,HudTimers::goal);
            tile(0,172,296, HudTimers::reminderLabel,null,false,HudTimers::remind);
        } else {
            int count = 0;
            for (int i = HudCatalog.FIRST; i < HudLayout.COUNT; i++) {
                var entry = HudCatalog.entry(i);
                if (entry.group() != group) continue;
                int id = i, pos = count++ - page*14;
                if (pos < 0 || pos >= 14) continue;
                boolean linked = HudSources.available(id);
                String label = (!linked ? "+ " : entry.source() == HudCatalog.SIDEBAR ? "S  " : entry.source() == HudCatalog.FEED ? "F  " : "") + entry.name();
                tile(pos%2*150, 41+pos/2*20, 146, () -> label, linked ? () -> HudLayout.enabled(id) : null,
                    false, () -> {
                        if (linked) { HudLayout.toggle(id); if (entry.number()==200) init(); }
                        else note = "Requires Simple Voice Chat";
                    });
            }
            int pages = (count + 13) / 14;
            tile(0,20,296, () -> HudCatalog.GROUPS[group] + "   " + (page+1) + " / " + pages,
                null,true, () -> { page = (page+1)%pages; init(); });
            if (group==7 && HudLayout.enabled(HudCatalog.slot(200))) {
                String[] commands={"Previous","Play / pause","Next"};
                for(int n=0;n<3;n++) {
                    int action=n;
                    tile(n*100,181,96, () -> commands[action],null,true,
                        () -> com.blossom.client.modules.MusicSession.command(action+1));
                }
            } else tile(0,181,296, () -> note,null,false, () -> {});
        }
        tile(0, 201, 296, () -> "Back",null,false,this::onClose);
    }
}
