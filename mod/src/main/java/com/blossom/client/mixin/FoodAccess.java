package com.blossom.client.mixin;

import net.minecraft.world.food.FoodData;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

@Mixin(FoodData.class)
public interface FoodAccess {
    @Accessor("exhaustionLevel") float perchExhaustion();
}
