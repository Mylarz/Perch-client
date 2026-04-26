package com.blossom.client;

import com.blossom.client.config.BlossomConfig;
import com.blossom.client.gui.BlossomMenuScreen;
import com.blossom.client.modules.*;
import com.blossom.client.cosmetics.CapeManager;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.rendering.v1.HudRenderCallback;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.InputUtil;
import org.lwjgl.glfw.GLFW;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Blossom Client — Fabric mod entrypoint.
 * Initialises all modules from the launcher-written config file.
 */
public class BlossomClient implements ClientModInitializer {

    public static final String MOD_ID = "blossom-client";
    public static final Logger LOGGER = LoggerFactory.getLogger(MOD_ID);

    // Live config — kept in sync by BlossomMenuScreen when the user toggles mods
    public static BlossomConfig config;

    // Singleton module instances (accessed by mixins)
    public static FreeCamera     freeCamera;
    public static CpsCounter     cpsCounter;
    public static ComboCounter   comboCounter;
    public static ReachDisplay   reachDisplay;
    public static Fullbright     fullbright;
    public static KeystrokesHud  keystrokesHud;
    public static FpsTpsDisplay  fpsTpsDisplay;
    public static CapeManager    capeManager;

    // Keybinds
    public static KeyBinding kbFreeCamera;
    public static KeyBinding kbFullbright;
    public static KeyBinding kbComboReset;
    public static KeyBinding kbMenu;       // Right Shift → opens BlossomMenuScreen

    @Override
    public void onInitializeClient() {
        LOGGER.info("[Blossom] Initializing client modules...");

        // Load launcher config (written by Rust launcher)
        config = BlossomConfig.load();

        // ── Register keybindings ──────────────────────────────────────────────
        kbFreeCamera = KeyBindingHelper.registerKeyBinding(new KeyBinding(
            "key.blossom.freecamera",
            InputUtil.Type.KEYSYM,
            GLFW.GLFW_KEY_F5,
            "category.blossom"
        ));
        kbFullbright = KeyBindingHelper.registerKeyBinding(new KeyBinding(
            "key.blossom.fullbright",
            InputUtil.Type.KEYSYM,
            GLFW.GLFW_KEY_F6,
            "category.blossom"
        ));
        kbComboReset = KeyBindingHelper.registerKeyBinding(new KeyBinding(
            "key.blossom.comboreset",
            InputUtil.Type.KEYSYM,
            GLFW.GLFW_KEY_R,
            "category.blossom"
        ));
        kbMenu = KeyBindingHelper.registerKeyBinding(new KeyBinding(
            "key.blossom.menu",
            InputUtil.Type.KEYSYM,
            GLFW.GLFW_KEY_RIGHT_SHIFT,
            "category.blossom"
        ));

        // ── Init modules ──────────────────────────────────────────────────────
        freeCamera    = new FreeCamera(config.freeCamera);
        cpsCounter    = new CpsCounter(config.cpsCounter);
        comboCounter  = new ComboCounter(config.comboCounter);
        reachDisplay  = new ReachDisplay(config.reachDisplay);
        fullbright    = new Fullbright(config.fullbright);
        keystrokesHud = new KeystrokesHud(config.keystrokesHud);
        fpsTpsDisplay = new FpsTpsDisplay(config.fpsTpsDisplay);
        capeManager   = new CapeManager();

        // ── Register tick handler (keybind polling) ───────────────────────────
        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            if (kbFreeCamera.wasPressed()) freeCamera.toggle();
            if (kbFullbright.wasPressed()) fullbright.toggle();
            if (kbComboReset.wasPressed()) comboCounter.reset();

            // Right Shift → open Blossom mod menu (only when no other screen is open)
            if (kbMenu.wasPressed() && client.currentScreen == null) {
                client.setScreen(new BlossomMenuScreen());
            }

            cpsCounter.tick();
            comboCounter.tick(client);
            reachDisplay.tick(client);
            fpsTpsDisplay.tick(client);
        });

        // ── Register HUD renderer ─────────────────────────────────────────────
        HudRenderCallback.EVENT.register((drawContext, tickDelta) -> {
            var client = net.minecraft.client.MinecraftClient.getInstance();
            if (client.options.hudHidden) return;

            int y = 2;
            if (config.fpsTpsDisplay) y = fpsTpsDisplay.render(drawContext, 2, y);
            if (config.cpsCounter)    y = cpsCounter.render(drawContext, 2, y);
            if (config.comboCounter && comboCounter.getCombo() > 1)
                                      y = comboCounter.render(drawContext, 2, y);
            if (config.reachDisplay)  y = reachDisplay.render(drawContext, 2, y);
            if (config.keystrokesHud) keystrokesHud.render(drawContext, client);
        });

        LOGGER.info("[Blossom] All modules initialized. Press Right Shift in-game to open mod menu.");
    }
}
