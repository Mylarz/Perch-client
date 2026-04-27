package com.blossom.client.modules;

import com.blossom.client.BlossomClient;
import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.phys.Vec3;

public class FreeCamera {

    private boolean enabled;

    public Vec3   cameraPos   = Vec3.ZERO;
    public float  cameraYaw   = 0f;
    public float  cameraPitch = 0f;

    private static final float SPEED = 0.5f;

    public FreeCamera(boolean enabled) { this.enabled = enabled; }

    public boolean isEnabled() { return enabled; }

    public void toggle() {
        Minecraft client = Minecraft.getInstance();
        if (client.player == null) return;
        enabled = !enabled;
        if (enabled) {
            Entity player = client.player;
            cameraPos   = player.getEyePosition();
            cameraYaw   = player.getYRot();
            cameraPitch = player.getXRot();
            BlossomClient.LOGGER.info("[FreeCamera] Enabled at {}", cameraPos);
        } else {
            BlossomClient.LOGGER.info("[FreeCamera] Disabled");
        }
    }

    public void updateMovement(Minecraft client) {
        if (!enabled || client.player == null) return;

        float yawRad = (float) Math.toRadians(cameraYaw);

        float dx = 0, dy = 0, dz = 0;
        float speed = SPEED * (client.options.keySprint.isDown() ? 3f : 1f);

        if (client.options.keyUp.isDown())    { dz -= speed * (float)Math.cos(yawRad); dx -= speed * (float)Math.sin(yawRad); }
        if (client.options.keyDown.isDown())  { dz += speed * (float)Math.cos(yawRad); dx += speed * (float)Math.sin(yawRad); }
        if (client.options.keyLeft.isDown())  { dx -= speed * (float)Math.cos(yawRad); dz += speed * (float)Math.sin(yawRad); }
        if (client.options.keyRight.isDown()) { dx += speed * (float)Math.cos(yawRad); dz -= speed * (float)Math.sin(yawRad); }
        if (client.options.keyJump.isDown())  { dy += speed; }
        if (client.options.keyShift.isDown()) { dy -= speed; }

        cameraPos = cameraPos.add(dx, dy, dz);
    }

    public void updateLook(double deltaX, double deltaY, float sensitivity) {
        if (!enabled) return;
        cameraYaw   += (float)(deltaX * sensitivity * 0.15);
        cameraPitch += (float)(deltaY * sensitivity * 0.15);
        cameraPitch = Math.max(-90f, Math.min(90f, cameraPitch));
    }
}
