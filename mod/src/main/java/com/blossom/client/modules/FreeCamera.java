package com.blossom.client.modules;

import com.blossom.client.BlossomClient;
import net.minecraft.client.MinecraftClient;
import net.minecraft.entity.Entity;
import net.minecraft.util.math.Vec3d;

/**
 * FreeCamera — Detaches the camera from the player entity so you can
 * look around freely without changing your actual game position/rotation.
 *
 * Implemented via mixin into GameRenderer (see GameRendererMixin).
 * This class holds the state; the mixin reads it each frame.
 */
public class FreeCamera {

    private boolean enabled;

    // The free camera position (separate from player)
    public Vec3d cameraPos = Vec3d.ZERO;
    public float cameraYaw   = 0f;
    public float cameraPitch = 0f;

    // Movement speed in blocks/tick
    private static final float SPEED = 0.5f;

    public FreeCamera(boolean enabled) {
        this.enabled = enabled;
    }

    public boolean isEnabled() { return enabled; }

    public void toggle() {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client.player == null) return;

        enabled = !enabled;

        if (enabled) {
            // Snapshot current player position and angles
            Entity player = client.player;
            cameraPos  = player.getPos().add(0, player.getEyeHeight(player.getPose()), 0);
            cameraYaw  = player.getYaw();
            cameraPitch = player.getPitch();
            BlossomClient.LOGGER.info("[FreeCamera] Enabled at {}", cameraPos);
        } else {
            BlossomClient.LOGGER.info("[FreeCamera] Disabled");
        }
    }

    /**
     * Called by GameRendererMixin every frame to advance camera based on
     * WASD input in free-cam mode.
     */
    public void updateMovement(MinecraftClient client) {
        if (!enabled || client.player == null) return;

        float yawRad   = (float) Math.toRadians(cameraYaw);
        float pitchRad = (float) Math.toRadians(cameraPitch);

        float dx = 0, dy = 0, dz = 0;
        float speed = SPEED * (client.options.sprintKey.isPressed() ? 3f : 1f);

        if (client.options.forwardKey.isPressed())  { dz -= speed * Math.cos(yawRad); dx -= speed * Math.sin(yawRad); }
        if (client.options.backKey.isPressed())      { dz += speed * Math.cos(yawRad); dx += speed * Math.sin(yawRad); }
        if (client.options.leftKey.isPressed())      { dx -= speed * Math.cos(yawRad); dz += speed * Math.sin(yawRad); }
        if (client.options.rightKey.isPressed())     { dx += speed * Math.cos(yawRad); dz -= speed * Math.sin(yawRad); }
        if (client.options.jumpKey.isPressed())      { dy += speed; }
        if (client.options.sneakKey.isPressed())     { dy -= speed; }

        cameraPos = cameraPos.add(dx, dy, dz);
    }

    /**
     * Called by MouseMixin to redirect mouse look to free camera angles.
     */
    public void updateLook(double deltaX, double deltaY, float sensitivity) {
        if (!enabled) return;
        cameraYaw   += (float)(deltaX * sensitivity * 0.15);
        cameraPitch += (float)(deltaY * sensitivity * 0.15);
        cameraPitch = Math.max(-90f, Math.min(90f, cameraPitch));
    }
}
