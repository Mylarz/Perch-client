package com.blossom.client.mixin;

import com.blossom.client.BlossomClient;
import com.blossom.client.cosmetics.CapeManager;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(AbstractClientPlayer.class)
public abstract class PlayerEntityRendererMixin {

    @Inject(method = "getCloakTextureLocation", at = @At("RETURN"), cancellable = true, require = 0)
    private void onGetCapeTexture(CallbackInfoReturnable<Identifier> cir) {
        Minecraft client = Minecraft.getInstance();
        if (client == null || client.player == null) return;
        AbstractClientPlayer self = (AbstractClientPlayer)(Object)this;
        if (!self.getUUID().equals(client.player.getUUID())) return;
        CapeManager cm = BlossomClient.capeManager;
        if (cm != null && cm.isCapeLoaded()) cir.setReturnValue(CapeManager.CAPE_ID);
    }
}
