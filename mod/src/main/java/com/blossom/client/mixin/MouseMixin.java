package com.blossom.client.mixin;

import com.blossom.client.GameGui;
import com.blossom.client.BlossomClient;
import net.minecraft.client.Minecraft;
import net.minecraft.client.MouseHandler;
import org.lwjgl.glfw.GLFW;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(MouseHandler.class)
public class MouseMixin {

    @Shadow private double xrel;
    @Shadow private double yrel;

    @Inject(method = "onPress", at = @At("HEAD"), require = 0)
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

    @Inject(method = "turnWithMouse", at = @At("HEAD"), cancellable = true, require = 0)
    private void onUpdateMouse(CallbackInfo ci) {
        if (BlossomClient.freeCamera == null || !BlossomClient.freeCamera.isEnabled()) return;

        Minecraft client = Minecraft.getInstance();
        if (client == null || client.player == null || GameGui.screen(client) != null) return;

        double rawSens = client.options.sensitivity().get();
        float sens = (float)(rawSens * 0.6 + 0.2);
        sens = sens * sens * sens * 8.0f;

        BlossomClient.freeCamera.updateLook(xrel, yrel, sens);
        xrel = 0;
        yrel = 0;
        ci.cancel();
    }
}
