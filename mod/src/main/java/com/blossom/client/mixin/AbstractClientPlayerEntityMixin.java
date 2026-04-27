package com.blossom.client.mixin;

import com.blossom.client.BlossomClient;
import net.minecraft.client.multiplayer.MultiPlayerGameMode;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(MultiPlayerGameMode.class)
public class AbstractClientPlayerEntityMixin {

    @Inject(method = "attack", at = @At("HEAD"), require = 0)
    private void onAttackEntity(Player player, Entity target, CallbackInfo ci) {
        if (BlossomClient.comboCounter != null) BlossomClient.comboCounter.recordHit();
    }
}
