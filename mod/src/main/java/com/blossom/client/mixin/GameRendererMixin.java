package com.blossom.client.mixin;

import com.blossom.client.BlossomClient;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.GameRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(GameRenderer.class)
public abstract class GameRendererMixin {

    @Inject(method = "render", at = @At("HEAD"), require = 0)
    private void onRender(CallbackInfo ci) {
        Minecraft client = Minecraft.getInstance();
        if (client == null) return;

        if (BlossomClient.fullbright != null) {
            BlossomClient.fullbright.apply(client);
        }
    }
}
