package com.blossom.client.mixin;

import com.blossom.client.BlossomClient;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.render.GameRenderer;
import net.minecraft.client.render.RenderTickCounter;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * GameRendererMixin —
 *   1. Updates FreeCamera camera movement each frame
 *   2. Overrides gamma for Fullbright
 *
 * 1.21.4 API: render(RenderTickCounter, boolean)
 * The renderWorld injection is no longer needed — all logic is in render().
 *
 * require = 0 on all injections so a signature mismatch skips rather than crashes.
 */
@Mixin(GameRenderer.class)
public abstract class GameRendererMixin {

    /**
     * Main render hook — fires every frame.
     * Handles both FreeCamera movement and Fullbright gamma override.
     *
     * Signature for Minecraft 1.21.4 (Yarn): render(RenderTickCounter, boolean)
     */
    @Inject(method = "render", at = @At("HEAD"), require = 0)
    private void onRender(RenderTickCounter renderTickCounter, boolean tick, CallbackInfo ci) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client == null) return;

        // FreeCamera: advance camera position from WASD input each frame
        if (BlossomClient.freeCamera != null && BlossomClient.freeCamera.isEnabled()) {
            BlossomClient.freeCamera.updateMovement(client);
        }

        // Fullbright: force gamma option to max each frame while enabled
        if (BlossomClient.fullbright != null && BlossomClient.fullbright.isEnabled()) {
            try {
                client.options.getGamma().setValue(
                    com.blossom.client.modules.Fullbright.FULLBRIGHT_GAMMA);
            } catch (Exception ignored) {}
        }
    }
}
