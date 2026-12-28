package com.blossom.client.mixin;

import com.blossom.client.modules.Performance;
import net.minecraft.client.Options;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(Options.class)
public abstract class DistanceMixin {
    @Inject(method="getEffectiveRenderDistance",at=@At("RETURN"),cancellable=true,require=0)
    private void perch$limit(CallbackInfoReturnable<Integer> result){
        int original=result.getReturnValueI();
        int cap=Performance.limitDistance(original);
        if(cap<original)result.setReturnValue(cap);
    }
}
