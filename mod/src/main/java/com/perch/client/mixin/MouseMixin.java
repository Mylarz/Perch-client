package com.perch.client.mixin;

import com.perch.client.GameGui;
import com.perch.client.PerchClient;
import net.minecraft.client.Minecraft;
import net.minecraft.client.MouseHandler;
import net.minecraft.client.input.MouseButtonInfo;
import org.lwjgl.glfw.GLFW;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(MouseHandler.class)
public class MouseMixin {

    @Shadow private double accumulatedDX;
    @Shadow private double accumulatedDY;

    @Inject(method = "onButton", at = @At("HEAD"), require = 1)
    private void onMouseButton(long window, MouseButtonInfo info, int action, CallbackInfo ci) {
        if (action != GLFW.GLFW_PRESS) return;
        if (info.button() == GLFW.GLFW_MOUSE_BUTTON_LEFT) {
            if (GameGui.screen(Minecraft.getInstance()) == null) com.perch.client.modules.HudSignals.left();
            if (PerchClient.cpsCounter != null)    PerchClient.cpsCounter.recordLeft();
            if (PerchClient.keystrokesHud != null) PerchClient.keystrokesHud.flashLmb();
        } else if (info.button() == GLFW.GLFW_MOUSE_BUTTON_RIGHT) {
            if (PerchClient.cpsCounter != null)    PerchClient.cpsCounter.recordRight();
            if (PerchClient.keystrokesHud != null) PerchClient.keystrokesHud.flashRmb();
        }
    }

    @Inject(method = "onScroll", at = @At("HEAD"), require = 0)
    private void perchScroll(long window, double x, double y, CallbackInfo ci) {
        if (GameGui.screen(Minecraft.getInstance()) == null) com.perch.client.modules.HudSignals.scroll(y);
    }

    @Inject(method = "turnPlayer", at = @At("HEAD"), cancellable = true, require = 1)
    private void onUpdateMouse(double elapsed, CallbackInfo ci) {
        com.perch.client.modules.HudSignals.move(accumulatedDX, accumulatedDY);
        if (PerchClient.freeCamera == null || !PerchClient.freeCamera.isEnabled()) return;

        Minecraft client = Minecraft.getInstance();
        if (client == null || client.player == null || GameGui.screen(client) != null) return;

        double rawSens = client.options.sensitivity().get();
        float sens = (float)(rawSens * 0.6 + 0.2);
        sens = sens * sens * sens * 8.0f;

        PerchClient.freeCamera.updateLook(accumulatedDX, accumulatedDY, sens);
        accumulatedDX=accumulatedDY=0;
        ci.cancel();
    }
}
