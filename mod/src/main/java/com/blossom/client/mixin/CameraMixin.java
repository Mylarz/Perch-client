package com.blossom.client.mixin;

import com.blossom.client.BlossomClient;
import net.minecraft.client.Camera;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.level.BlockGetter;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(Camera.class)
public abstract class CameraMixin {

    @Inject(method = "setup", at = @At("TAIL"), require = 0)
    private void perch$applyFreeCamera(
        BlockGetter area,
        Entity focusedEntity,
        boolean thirdPerson,
        boolean inverseView,
        float partialTick,
        CallbackInfo ci
    ) {
        if (BlossomClient.freeCamera == null || !BlossomClient.freeCamera.isEnabled()) return;

        Camera camera = (Camera)(Object)this;
        camera.setPosition(BlossomClient.freeCamera.cameraPos);
        camera.setRotation(
            BlossomClient.freeCamera.cameraYaw,
            BlossomClient.freeCamera.cameraPitch
        );
    }
}
