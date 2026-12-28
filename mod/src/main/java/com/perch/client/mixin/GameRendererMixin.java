package com.perch.client.mixin;

import com.perch.client.PerchClient;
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
        com.perch.client.modules.Performance.frame(client);

        if (PerchClient.freeCamera != null && PerchClient.freeCamera.isEnabled())
            PerchClient.freeCamera.updateMovement(client);
    }
}
