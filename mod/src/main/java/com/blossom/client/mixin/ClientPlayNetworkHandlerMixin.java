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
        if (net.minecraft.client.Minecraft.getInstance().isSameThread()) com.blossom.client.modules.HudSignals.time();
        if (BlossomClient.fpsTpsDisplay != null) BlossomClient.fpsTpsDisplay.recordTimeUpdate();
    }
    @Inject(method = "handleDamageEvent", at = @At("HEAD"), require = 0)
    private void perchDamage(net.minecraft.network.protocol.game.ClientboundDamageEventPacket packet, CallbackInfo ci) {
        com.blossom.client.modules.CombatReadings.damage(packet);
    }

    @Inject(method = "handleEntityEvent", at = @At("HEAD"), require = 0)
    private void perchEvent(net.minecraft.network.protocol.game.ClientboundEntityEventPacket packet, CallbackInfo ci) {
        com.blossom.client.modules.CombatReadings.event(packet);
    }

    @Inject(method = "handleTakeItemEntity", at = @At("HEAD"), require = 0)
    private void perchPickup(net.minecraft.network.protocol.game.ClientboundTakeItemEntityPacket packet, CallbackInfo ci) {
        com.blossom.client.modules.CombatReadings.pickup(packet);
    }

    @Inject(method = "handleSetEntityData", at = @At("TAIL"), require = 0)
    private void perchUpdate(net.minecraft.network.protocol.game.ClientboundSetEntityDataPacket packet, CallbackInfo ci) {
        com.blossom.client.modules.CombatReadings.updated(packet.id());
    }
}
