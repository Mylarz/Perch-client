package com.blossom.client.modules;

import net.minecraft.client.Minecraft;

/**
 * Fullbright gamma override. The user's original gamma is restored when the
 * module is disabled and when the client shuts down.
 */
public class Fullbright {

    private boolean enabled;
    private boolean originalGammaCaptured;
    private double originalGamma;

    public static final double FULLBRIGHT_GAMMA = 16.0;

    public Fullbright(boolean enabled) {
        this.enabled = enabled;
    }

    public boolean isEnabled() {
        return enabled;
    }

    public void toggle() {
        enabled = !enabled;
        BlossomClientLogger.log(enabled ? "ON" : "OFF");
    }

    public void apply(Minecraft client) {
        if (client == null) return;

        if (enabled) {
            if (!originalGammaCaptured) {
                originalGamma = client.options.gamma().get();
                originalGammaCaptured = true;
            }
            if (Double.compare(client.options.gamma().get(), FULLBRIGHT_GAMMA) != 0) {
                client.options.gamma().set(FULLBRIGHT_GAMMA);
            }
        } else {
            restore(client);
        }
    }

    public void restore(Minecraft client) {
        if (client == null || !originalGammaCaptured) return;
        client.options.gamma().set(originalGamma);
        originalGammaCaptured = false;
    }

    private static final class BlossomClientLogger {
        private static void log(String state) {
            com.blossom.client.BlossomClient.LOGGER.info("[Fullbright] {}", state);
        }
    }
}
