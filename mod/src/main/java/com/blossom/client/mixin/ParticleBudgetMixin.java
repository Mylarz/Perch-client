package com.blossom.client.mixin;

import com.blossom.client.modules.Performance;
import net.minecraft.client.Minecraft;
import net.minecraft.client.particle.Particle;
import net.minecraft.client.particle.ParticleEngine;
import net.minecraft.core.particles.ParticleOptions;
import net.minecraft.core.particles.ParticleTypes;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(ParticleEngine.class)
public abstract class ParticleBudgetMixin {
    @Inject(method="createParticle", at=@At("HEAD"), cancellable=true, require=0)
    private void perch$ambient(ParticleOptions options, double x, double y, double z, double vx, double vy,
                               double vz, CallbackInfoReturnable<Particle> callback) {
        if (Performance.pressure() == 0) return;
        var type = options.getType();
        if (type != ParticleTypes.ASH && type != ParticleTypes.WHITE_ASH && type != ParticleTypes.MYCELIUM
            && type != ParticleTypes.CRIMSON_SPORE && type != ParticleTypes.WARPED_SPORE
            && type != ParticleTypes.CHERRY_LEAVES && type != ParticleTypes.FALLING_SPORE_BLOSSOM) return;
        var camera = Minecraft.getInstance().getCameraEntity();
        if (camera != null && Performance.skipDecoration(camera.distanceToSqr(x,y,z))) callback.setReturnValue(null);
    }
}
