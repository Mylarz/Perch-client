package com.blossom.client.feature;

import net.minecraft.client.MinecraftClient;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;

/**
 * Spectator-style free camera.
 *
 * When active the CameraMixin overrides the camera position/rotation each
 * frame with the values stored here. Movement (WASD + mouse) is handled
 * inside the mixin so the real player entity stays frozen in place.
 */
public class FreeCameraFeature {

    private boolean active = false;

    private double posX, posY, posZ;
    private float  yaw, pitch;

    /** Toggle free-camera. Stores the player's eye position as starting point. */
    public void toggle(MinecraftClient client) {
        active = !active;
        if (active && client.player != null) {
            Vec3d eye = client.player.getPos()
                    .add(0, client.player.getEyeHeight(client.player.getPose()), 0);
            posX  = eye.x;
            posY  = eye.y;
            posZ  = eye.z;
            yaw   = client.player.getYaw();
            pitch = client.player.getPitch();
        }
    }

    /** Called each client tick — move the free camera with WASD + sprint. */
    public void tick(MinecraftClient client) {
        if (!active || client.player == null) return;

        float speed = client.options.sprintKey.isPressed() ? 0.8f : 0.25f;

        float sinYaw = MathHelper.sin(yaw * MathHelper.RADIANS_PER_DEGREE);
        float cosYaw = MathHelper.cos(yaw * MathHelper.RADIANS_PER_DEGREE);

        if (client.options.forwardKey.isPressed()) {
            posX -= sinYaw * speed;
            posZ += cosYaw * speed;
            posY -= MathHelper.sin(pitch * MathHelper.RADIANS_PER_DEGREE) * speed;
        }
        if (client.options.backKey.isPressed()) {
            posX += sinYaw * speed;
            posZ -= cosYaw * speed;
            posY += MathHelper.sin(pitch * MathHelper.RADIANS_PER_DEGREE) * speed;
        }
        if (client.options.leftKey.isPressed()) {
            posX -= cosYaw * speed;
            posZ -= sinYaw * speed;
        }
        if (client.options.rightKey.isPressed()) {
            posX += cosYaw * speed;
            posZ += sinYaw * speed;
        }
        if (client.options.jumpKey.isPressed())  posY += speed;
        if (client.options.sneakKey.isPressed()) posY -= speed;
    }

    // ── Accessors used by CameraMixin ─────────────────────────────────────

    public boolean isActive() { return active; }

    public double getPosX() { return posX; }
    public double getPosY() { return posY; }
    public double getPosZ() { return posZ; }
    public float  getYaw()   { return yaw;   }
    public float  getPitch() { return pitch; }

    public void setYaw(float yaw)     { this.yaw   = yaw;   }
    public void setPitch(float pitch) { this.pitch = pitch; }
}
