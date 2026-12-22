package com.blossom.client.mixin;

import com.blossom.client.modules.CombatReadings;
import net.minecraft.client.Minecraft;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.InteractionResult;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(BlockItem.class)
abstract class PlacementMixin {
    @Inject(method="place", at=@At("RETURN"), require=0)
    private void perchPlaced(BlockPlaceContext context, CallbackInfoReturnable<InteractionResult> result) {
        Minecraft client = Minecraft.getInstance();
        if (client != null && client.isSameThread() && client.player != null && context.getPlayer()==client.player
                && result.getReturnValue().consumesAction()) CombatReadings.placed();
    }
}
