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
        com.blossom.client.modules.Performance.frame(client);

        if (BlossomClient.freeCamera != null && BlossomClient.freeCamera.isEnabled())
            BlossomClient.freeCamera.updateMovement(client);

        if (BlossomClient.fullbright != null && BlossomClient.fullbright.isEnabled()) {
            try {
                client.options.gamma().set(com.blossom.client.modules.Fullbright.FULLBRIGHT_GAMMA);
            } catch (Exception ignored) {}
        }
    }
}
