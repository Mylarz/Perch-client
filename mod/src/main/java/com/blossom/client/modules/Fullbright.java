package com.blossom.client.modules;

/**
 * Fullbright — Forces the game gamma to 16.0 (maximum) so all areas
 * are fully lit regardless of light level.
 *
 * Implemented via mixin into GameRenderer.getViewDistance() and
 * GameOptions.getGamma(). This class holds the enabled state only.
 *
 * The actual gamma override is in GameRendererMixin.
 */
public class Fullbright {

    private boolean enabled;

    /** The gamma value used when fullbright is on (16.0 = blindingly full) */
    public static final double FULLBRIGHT_GAMMA = 16.0;

    public Fullbright(boolean enabled) {
        this.enabled = enabled;
    }

    public boolean isEnabled() { return enabled; }

    public void toggle() {
        enabled = !enabled;
        com.blossom.client.BlossomClient.LOGGER
            .info("[Fullbright] {}", enabled ? "ON" : "OFF");
    }
}
