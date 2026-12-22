package com.blossom.client.mixin;

import com.blossom.client.modules.CombatReadings;
import net.minecraft.client.player.LocalPlayer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(LocalPlayer.class)
abstract class LocalDropMixin {
    @Inject(method="drop(Z)Z", at=@At("RETURN"), require=0)
    private void perchDropped(boolean all, CallbackInfoReturnable<Boolean> result) {
        if (result.getReturnValueZ()) CombatReadings.dropped(all);
    }
}
