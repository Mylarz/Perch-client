package com.blossom.client.mixin;

import com.blossom.client.BlossomClient;
import net.minecraft.client.network.ClientPlayerInteractionManager;
import net.minecraft.entity.Entity;
import net.minecraft.entity.player.PlayerEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Intercepts the client-side attack call to advance the combo counter.
 * Named for the player entity context it tracks, but targets the interaction
 * manager which is the authoritative source of client attack events.
 */
@Mixin(ClientPlayerInteractionManager.class)
public class AbstractClientPlayerEntityMixin {

    @Inject(method = "attackEntity", at = @At("HEAD"), require = 0)
    private void onAttackEntity(PlayerEntity player, Entity target, CallbackInfo ci) {
        if (BlossomClient.comboCounter != null) {
            BlossomClient.comboCounter.recordHit();
        }
    }
}
