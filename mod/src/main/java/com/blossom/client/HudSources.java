package com.blossom.client;

import java.util.Objects;
import java.util.function.Supplier;

/** Client-thread API for optional mods. Suppliers return a cached single line or null when unavailable. */
public final class HudSources {
    private static final Supplier<?>[] providers = new Supplier<?>[266];
    private HudSources() {}

    public static Runnable register(int number, Supplier<String> source) {
        int slot = HudCatalog.slot(number);
        if (slot < 0 || HudCatalog.entry(slot).source() == HudCatalog.BUILT_IN)
            throw new IllegalArgumentException("Expected external HUD number");
        if (providers[number] != null) throw new IllegalStateException("Source already registered");
        providers[number] = Objects.requireNonNull(source);
        HudLayout.sourcesChanged();
        return () -> { if (providers[number] == source) { providers[number] = null; HudLayout.sourcesChanged(); } };
    }

    public static boolean available(int slot) {
        if (slot < HudCatalog.FIRST) return true;
        var entry = HudCatalog.entry(slot);
        return entry.source() != HudCatalog.EXTENSION || providers[entry.number()] != null;
    }

    public static String read(int number) {
        var provider = providers[number];
        if (provider == null) return null;
        try {
            String value = (String)provider.get();
            if (value == null || value.isBlank()) return null;
            return value.substring(0, Math.min(80, value.length())).replaceAll("[\\p{Cntrl}§]", "");
        } catch (RuntimeException | LinkageError error) {
            providers[number] = null;
            HudLayout.sourcesChanged();
            return null;
        }
    }
}
