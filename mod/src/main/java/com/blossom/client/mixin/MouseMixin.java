package com.blossom.client.mixin;

import com.blossom.client.BlossomClient;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.Mouse;
import org.lwjgl.glfw.GLFW;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(Mouse.class)
public class MouseMixin {

    @Shadow private double cursorDeltaX;
    @Shadow private double cursorDeltaY;

    /**
     * Fires on every mouse button event. Tracks LMB/RMB for CPS counter
     * and flashes the Keystrokes HUD keys.
     */
    @Inject(method = "onMouseButton", at = @At("HEAD"), require = 0)
    private void onMouseButton(long window, int button, int action, int mods, CallbackInfo ci) {
        if (action != GLFW.GLFW_PRESS) return;

        if (button == GLFW.GLFW_MOUSE_BUTTON_LEFT) {
            if (BlossomClient.cpsCounter != null)    BlossomClient.cpsCounter.recordLeft();
            if (BlossomClient.keystrokesHud != null) BlossomClient.keystrokesHud.flashLmb();
        } else if (button == GLFW.GLFW_MOUSE_BUTTON_RIGHT) {
            if (BlossomClient.cpsCounter != null)    BlossomClient.cpsCounter.recordRight();
            if (BlossomClient.keystrokesHud != null) BlossomClient.keystrokesHud.flashRmb();
        }
    }

    /**
     * When FreeCamera is active, redirect mouse delta to the free camera
     * instead of rotating the player. Cancels the normal look update.
     */
    @Inject(method = "updateMouse", at = @At("HEAD"), cancellable = true, require = 0)
    private void onUpdateMouse(CallbackInfo ci) {
        if (BlossomClient.freeCamera == null || !BlossomClient.freeCamera.isEnabled()) return;

        MinecraftClient client = MinecraftClient.getInstance();
        if (client == null || client.player == null || client.currentScreen != null) return;

        // Mirror Minecraft's own sensitivity curve
        double rawSens = client.options.getMouseSensitivity().getValue();
        float sens = (float)(rawSens * 0.6 + 0.2);
        sens = sens * sens * sens * 8.0f;

        BlossomClient.freeCamera.updateLook(cursorDeltaX, cursorDeltaY, sens);

        // Consume the deltas so the player doesn't also rotate
        cursorDeltaX = 0;
        cursorDeltaY = 0;
        ci.cancel();
    }
}
