package com.blossom.client.mixin;

import com.blossom.client.BlossomClient;
import net.minecraft.client.MinecraftClient;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(MinecraftClient.class)
public class MinecraftClientMixin {

    /**
     * Piggybacks on the client tick to update combo-counter health tracking.
     * Fullbright and free-camera ticks are handled via ClientTickEvents in
     * {@link BlossomClient}, so nothing extra is needed here beyond the
     * combo health check that needs access to the live client reference.
     */
    @Inject(method = "tick", at = @At("TAIL"))
    private void blossom_onTick(CallbackInfo ci) {
        BlossomClient mod = BlossomClient.getInstance();
        if (mod != null) {
            mod.getHudManager().tick((MinecraftClient) (Object) this);
        }
    }
}
