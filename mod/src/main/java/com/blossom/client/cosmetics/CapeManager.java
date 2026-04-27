package com.blossom.client.cosmetics;

import com.blossom.client.BlossomClient;
import com.blossom.client.config.BlossomConfig;
import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.CompletableFuture;

public class CapeManager {

    public static final Identifier CAPE_ID = Identifier.fromNamespaceAndPath("blossom", "player_cape");

    private boolean capeLoaded  = false;
    private boolean capeLoading = false;

    public CapeManager() {
        BlossomConfig config = BlossomConfig.load();
        if (config.capeUrl != null && !config.capeUrl.isBlank()) loadCapeAsync(config.capeUrl);
    }

    public boolean isCapeLoaded() { return capeLoaded; }

    public void loadCapeAsync(String url) {
        if (capeLoading || url == null || url.isBlank()) return;
        capeLoading = true;
        capeLoaded  = false;
        CompletableFuture.runAsync(() -> {
            try {
                BlossomClient.LOGGER.info("[Cape] Downloading from: {}", url);
                byte[] data;
                if (url.startsWith("http://") || url.startsWith("https://")) {
                    HttpClient http = HttpClient.newHttpClient();
                    HttpRequest req = HttpRequest.newBuilder()
                        .uri(URI.create(url)).header("User-Agent", "BlossomClient/1.0").build();
                    data = http.send(req, HttpResponse.BodyHandlers.ofByteArray()).body();
                } else {
                    data = Files.readAllBytes(Path.of(url));
                }
                final byte[] imageData = data;
                Minecraft.getInstance().execute(() -> {
                    try {
                        NativeImage image = NativeImage.read(new ByteArrayInputStream(imageData));
                        DynamicTexture texture = new DynamicTexture(() -> "blossom_player_cape", image);
                        Minecraft.getInstance().getTextureManager().register(CAPE_ID, texture);
                        capeLoaded = true; capeLoading = false;
                        BlossomClient.LOGGER.info("[Cape] Registered '{}'", CAPE_ID);
                    } catch (Exception e) {
                        BlossomClient.LOGGER.error("[Cape] Register failed: {}", e.getMessage());
                        capeLoading = false;
                    }
                });
            } catch (Exception e) {
                BlossomClient.LOGGER.error("[Cape] Download failed: {}", e.getMessage());
                capeLoading = false;
            }
        });
    }

    public void reloadCape(String newUrl) {
        capeLoaded = false; capeLoading = false; loadCapeAsync(newUrl);
    }
}
