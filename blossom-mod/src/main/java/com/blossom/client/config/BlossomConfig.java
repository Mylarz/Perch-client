package com.blossom.client.config;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;

import java.io.Reader;
import java.io.Writer;
import java.nio.file.Files;
import java.nio.file.Path;

public class BlossomConfig {

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final Path CONFIG_PATH =
            FabricLoader.getInstance().getConfigDir().resolve("blossom.json");

    // ── HUD toggles ──────────────────────────────────────────────────────────
    public boolean cpsCounterEnabled  = true;
    public boolean comboCounterEnabled = true;
    public boolean reachDisplayEnabled = true;
    public boolean keystrokesEnabled  = true;
    public boolean fpsTpsEnabled      = true;

    // ── Feature toggles ──────────────────────────────────────────────────────
    public boolean fullbrightEnabled  = false;
    public boolean freeCameraEnabled  = false;

    // ── HUD positions ────────────────────────────────────────────────────────
    public int cpsX   = 4;  public int cpsY   = 4;
    public int comboX = 4;  public int comboY = 20;
    public int reachX = 4;  public int reachY = 36;
    public int fpsX   = 4;  public int fpsY   = 52;
    public int keystrokesX = 4; public int keystrokesY = 70;

    // ─────────────────────────────────────────────────────────────────────────

    public static BlossomConfig load() {
        if (Files.exists(CONFIG_PATH)) {
            try (Reader r = Files.newBufferedReader(CONFIG_PATH)) {
                BlossomConfig cfg = GSON.fromJson(r, BlossomConfig.class);
                return cfg != null ? cfg : new BlossomConfig();
            } catch (Exception e) {
                return new BlossomConfig();
            }
        }
        BlossomConfig cfg = new BlossomConfig();
        cfg.save();
        return cfg;
    }

    public void save() {
        try {
            Files.createDirectories(CONFIG_PATH.getParent());
            try (Writer w = Files.newBufferedWriter(CONFIG_PATH)) {
                GSON.toJson(this, w);
            }
        } catch (Exception ignored) {}
    }
}
