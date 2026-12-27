package com.blossom.client.mixin;

import com.blossom.client.modules.Performance;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.layers.CapeLayer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(CapeLayer.class)
public abstract class CapeBudgetMixin {
    @Inject(method="submit(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;ILnet/minecraft/client/renderer/entity/state/AvatarRenderState;FF)V", at=@At("HEAD"), cancellable=true, require=0)
    private void perch$cape(PoseStack pose, SubmitNodeCollector output, int light, AvatarRenderState state,
                            float yaw, float pitch, CallbackInfo callback) {
        int pressure = Performance.pressure();
        if (pressure == 0) return;
        int range = 64 >> (pressure - 1);
        if (state.distanceToCameraSq > range * range) callback.cancel();
    }
}
