package com.blossom.client.gui;

import com.blossom.client.HudLayout;

// One clock per open screen. No tick callbacks or background rendering.
final class UiMotion {
    private long previous = System.nanoTime();
    private float blend;
    private boolean enabled;
    private float reveal;

    void frame() {
        long now = System.nanoTime();
        enabled = HudLayout.motion();
        float seconds = Math.max(0, (now - previous) * 1.0e-9f);
        previous = now;
        blend = enabled ? (float)-Math.expm1(-seconds * 21) : 1;
        reveal = enabled ? Math.min(1, reveal + seconds * 4.5f) : 1;
    }

    float enter() {
        float t = 1 - reveal;
        return 1 - t * t * t;
    }

    float approach(float value, boolean active) {
        float target = active ? 1 : 0;
        float next = value + (target - value) * blend;
        return Math.abs(target - next) < .005f ? target : next;
    }

    static int alpha(int color, float amount) {
        return (color & 0xFFFFFF) | (Math.round((color >>> 24) * amount) << 24);
    }

    static int mix(int from, int to, float weight) {
        if (weight <= 0) return from;
        if (weight >= 1) return to;
        int color = 0;
        for (int shift = 0; shift < 32; shift += 8) {
            int a = (from >>> shift) & 255;
            int b = (to >>> shift) & 255;
            color |= Math.round(a + (b - a) * weight) << shift;
        }
        return color;
    }
}
