package com.blossom.client.mixin;

import com.blossom.client.BlossomClient;
import net.minecraft.client.Camera;
import net.minecraft.world.phys.Vec3;
import org.spongepowered.asm.mixin.*;
import org.spongepowered.asm.mixin.injection.*;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(Camera.class)
abstract class CameraPoseMixin {
    @Shadow protected abstract void setPosition(Vec3 position);
    @Shadow protected abstract void setRotation(float yaw, float pitch);
    @Shadow private boolean detached;

    @Inject(method="alignWithEntity", at=@At("TAIL"), require=1)
    private void perchPose(CallbackInfo ci) {
        var camera=BlossomClient.freeCamera;
        if(camera==null || !camera.isEnabled()) return;
        detached=true;
        setRotation(camera.cameraYaw,camera.cameraPitch);
        setPosition(camera.cameraPos);
    }
}
