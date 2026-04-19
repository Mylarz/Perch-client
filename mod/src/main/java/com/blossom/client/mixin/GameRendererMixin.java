package com.blossom.client.mixin;

import com.blossom.client.BlossomClient;
import net.minecraft.client.render.GameRenderer;
import net.minecraft.client.MinecraftClient;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyArg;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * GameRendererMixin —
 *   1. Overrides gamma for Fullbright
 *   2. Handles FreeCamera camera entity substitution each frame
 */
@Mixin(GameRenderer.class)
public abstract class GameRendererMixin {

    /**
     * Fullbright: inject into the gamma/brightness calculation.
     * We modify the "gamma" option value returned before it's used
     * for lighting calculations.
     *
     * Target: GameRenderer.renderWorld() → reads client.options.gamma
     * Strategy: @ModifyArg at the getLightmapColor call site isn't
     * cleanly exposed, so we @Inject at head of renderWorld and force
     * the gamma option each frame if fullbright is on.
     */
    @Inject(method = "render", at = @At("HEAD"))
    private void onRenderHead(float tickDelta, long startTime, boolean tick, CallbackInfo ci) {
        // Nothing needed here; the actual gamma override is done via
        // the accessor approach below.
        var client = MinecraftClient.getInstance();
        if (client == null) return;

        // FreeCamera: update camera movement
        if (BlossomClient.freeCamera != null && BlossomClient.freeCamera.isEnabled()) {
            BlossomClient.freeCamera.updateMovement(client);
        }
    }

    /**
     * Fullbright: intercept getBrightness/getGamma calls in the
     * LightmapTextureManager. We target getGamma on the GameOptions object
     * and return 16.0 when fullbright is enabled.
     *
     * In 1.20.4, LightmapTextureManager.update reads:
     *   double f = (double)this.client.options.getGamma().getValue()
     * We can't easily @ModifyArg there without an accessor, so we use
     * an @Inject on LightmapTextureManager (see note — kept simple here
     * by hooking the option object itself via an interface trick in 1.20.x).
     *
     * Simpler approach used: override the option value via the mixin below.
     */
    @Inject(method = "renderWorld", at = @At("HEAD"))
    private void onRenderWorld(float tickDelta, long limitTime, org.joml.Matrix4f matrix, CallbackInfo ci) {
        MinecraftClient client = MinecraftClient.getInstance();
        if (client == null) return;

        if (BlossomClient.fullbright != null && BlossomClient.fullbright.isEnabled()) {
            // Force gamma option to fullbright value
            // This needs the accessor – see below note.
            // In practice, use SimpleOption.setValue(16.0) via reflection or an accessor mixin.
            try {
                var gammaOpt = client.options.getGamma();
                // SimpleOption.setValue is the correct method in 1.20.4
                gammaOpt.setValue(com.blossom.client.modules.Fullbright.FULLBRIGHT_GAMMA);
            } catch (Exception ignored) {}
        }
    }
}
