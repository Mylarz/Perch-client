package com.blossom.client.feature;

import net.minecraft.client.MinecraftClient;

public class FullbrightFeature {

    private boolean active = false;
    private double savedGamma = 1.0;

    public void toggle(MinecraftClient client) {
        active = !active;
        if (active) {
            savedGamma = client.options.gamma.getValue();
        } else {
            client.options.gamma.setValue(savedGamma);
        }
    }

    /** Called every client tick — keeps gamma pinned at 100 while active. */
    public void tick(MinecraftClient client) {
        if (active) {
            client.options.gamma.setValue(100.0);
        }
    }

    public boolean isActive() { return active; }
    public void setActive(boolean v) { active = v; }
}
