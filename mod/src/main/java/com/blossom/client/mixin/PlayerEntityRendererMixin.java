package com.blossom.client.mixin;

import com.blossom.client.BlossomClient;
import com.blossom.client.cosmetics.CapeManager;
import net.minecraft.client.network.AbstractClientPlayerEntity;
import net.minecraft.client.render.entity.PlayerEntityRenderer;
import net.minecraft.client.render.entity.feature.CapeFeatureRenderer;
import net.minecraft.client.render.entity.model.PlayerEntityModel;
import net.minecraft.client.render.entity.state.PlayerEntityRenderState;
import net.minecraft.client.MinecraftClient;
import net.minecraft.util.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * PlayerEntityRendererMixin —
 *   Injects into the cape texture lookup so that the local player's
 *   cape is replaced with the custom Blossom cape when one is loaded.
 *
 *   In 1.20.4, CapeFeatureRenderer calls player.getCapeTexture() to get
 *   the Identifier for the cape. We hook AbstractClientPlayerEntity.getCapeTexture()
 *   and return our custom texture ID when appropriate.
 */
@Mixin(AbstractClientPlayerEntity.class)
public abstract class PlayerEntityRendererMixin {

    /**
     * Intercept getCapeTexture() for the local player only.
     * Returns Blossom's registered cape texture if it's loaded.
     */
    @Inject(method = "getCapeTexture", at = @At("RETURN"), cancellable = true, require = 0)
    private void onGetCapeTexture(CallbackInfoReturnable<Identifier> cir) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client == null || client.player == null) return;

        // Only override for the local player
        AbstractClientPlayerEntity self = (AbstractClientPlayerEntity)(Object)this;
        if (!self.getUuid().equals(client.player.getUuid())) return;

        CapeManager capeManager = BlossomClient.capeManager;
        if (capeManager != null && capeManager.isCapeLoaded()) {
            cir.setReturnValue(CapeManager.CAPE_ID);
        }
    }
}
