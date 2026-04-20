package com.blossom.client.mixin;

import com.blossom.client.BlossomClient;
import com.blossom.client.feature.FreeCameraFeature;
import net.minecraft.client.render.Camera;
import net.minecraft.entity.Entity;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.BlockView;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(Camera.class)
public abstract class CameraMixin {

    @Shadow private Vec3d pos;
    @Shadow private float pitch;
    @Shadow private float yaw;

    /**
     * After the camera has been positioned by the game, override its
     * pos/yaw/pitch with the free-camera values when the feature is active.
     */
    @Inject(
        method = "update(Lnet/minecraft/world/BlockView;Lnet/minecraft/entity/Entity;ZZF)V",
        at = @At("RETURN")
    )
    private void blossom_onCameraUpdate(BlockView area, Entity focusedEntity,
                                         boolean thirdPerson, boolean inverseView,
                                         float tickDelta, CallbackInfo ci) {
        BlossomClient mod = BlossomClient.getInstance();
        if (mod == null) return;

        FreeCameraFeature fc = mod.getFreeCameraFeature();
        if (!fc.isActive()) return;

        this.pos   = new Vec3d(fc.getPosX(), fc.getPosY(), fc.getPosZ());
        this.yaw   = fc.getYaw();
        this.pitch = fc.getPitch();
    }
}
