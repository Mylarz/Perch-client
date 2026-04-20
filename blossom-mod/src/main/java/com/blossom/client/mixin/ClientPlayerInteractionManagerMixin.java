package com.blossom.client.mixin;

import com.blossom.client.BlossomClient;
import com.blossom.client.hud.HudManager;
import net.minecraft.client.network.ClientPlayerInteractionManager;
import net.minecraft.entity.Entity;
import net.minecraft.entity.player.PlayerEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(ClientPlayerInteractionManager.class)
public class ClientPlayerInteractionManagerMixin {

    /**
     * Every time the player attacks an entity, register the hit in both the
     * CPS counter (attack-based CPS) and the combo counter.
     */
    @Inject(method = "attackEntity", at = @At("HEAD"))
    private void blossom_onAttack(PlayerEntity player, Entity target, CallbackInfo ci) {
        BlossomClient mod = BlossomClient.getInstance();
        if (mod == null) return;

        HudManager hud = mod.getHudManager();
        hud.getCpsCounter().registerClick();
        hud.getComboCounter().registerHit();
    }
}
