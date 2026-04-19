package com.blossom.client.cosmetics;

import com.blossom.client.BlossomClient;
import com.blossom.client.config.BlossomConfig;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.texture.NativeImage;
import net.minecraft.client.texture.NativeImageBackedTexture;
import net.minecraft.util.Identifier;

import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.CompletableFuture;

/**
 * CapeManager — Downloads and registers a custom cape texture for the local player.
 *
 * The texture is fetched from the URL stored in blossom.json (written by launcher).
 * It is registered as a dynamic Minecraft texture so that PlayerEntityRendererMixin
 * can reference it via its Identifier.
 *
 * Cape format: standard 64×32 or 64×64 PNG (same as Optifine/vanilla capes).
 */
public class CapeManager {

    public static final Identifier CAPE_ID = Identifier.of("blossom", "player_cape");

    private boolean capeLoaded = false;
    private boolean capeLoading = false;

    public CapeManager() {
        BlossomConfig config = BlossomConfig.load();
        if (config.capeUrl != null && !config.capeUrl.isBlank()) {
            loadCapeAsync(config.capeUrl);
        }
    }

    public boolean isCapeLoaded() { return capeLoaded; }

    /**
     * Asynchronously downloads the cape PNG and registers it as a MC texture.
     */
    public void loadCapeAsync(String url) {
        if (capeLoading || url == null || url.isBlank()) return;
        capeLoading = true;
        capeLoaded  = false;

        CompletableFuture.runAsync(() -> {
            try {
                BlossomClient.LOGGER.info("[Cape] Downloading cape from: {}", url);
                byte[] data;

                if (url.startsWith("http://") || url.startsWith("https://")) {
                    HttpClient http = HttpClient.newHttpClient();
                    HttpRequest req = HttpRequest.newBuilder()
                        .uri(URI.create(url))
                        .header("User-Agent", "BlossomClient/1.0")
                        .build();
                    HttpResponse<byte[]> resp = http.send(req, HttpResponse.BodyHandlers.ofByteArray());
                    data = resp.body();
                } else {
                    // Local file path
                    data = Files.readAllBytes(Path.of(url));
                }

                final byte[] imageData = data;

                // Must register texture on the main thread
                MinecraftClient.getInstance().execute(() -> {
                    try {
                        NativeImage image = NativeImage.read(
                            new java.io.ByteArrayInputStream(imageData)
                        );
                        NativeImageBackedTexture texture = new NativeImageBackedTexture(image);
                        MinecraftClient.getInstance()
                            .getTextureManager()
                            .registerTexture(CAPE_ID, texture);
                        capeLoaded = true;
                        capeLoading = false;
                        BlossomClient.LOGGER.info("[Cape] Cape registered as '{}'", CAPE_ID);
                    } catch (Exception e) {
                        BlossomClient.LOGGER.error("[Cape] Failed to register texture: {}", e.getMessage());
                        capeLoading = false;
                    }
                });

            } catch (Exception e) {
                BlossomClient.LOGGER.error("[Cape] Failed to download cape: {}", e.getMessage());
                capeLoading = false;
            }
        });
    }

    /** Reload cape from a new URL */
    public void reloadCape(String newUrl) {
        capeLoaded  = false;
        capeLoading = false;
        loadCapeAsync(newUrl);
    }
}
