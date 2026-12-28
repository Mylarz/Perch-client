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

    private long previous;

    private Object world;
    // Detached view requires a fresh deliberate activation in each private world.
    public FreeCamera(boolean enabled) {}
    private static boolean allowed(Minecraft client) {
        var integrated=client.getSingleplayerServer();
        return client.level!=null && client.player!=null && integrated!=null && !integrated.isPublished();
    }
    public void checkWorld(Minecraft client) {
        if (enabled && (client.level!=world || !allowed(client))) { enabled=false; world=null; }
    }

    public boolean isEnabled() { if (enabled) checkWorld(Minecraft.getInstance()); return enabled; }

    public void toggle() {
        Minecraft client = Minecraft.getInstance();
        if (!allowed(client)) { enabled=false; world=null; return; }
        world=enabled ? null : client.level;
        enabled = !enabled;
        if (enabled) {
            Entity player = client.player;
            previous=System.nanoTime();
            cameraPos   = player.getEyePosition();
            cameraYaw   = player.getYRot();
            cameraPitch = player.getXRot();
            BlossomClient.LOGGER.info("[FreeCamera] Enabled");
        } else {
            BlossomClient.LOGGER.info("[FreeCamera] Disabled");
        }
    }

    public void updateMovement(Minecraft client) {
        if (!enabled || client.player == null) return;

        long now=System.nanoTime();
        double dt=Math.min(.05,Math.max(0,(now-previous)/1e9));
        previous=now;
        if(client.isPaused() || !client.isWindowActive() || com.blossom.client.GameGui.screen(client)!=null) return;
        double yaw=Math.toRadians(cameraYaw);
        var o=client.options;
        int ahead=(o.keyUp.isDown()?1:0)-(o.keyDown.isDown()?1:0);
        int right=(o.keyRight.isDown()?1:0)-(o.keyLeft.isDown()?1:0);
        int up=(o.keyJump.isDown()?1:0)-(o.keyShift.isDown()?1:0);
        int len=ahead*ahead+right*right+up*up;
        if(len==0)return;
        double step=dt*(o.keySprint.isDown()?30:10)/Math.sqrt(len);
        cameraPos=cameraPos.add((-ahead*Math.sin(yaw)-right*Math.cos(yaw))*step,
            up*step,(ahead*Math.cos(yaw)-right*Math.sin(yaw))*step);
    }

    public void updateLook(double deltaX, double deltaY, float sensitivity) {
        if (!enabled) return;
        cameraYaw   += (float)(deltaX * sensitivity * 0.15);
        cameraPitch += (float)(deltaY * sensitivity * 0.15);
        cameraPitch = Math.max(-90f, Math.min(90f, cameraPitch));
    }
}
