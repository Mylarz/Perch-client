package com.blossom.client.gui;

import com.blossom.client.GameGui;
import java.util.ArrayList;
import java.util.List;

// Only the public API is resolved, and only after the player selects Hotwire.
final class HotwirePanel extends PerchPanel {
    private static final int PAGE_SIZE = 6;
    private record Choice(String name, String description) {}
    private record Option(String group, String id, String label, List<Choice> choices, int chosen) {}
    private final List<Option> options = new ArrayList<>();
    private Class<?> contract;
    private Object api;
    private int page, next;
    private Option editing;
    private String summary = "Hotwire API unavailable";
    private String detail = "Check your Hotwire version";
    private boolean ready;

    HotwirePanel() { super("Hotwire"); }

    private Object read(String method) throws ReflectiveOperationException {
        return contract.getMethod(method).invoke(api);
    }

    private static Object field(Object value, String name) throws ReflectiveOperationException {
        return value.getClass().getMethod(name).invoke(value);
    }

    private static String text(Object value) {
        return String.valueOf(value).replaceAll("[\\p{Cntrl}§]", " ");
    }

    boolean requestAccess() {
        try {
            contract = Class.forName("dev.moon.hotwire.api.HotwireApi");
            api = contract.getMethod("getInstance").invoke(null);
            boolean pending = read("findOpeningPrompt") != null;
            read("showPrompt");
            // Leave the original prompt in control. Never accept on the player's behalf.
            if (pending || read("findOpeningPrompt") != null) return false;
            refresh();
        } catch (ReflectiveOperationException | LinkageError | RuntimeException error) {
            api = null;
        }
        return true;
    }

    private void refresh() {
        ready = false;
        options.clear();
        try {
            Object status = read("getStatus");
            String state = text(field(status, "state"));
            summary = "Hotwire / " + state;
            detail = text(field(status, "message"));
            if (!"READY".equals(state)) return;
            ready = true;
            com.blossom.client.modules.Telemetry.allowHotwire(contract, api);
            int mods = ((List<?>)read("getMods")).size();
            int pending = ((List<?>)read("getPendingTasks")).size();
            summary = mods + " mods   /   " + pending + " pending";
            Object profile = read("findCurrentProfile");
            detail = profile == null ? "No active profile" : "Profile / " + text(profile);
            for (Object group : (List<?>)read("getSettings")) {
                String title = text(field(group, "title"));
                for (Object setting : (List<?>)field(group, "settings")) {
                    int chosen = (int)field(setting, "chosen");
                    List<Choice> labels = new ArrayList<>();
                    for (Object choice : (List<?>)field(setting, "choices"))
                        labels.add(new Choice(text(field(choice, "name")), text(field(choice, "explains"))));
                    if (labels.size() < 2 || chosen < 0 || chosen >= labels.size()) continue;
                    options.add(new Option(title, (String)field(setting, "id"),
                        text(field(setting, "name")), labels, chosen));
                }
            }
        } catch (ReflectiveOperationException | LinkageError | RuntimeException error) {
            options.clear();
            detail = "Use Hotwire for settings";
        }
    }

    private String fit(String label) {
        if (font.width(label) <= 282) return label;
        return font.plainSubstrByWidth(label, 266) + "...";
    }

    private void change(Option option) {
        try {
            if (read("findOpeningPrompt") != null) {
                read("showPrompt");
                return;
            }
            editing = null;
            boolean ok = (boolean)contract.getMethod("chooseSetting", String.class, int.class)
                .invoke(api, option.id, next);
            refresh();
            if (!ok) detail = "Setting unchanged";
        } catch (ReflectiveOperationException | LinkageError | RuntimeException error) {
            detail = "Setting unavailable";
        }
        init();
    }

    private void openHotwire() {
        try {
            read("openScreen");
        } catch (ReflectiveOperationException | LinkageError | RuntimeException error) {
            detail = "Hotwire screen unavailable";
        }
    }

    @Override public void onClose() {
        if (editing == null) GameGui.open(minecraft, new BlossomMenuScreen());
        else { editing = null; init(); }
    }

    private void editChoice() {
        Option option = editing;
        Choice choice = option.choices.get(next);
        tile(0, 25, 296, () -> fit(option.group + " / " + option.label), null, false, () -> {});
        tile(0, 47, 296, () -> fit("Current / " + option.choices.get(option.chosen).name), null, false, () -> {});
        tile(0, 69, 296, () -> fit("Next / " + choice.name), null, false, () -> {
            next = (next + 1) % option.choices.size();
            init();
        });
        String rest = choice.description;
        for (int line = 0; line < 5 && !rest.isBlank(); line++) {
            String part = font.plainSubstrByWidth(rest, 280);
            if (part.isEmpty()) break;
            int space = part.lastIndexOf(' ');
            if (part.length() < rest.length() && space > 0) part = part.substring(0, space);
            String label = part;
            tile(0, 91 + line * 20, 296, () -> label, null, false, () -> {});
            rest = rest.substring(part.length()).stripLeading();
        }
        if (!rest.isBlank()) tile(0, 201, 146, () -> "Read in Hotwire", null, true, this::openHotwire);
        else if (next != option.chosen)
            tile(0, 201, 146, () -> "Apply", null, true, () -> change(option));
        tile(150, 201, 146, () -> "Cancel", null, false, this::onClose);
    }

    @Override protected void arrange() {
        if (editing != null) { editChoice(); return; }
        tile(0, 21, 296, () -> fit(summary), null, false, this::reload);
        tile(0, 41, 296, () -> fit(detail), null, false, this::reload);
        int pages = Math.max(1, (options.size() + PAGE_SIZE - 1) / PAGE_SIZE);
        page = Math.min(page, pages - 1);
        for (int row = 0; row < PAGE_SIZE; row++) {
            int index = page * PAGE_SIZE + row;
            if (index >= options.size()) break;
            Option opt = options.get(index);
            String name = opt.group + " / " + opt.label;
            String value = opt.choices.get(opt.chosen).name;
            if (font.width(name + "   " + value) > 282) name = opt.label;
            String label = fit(name + "   " + value);
            tile(0, 61 + row * 20, 296, () -> label, null, false, () -> {
                editing = opt;
                next = (opt.chosen + 1) % opt.choices.size();
                init();
            });
        }
        if (pages > 1) {
            tile(0, 181, 96, () -> "Previous", null, false, () -> {
                page = (page + pages - 1) % pages;
                init();
            });
            tile(200, 181, 96, () -> "Next", null, false, () -> {
                page = (page + 1) % pages;
                init();
            });
        }
        tile(100, 181, 96, () -> pages > 1 ? (page + 1) + " / " + pages : "Refresh",
            null, false, this::reload);
        if (api != null && ready)
            tile(0, 201, 146, () -> "Open Hotwire", null, true, this::openHotwire);
        tile(150, 201, 146, () -> "Back", null, false, this::onClose);
    }

    private void reload() {
        if (api != null) refresh();
        init();
    }
}
