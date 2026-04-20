package com.blossom.client;

import com.blossom.client.config.BlossomConfig;
import com.blossom.client.feature.FreeCameraFeature;
import com.blossom.client.feature.FullbrightFeature;
import com.blossom.client.hud.HudManager;
import com.blossom.client.menu.BlossomMenuScreen;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.HudRenderCallback;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.option.KeyBinding;
import org.lwjgl.glfw.GLFW;

public class BlossomClient implements ClientModInitializer {

    public static final String MOD_ID = "blossom-client";
    private static BlossomClient instance;

    private static KeyBinding menuKey;
    private BlossomConfig config;
    private HudManager hudManager;
    private FreeCameraFeature freeCameraFeature;
    private FullbrightFeature fullbrightFeature;

    @Override
    public void onInitializeClient() {
        instance = this;

        config = BlossomConfig.load();
        hudManager = new HudManager();
        freeCameraFeature = new FreeCameraFeature();
        fullbrightFeature = new FullbrightFeature();

        menuKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
            "key.blossom.menu",
            GLFW.GLFW_KEY_RIGHT_SHIFT,
            "key.categories.blossom"
        ));

        HudRenderCallback.EVENT.register((drawContext, tickCounter) -> {
            MinecraftClient client = MinecraftClient.getInstance();
            if (client.player != null && client.world != null) {
                hudManager.render(drawContext, tickCounter);
            }
        });

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            while (menuKey.wasPressed()) {
                if (client.currentScreen == null) {
                    client.setScreen(new BlossomMenuScreen());
                }
            }
            fullbrightFeature.tick(client);
            freeCameraFeature.tick(client);
        });
    }

    public static BlossomClient getInstance() { return instance; }
    public BlossomConfig getConfig() { return config; }
    public HudManager getHudManager() { return hudManager; }
    public FreeCameraFeature getFreeCameraFeature() { return freeCameraFeature; }
    public FullbrightFeature getFullbrightFeature() { return fullbrightFeature; }
}
