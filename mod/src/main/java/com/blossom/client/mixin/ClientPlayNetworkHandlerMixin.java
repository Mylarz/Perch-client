package com.blossom.client.mixin;

import com.blossom.client.BlossomClient;
import net.minecraft.client.network.ClientPlayNetworkHandler;
import net.minecraft.network.packet.s2c.play.WorldTimeUpdateS2CPacket;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Intercepts WorldTimeUpdate packets (sent by the server every second)
 * to let FpsTpsDisplay compute a real-world TPS measurement.
 */
@Mixin(ClientPlayNetworkHandler.class)
public class ClientPlayNetworkHandlerMixin {

    @Inject(method = "onWorldTimeUpdate", at = @At("HEAD"), require = 0)
    private void onWorldTimeUpdate(WorldTimeUpdateS2CPacket packet, CallbackInfo ci) {
        if (BlossomClient.fpsTpsDisplay != null) {
            BlossomClient.fpsTpsDisplay.recordTimeUpdate();
        }
    }
}
