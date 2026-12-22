package com.blossom.client.mixin;

import com.blossom.client.modules.CombatReadings;
import net.minecraft.client.multiplayer.MultiPlayerGameMode;
import net.minecraft.core.BlockPos;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(MultiPlayerGameMode.class)
abstract class MiningMixin {
    @Inject(method="destroyBlock", at=@At("RETURN"), require=0)
    private void perchMined(BlockPos pos, CallbackInfoReturnable<Boolean> result) {
        if (result.getReturnValueZ()) CombatReadings.mined();
    }
}
