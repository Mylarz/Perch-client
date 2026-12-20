package com.blossom.client.modules;

import com.blossom.client.BlossomClient;
import net.fabricmc.loader.api.FabricLoader;
import java.nio.file.Files;
import java.util.function.LongUnaryOperator;

/** Optional extension boundary. No Sodium or companion classes on Perch's class path are required. */
public final class SodiumBridge {
    private static final long DEFAULT = 50_000_000L;
    private LongUnaryOperator extension;

    public SodiumBridge() {
        try {
            var loader = FabricLoader.getInstance();
            if (!loader.isModLoaded("sodium") || !loader.isModLoaded("perch_sodium") ||
                Files.exists(loader.getConfigDir().resolve("perch-sodium.off"))) return;
            var providers = loader.getEntrypointContainers("perch:frame_budget", LongUnaryOperator.class);
            for (var provider : providers) {
                if (!provider.getProvider().getMetadata().getId().equals("perch_sodium")) continue;
                extension = provider.getEntrypoint();
                BlossomClient.LOGGER.info("[Perch] Sodium companion active");
                break;
            }
        } catch (RuntimeException | LinkageError | AssertionError failure) {
            disable(failure);
        }
    }

    private void disable(Throwable failure) {
        extension = null;
        BlossomClient.LOGGER.warn("[Perch] Sodium companion disabled for this session", failure);
    }

    public boolean active() { return extension != null; }

    public long period(long now) {
        if (extension != null) {
            try {
                long period = extension.applyAsLong(now);
                if (period == DEFAULT || period == 100_000_000L) return period;
                disable(new IllegalStateException("Invalid HUD period"));
            } catch (RuntimeException | LinkageError | AssertionError failure) {
                disable(failure);
            }
        }
        return DEFAULT;
    }
}
