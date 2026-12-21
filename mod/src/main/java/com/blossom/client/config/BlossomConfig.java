package com.blossom.client.config;

import com.google.gson.Gson;
import net.fabricmc.loader.api.FabricLoader;
import java.io.*;
import java.nio.file.*;

/**
 * Reads the blossom.json config written by the Rust launcher
 * into the instance's config/ directory.
 */
public class BlossomConfig {

    public boolean freeCamera     = false;
    public boolean cpsCounter     = true;
    public boolean comboCounter   = true;
    public boolean reachDisplay   = true;
    public boolean fullbright     = false;
    public boolean keystrokesHud  = true;
    public boolean fpsTpsDisplay  = true;
    public String  capeUrl        = "";

    public Keybinds keybinds;

    public static class Keybinds {
        public String menu;
        public String free_camera;
        public String fullbright;
        public String combo_counter_reset;
    }

    private static final Gson GSON = new Gson();

    public static BlossomConfig load() {
        Path configFile = FabricLoader.getInstance()
            .getConfigDir()
            .resolve("blossom.json");

        if (Files.exists(configFile)) {
            try (Reader r = Files.newBufferedReader(configFile)) {
                BlossomConfig cfg = GSON.fromJson(r, BlossomConfig.class);
                if (cfg != null) return cfg;
            } catch (Exception e) {
                BlossomClient.LOGGER.warn("[Perch] Failed to read config, using defaults: {}", e.getMessage());
            }
        }

        // Write defaults so launcher can see the file
        BlossomConfig defaults = new BlossomConfig();
        defaults.save(configFile);
        return defaults;
    }

    /** Save current state back to blossom.json in the game's config directory. */
    public void save() {
        Path configFile = FabricLoader.getInstance()
            .getConfigDir()
            .resolve("blossom.json");
        save(configFile);
    }

    private void save(Path path) {
        try {
            Files.createDirectories(path.getParent());
            try (Writer w = Files.newBufferedWriter(path)) {
                GSON.toJson(this, w);
            }
        } catch (Exception ignored) {}
    }

    // Shadow logger to avoid circular dependency with main entrypoint
    private static class BlossomClient {
        static final org.slf4j.Logger LOGGER =
            org.slf4j.LoggerFactory.getLogger("blossom-client");
    }
}
