package com.blossom.client.config;

import com.google.gson.Gson;
import net.fabricmc.loader.api.FabricLoader;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.Instant;

/**
 * Reads the blossom.json config written by the Rust launcher
 * into the instance's config/ directory.
 */
public class BlossomConfig {

    public boolean freeCamera     = true;
    public boolean cpsCounter     = true;
    public boolean comboCounter   = true;
    public boolean reachDisplay   = true;
    public boolean fullbright     = false;
    public boolean keystrokesHud  = true;
    public boolean fpsTpsDisplay  = true;
    public String  capeUrl        = "";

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
                BlossomClient.LOGGER.warn("[Blossom] Failed to read config: {}", e.getMessage());
                Path backup = configFile.resolveSibling(
                    "blossom.json.corrupt-" + Instant.now().toEpochMilli()
                );
                try {
                    Files.move(configFile, backup, StandardCopyOption.REPLACE_EXISTING);
                    BlossomClient.LOGGER.warn("[Blossom] Preserved invalid config at {}", backup);
                } catch (IOException backupError) {
                    BlossomClient.LOGGER.error(
                        "[Blossom] Could not preserve invalid config. Defaults will be used without overwriting it: {}",
                        backupError.getMessage()
                    );
                    return new BlossomConfig();
                }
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
        Path parent = path.getParent();
        Path temporary = null;
        try {
            if (parent == null) throw new IOException("Config path has no parent directory");
            Files.createDirectories(parent);
            temporary = Files.createTempFile(parent, "blossom-config-", ".tmp");
            try (Writer writer = Files.newBufferedWriter(
                temporary,
                StandardCharsets.UTF_8,
                StandardOpenOption.CREATE,
                StandardOpenOption.TRUNCATE_EXISTING,
                StandardOpenOption.WRITE
            )) {
                GSON.toJson(this, writer);
            }
            try {
                Files.move(
                    temporary,
                    path,
                    StandardCopyOption.ATOMIC_MOVE,
                    StandardCopyOption.REPLACE_EXISTING
                );
            } catch (AtomicMoveNotSupportedException unsupported) {
                Files.move(temporary, path, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (Exception error) {
            BlossomClient.LOGGER.error("[Blossom] Failed to save config: {}", error.getMessage());
            try {
                if (temporary != null) Files.deleteIfExists(temporary);
            } catch (IOException cleanupError) {
                BlossomClient.LOGGER.warn("[Blossom] Could not clean temporary config file: {}", cleanupError.getMessage());
            }
        }
    }

    // Shadow logger to avoid circular dependency with main entrypoint
    private static class BlossomClient {
        static final org.slf4j.Logger LOGGER =
            org.slf4j.LoggerFactory.getLogger("blossom-client");
    }
}
