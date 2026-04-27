package com.blossom.client;

import com.blossom.client.config.BlossomConfig;
import com.blossom.client.cosmetics.CapeManager;
import com.blossom.client.modules.*;
import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElement;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;
import org.lwjgl.glfw.GLFW;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class BlossomClient implements ClientModInitializer {

    public static final String MOD_ID = "blossom-client";
    public static final Logger LOGGER = LoggerFactory.getLogger(MOD_ID);

    public static BlossomConfig config;

    public static FreeCamera     freeCamera;
    public static CpsCounter     cpsCounter;
    public static ComboCounter   comboCounter;
    public static ReachDisplay   reachDisplay;
    public static Fullbright     fullbright;
    public static KeystrokesHud  keystrokesHud;
    public static FpsTpsDisplay  fpsTpsDisplay;
    public static CapeManager    capeManager;

    public static KeyMapping kbFreeCamera;
    public static KeyMapping kbFullbright;
    public static KeyMapping kbComboReset;

    @Override
    public void onInitializeClient() {
        LOGGER.info("[Blossom] Initializing...");

        config = BlossomConfig.load();

        kbFreeCamera = KeyMappingHelper.registerKeyMapping(new KeyMapping(
            "key.blossom.freecamera", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_F5, KeyMapping.Category.MISC));
        kbFullbright = KeyMappingHelper.registerKeyMapping(new KeyMapping(
            "key.blossom.fullbright", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_F6, KeyMapping.Category.MISC));
        kbComboReset = KeyMappingHelper.registerKeyMapping(new KeyMapping(
            "key.blossom.comboreset", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_R,  KeyMapping.Category.MISC));

        freeCamera    = new FreeCamera(config.freeCamera);
        cpsCounter    = new CpsCounter(config.cpsCounter);
        comboCounter  = new ComboCounter(config.comboCounter);
        reachDisplay  = new ReachDisplay(config.reachDisplay);
        fullbright    = new Fullbright(config.fullbright);
        keystrokesHud = new KeystrokesHud(config.keystrokesHud);
        fpsTpsDisplay = new FpsTpsDisplay(config.fpsTpsDisplay);
        capeManager   = new CapeManager();

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            if (kbFreeCamera.consumeClick()) freeCamera.toggle();
            if (kbFullbright.consumeClick()) fullbright.toggle();
            if (kbComboReset.consumeClick()) comboCounter.reset();
            cpsCounter.tick();
            comboCounter.tick(client);
            reachDisplay.tick(client);
            fpsTpsDisplay.tick(client);
        });

        // Register HUD overlay using the 26.1.2 HudElement API
        HudElementRegistry.addLast(
            Identifier.fromNamespaceAndPath("blossom", "main"),
            (ctx, delta) -> {
                Minecraft client = Minecraft.getInstance();
                if (client.options.hideGui) return;
                int y = 2;
                if (config.fpsTpsDisplay) y = fpsTpsDisplay.render(ctx, 2, y);
                if (config.cpsCounter)    y = cpsCounter.render(ctx, 2, y);
                if (config.comboCounter && comboCounter.getCombo() > 1)
                                          y = comboCounter.render(ctx, 2, y);
                if (config.reachDisplay)  y = reachDisplay.render(ctx, 2, y);
                if (config.keystrokesHud) keystrokesHud.render(ctx, client);
            }
        );

        LOGGER.info("[Blossom] Initialized.");
    }
}
