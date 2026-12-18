package com.blossom.client.mixin;

import com.blossom.client.BlossomClient;
import com.blossom.client.cosmetics.CapeManager;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.core.ClientAsset;
import net.minecraft.world.entity.player.PlayerSkin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(AbstractClientPlayer.class)
public abstract class PlayerEntityRendererMixin {

    @Unique private PlayerSkin perch$previous;
    @Unique private PlayerSkin perch$withCape;

    @Inject(method = "getSkin", at = @At("RETURN"), cancellable = true, require = 1)
    private void perch$applyCape(CallbackInfoReturnable<PlayerSkin> cir) {
        Minecraft client = Minecraft.getInstance();
        if (client == null || (Object)this != client.player) return;
        CapeManager manager = BlossomClient.capeManager;
        if (manager == null || !manager.isCapeLoaded()) return;
        PlayerSkin skin = cir.getReturnValue();
        if (skin == null) return;
        if (skin != perch$previous) {
            perch$previous = skin;
            ClientAsset.Texture cape = new ClientAsset.ResourceTexture(CapeManager.CAPE_ID, CapeManager.CAPE_ID);
            perch$withCape = new PlayerSkin(skin.body(), cape, skin.elytra(), skin.model(), skin.secure());
        }
        cir.setReturnValue(perch$withCape);
    }
}
