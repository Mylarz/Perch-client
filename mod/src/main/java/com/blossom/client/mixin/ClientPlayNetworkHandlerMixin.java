package com.blossom.client.mixin;

import com.blossom.client.BlossomClient;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.network.protocol.game.ClientboundSetTimePacket;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(ClientPacketListener.class)
public class ClientPlayNetworkHandlerMixin {

    @Inject(method = "handleSetTime", at = @At("HEAD"), require = 0)
    private void onWorldTimeUpdate(ClientboundSetTimePacket packet, CallbackInfo ci) {
        if (BlossomClient.fpsTpsDisplay != null) BlossomClient.fpsTpsDisplay.recordTimeUpdate();
    }
}
