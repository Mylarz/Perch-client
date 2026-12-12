package com.blossom.client.cosmetics;

import com.blossom.client.BlossomClient;
import com.blossom.client.config.BlossomConfig;
import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;

import javax.net.ssl.HttpsURLConnection;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

public class CapeManager {

    public static final Identifier CAPE_ID = Identifier.fromNamespaceAndPath("blossom", "player_cape");

    private static final int MAX_CAPE_BYTES = 1024 * 1024;
    private static final int CONNECT_TIMEOUT_MS = 10_000;
    private static final int READ_TIMEOUT_MS = 15_000;
    private static final long TOTAL_READ_TIMEOUT_MS = 30_000;

    private volatile boolean capeLoaded = false;
    private volatile boolean capeLoading = false;
    private final AtomicLong loadGeneration = new AtomicLong();

    public CapeManager() {
        BlossomConfig config = BlossomConfig.load();
        if (config.capeUrl != null && !config.capeUrl.isBlank()) loadCapeAsync(config.capeUrl);
    }

    public boolean isCapeLoaded() {
        return capeLoaded;
    }

    public synchronized void loadCapeAsync(String source) {
        long generation = loadGeneration.incrementAndGet();
        if (source == null || source.isBlank()) {
            capeLoading = false;
            capeLoaded = false;
            return;
        }

        capeLoading = true;
        capeLoaded = false;

        CompletableFuture.runAsync(() -> {
            try {
                byte[] imageData = readCapeData(source);
                if (generation != loadGeneration.get()) return;

                Minecraft client = Minecraft.getInstance();
                if (client == null) {
                    throw new IOException("Minecraft client is unavailable");
                }
                client.execute(() -> registerCape(imageData, generation));
            } catch (Exception error) {
                if (generation == loadGeneration.get()) {
                    BlossomClient.LOGGER.error("[Cape] Load failed: {}", error.getMessage());
                    capeLoading = false;
                    capeLoaded = false;
                }
            }
        });
    }

    private byte[] readCapeData(String source) throws Exception {
        if (source.startsWith("https://")) {
            return downloadHttpsCape(source);
        }
        if (source.contains("://")) {
            throw new IOException("Cape URLs must use HTTPS");
        }

        Path path = Path.of(source).toAbsolutePath().normalize();
        if (!Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) {
            throw new IOException("Cape file does not exist or is not a regular file");
        }
        long size = Files.size(path);
        if (size <= 0 || size > MAX_CAPE_BYTES) {
            throw new IOException("Cape file must be between 1 byte and 1 MiB");
        }

        try (InputStream input = Files.newInputStream(path)) {
            return readBounded(input, System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(TOTAL_READ_TIMEOUT_MS));
        }
    }

    private byte[] downloadHttpsCape(String value) throws Exception {
        URI uri = URI.create(value);
        if (!"https".equalsIgnoreCase(uri.getScheme())
            || uri.getHost() == null
            || uri.getUserInfo() != null
            || uri.getFragment() != null) {
            throw new IOException("Invalid HTTPS cape URL");
        }

        URL url = uri.toURL();
        if (!(url.openConnection() instanceof HttpsURLConnection connection)) {
            throw new IOException("Cape URL did not resolve to an HTTPS connection");
        }

        connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
        connection.setReadTimeout(READ_TIMEOUT_MS);
        connection.setInstanceFollowRedirects(false);
        connection.setRequestMethod("GET");
        connection.setRequestProperty("User-Agent", "BlossomClient/1.0");

        try {
            int status = connection.getResponseCode();
            if (status != HttpsURLConnection.HTTP_OK) {
                throw new IOException("Cape server returned HTTP " + status);
            }

            long contentLength = connection.getContentLengthLong();
            if (contentLength > MAX_CAPE_BYTES) {
                throw new IOException("Cape image exceeds the 1 MiB size limit");
            }

            try (InputStream input = connection.getInputStream()) {
                return readBounded(
                    input,
                    System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(TOTAL_READ_TIMEOUT_MS)
                );
            }
        } finally {
            connection.disconnect();
        }
    }

    private byte[] readBounded(InputStream input, long deadlineNanos) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int total = 0;
        int read;

        while ((read = input.read(buffer)) != -1) {
            if (System.nanoTime() > deadlineNanos) {
                throw new IOException("Cape download timed out");
            }
            total += read;
            if (total > MAX_CAPE_BYTES) {
                throw new IOException("Cape image exceeds the 1 MiB size limit");
            }
            output.write(buffer, 0, read);
        }

        if (total == 0) {
            throw new IOException("Cape image is empty");
        }
        return output.toByteArray();
    }

    private void validateCapePngHeader(byte[] data) throws IOException {
        byte[] signature = {
            (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A
        };
        if (data.length < 24) {
            throw new IOException("Cape image is not a valid PNG");
        }
        for (int i = 0; i < signature.length; i++) {
            if (data[i] != signature[i]) {
                throw new IOException("Cape image must be a PNG");
            }
        }

        int ihdrLength = ByteBuffer.wrap(data, 8, 4).order(ByteOrder.BIG_ENDIAN).getInt();
        if (ihdrLength != 13
            || data[12] != 'I'
            || data[13] != 'H'
            || data[14] != 'D'
            || data[15] != 'R') {
            throw new IOException("Cape PNG header is invalid");
        }

        int width = ByteBuffer.wrap(data, 16, 4).order(ByteOrder.BIG_ENDIAN).getInt();
        int height = ByteBuffer.wrap(data, 20, 4).order(ByteOrder.BIG_ENDIAN).getInt();
        if (width != 64 || (height != 32 && height != 64)) {
            throw new IOException("Cape image dimensions must be 64x32 or 64x64");
        }
    }

    private void registerCape(byte[] imageData, long generation) {
        NativeImage image = null;
        DynamicTexture texture = null;
        try {
            if (generation != loadGeneration.get()) return;

            image = NativeImage.read(new ByteArrayInputStream(imageData));
            if (image.getWidth() != 64 || (image.getHeight() != 32 && image.getHeight() != 64)) {
                throw new IOException("Decoded cape dimensions are invalid");
            }

            texture = new DynamicTexture(() -> "blossom_player_cape", image);
            image = null; // DynamicTexture now owns the NativeImage.
            if (generation != loadGeneration.get()) {
                texture.close();
                return;
            }

            Minecraft client = Minecraft.getInstance();
            client.getTextureManager().release(CAPE_ID);
            client.getTextureManager().register(CAPE_ID, texture);
            capeLoaded = true;
            capeLoading = false;
            BlossomClient.LOGGER.info("[Cape] Registered '{}'", CAPE_ID);
        } catch (Exception error) {
            if (image != null) image.close();
            if (texture != null) texture.close();
            if (generation == loadGeneration.get()) {
                BlossomClient.LOGGER.error("[Cape] Register failed: {}", error.getMessage());
                capeLoading = false;
                capeLoaded = false;
            }
        }
    }

    public synchronized void unload() {
        loadGeneration.incrementAndGet();
        capeLoaded = false;
        capeLoading = false;
        Minecraft client = Minecraft.getInstance();
        if (client != null) {
            client.getTextureManager().release(CAPE_ID);
        }
    }

    public void reloadCape(String newUrl) {
        loadCapeAsync(newUrl);
    }
}
