package com.blossom.client.modules;

/** Temporary maximum supported brightness in a private world. */
public class Fullbright {
    private boolean enabled;
    private Double previous;

    public void apply(net.minecraft.client.Minecraft mc, boolean playing) {
        var gamma=mc.options.gamma();
        if (enabled && playing && !com.blossom.client.HudLayout.multiplayer()) {
            if (previous==null) {
                previous=gamma.get();
                gamma.set(1.0);
            }
        } else if (previous!=null) {
            if (gamma.get()==1.0) gamma.set(previous);
            previous=null;
        }
    }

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
