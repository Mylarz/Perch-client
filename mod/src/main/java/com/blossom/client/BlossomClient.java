package com.blossom.client;

import com.blossom.client.config.BlossomConfig;
import com.blossom.client.cosmetics.CapeManager;
import com.blossom.client.modules.*;
import com.blossom.client.gui.BlossomMenuScreen;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents;
import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.hud.VanillaHudElements;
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

    public static KeyMapping kbMenu;
    private static KeyMapping benchmark;
    public static KeyMapping kbFreeCamera;
    public static KeyMapping kbFullbright;
    public static KeyMapping kbComboReset;

    @Override
    public void onInitializeClient() {
        LOGGER.info("[Perch] Initializing...");

        config = BlossomConfig.load();
        HudLayout.load(config);
        Telemetry telemetry = new Telemetry();
        net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientChunkEvents.CHUNK_LOAD.register((level,chunk) -> {
            Performance.chunkLoaded();
            telemetry.chunk(chunk.getPos().getMinBlockX() >> 4,chunk.getPos().getMinBlockZ() >> 4);
        });
        ClientLifecycleEvents.CLIENT_STOPPING.register(client -> {
            if (fullbright!=null) fullbright.apply(client,false);
            telemetry.shutdown();
        });

        kbMenu = KeyMappingHelper.registerKeyMapping(new KeyMapping(
            "key.blossom.menu", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_RIGHT_SHIFT, KeyMapping.Category.MISC));
        kbFreeCamera = KeyMappingHelper.registerKeyMapping(new KeyMapping(
            "key.blossom.freecamera", InputConstants.Type.KEYSYM, -1, KeyMapping.Category.MISC));
        kbFullbright = KeyMappingHelper.registerKeyMapping(new KeyMapping(
            "key.blossom.fullbright", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_F6, KeyMapping.Category.MISC));
        kbComboReset = KeyMappingHelper.registerKeyMapping(new KeyMapping(
            "key.blossom.comboreset", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_R,  KeyMapping.Category.MISC));

        benchmark = KeyMappingHelper.registerKeyMapping(new KeyMapping(
            "Perch benchmark", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_F8, KeyMapping.Category.MISC));
        // Apply instance bindings after Minecraft has restored options.txt.
        ClientLifecycleEvents.CLIENT_STARTED.register(client -> {
            Performance.configure(client);
            BlossomConfig.Keybinds keys = config.keybinds;
            if (keys == null) return;
            bind(kbMenu, keys.menu);
            // Older profiles inherited F5, the vanilla perspective key.
            if ("key.keyboard.f5".equals(keys.free_camera) || "key.keyboard.unknown".equals(keys.free_camera))
                kbFreeCamera.setKey(InputConstants.UNKNOWN);
            else bind(kbFreeCamera, keys.free_camera);
            bind(kbFullbright, keys.fullbright);
            bind(kbComboReset, keys.combo_counter_reset);
            KeyMapping.resetMapping();
        });

        freeCamera    = new FreeCamera(config.freeCamera);
        cpsCounter    = new CpsCounter(config.cpsCounter);
        comboCounter  = new ComboCounter(config.comboCounter);
        reachDisplay  = new ReachDisplay(config.reachDisplay);
        fullbright    = new Fullbright(config.fullbright);
        keystrokesHud = new KeystrokesHud(config.keystrokesHud);
        fpsTpsDisplay = new FpsTpsDisplay(config.fpsTpsDisplay);
        capeManager   = new CapeManager();

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            HudLayout.connection(client);
            if (client.player == null || !HudLayout.multiplayer()) warnedConnection=null;
            else if (client.getConnection()!=warnedConnection) {
                warnedConnection=client.getConnection();
                GameGui.notice(client, net.minecraft.network.chat.Component.literal(
                    "Perch multiplayer limits: camera, brightness override, maps, reach and advanced combat aids off. Check server rules."));
            }
            freeCamera.checkWorld(client);
            Performance.tick(client, benchmark.consumeClick());
            if (kbMenu.consumeClick() && client.player != null && GameGui.screen(client) == null) {
                GameGui.open(client, new BlossomMenuScreen());
            }
            if (kbFreeCamera.consumeClick()) freeCamera.toggle();
            if (kbFullbright.consumeClick() && !HudLayout.multiplayer()) fullbright.toggle();
            fullbright.apply(client,client.player!=null && GameGui.screen(client)==null);
            if (kbComboReset.consumeClick()) comboCounter.reset();
            telemetry.tick(client);
            cpsCounter.tick();
            comboCounter.tick(client);
            reachDisplay.tick(client);
            fpsTpsDisplay.tick(client);
        });

        compact(VanillaHudElements.OVERLAY_MESSAGE, 224, .5f, 1);
        compact(VanillaHudElements.HOTBAR, 225, .5f, 1);
        compact(VanillaHudElements.SUBTITLES, 231, 1, 1);
        compact(VanillaHudElements.CHAT, 232, 0, 1);
        compact(VanillaHudElements.PLAYER_LIST, 233, .5f, 0);
        HudElementRegistry.replaceElement(VanillaHudElements.SCOREBOARD, vanilla -> (g, delta) -> {
            int mode = HudLayout.scoreboard();
            if (mode == 2) return;
            if (HudSignals.on(222)) {
                compactPose(g,222,1,.5f);
                try { vanilla.extractRenderState(g,delta); } finally { g.pose().popMatrix(); }
                return;
            }
            if (mode == 0) {
                vanilla.extractRenderState(g, delta);
                return;
            }
            g.pose().pushMatrix().translate(g.guiWidth() * .25f, g.guiHeight() * .125f).scale(.75f, .75f);
            try {
                vanilla.extractRenderState(g, delta);
            } finally {
                g.pose().popMatrix();
            }
        });
        HudElementRegistry.replaceElement(VanillaHudElements.BOSS_BAR, vanilla -> (g, delta) -> {
            if (!HudLayout.bossBar()) return;
            if (!HudSignals.on(223)) { vanilla.extractRenderState(g,delta); return; }
            compactPose(g,223,.5f,0);
            try { vanilla.extractRenderState(g,delta); } finally { g.pose().popMatrix(); }
        });
        HudElementRegistry.replaceElement(VanillaHudElements.MOB_EFFECTS, vanilla -> (g, delta) -> {
            if (HudLayout.vanillaEffects()) vanilla.extractRenderState(g, delta);
        });
        HudElementRegistry.replaceElement(VanillaHudElements.TITLE_AND_SUBTITLE, vanilla -> (g, delta) -> {
            if (!HudLayout.titles()) return;
            if (!HudSignals.on(230)) { vanilla.extractRenderState(g,delta); return; }
            compactPose(g,230,.5f,.5f);
            try { vanilla.extractRenderState(g,delta); } finally { g.pose().popMatrix(); }
        });
        HudElementRegistry.replaceElement(VanillaHudElements.HELD_ITEM_TOOLTIP, vanilla -> (g, delta) -> {
            if (HudLayout.heldTip()) vanilla.extractRenderState(g, delta);
        });
        HudElementRegistry.replaceElement(VanillaHudElements.CROSSHAIR, vanilla -> (g, delta) -> {
            Minecraft mc = Minecraft.getInstance();
            int style = HudLayout.crosshair();
            if (mc.player != null && HudSignals.on(244)) {
                var item = mc.player.getMainHandItem().getItem();
                style = item == net.minecraft.world.item.Items.BOW || item == net.minecraft.world.item.Items.CROSSBOW ?
                    1 : mc.player.getMainHandItem().isEmpty() ? 3 : 2;
            }
            boolean dynamic = HudSignals.on(245);
            if ((!dynamic && style == 0) || mc.player == null || mc.player.isSpectator() || !mc.options.getCameraType().isFirstPerson()) {
                vanilla.extractRenderState(g, delta);
                return;
            }
            int x = g.guiWidth() / 2, y = g.guiHeight() / 2, ink = HudLayout.ink();
            if (dynamic) {
                int gap = 2 + Math.round(5 * (1-mc.player.getAttackStrengthScale(0))) + (mc.player.isSprinting()?2:0);
                g.fill(x-gap-4,y,x-gap,y+1,ink);
                g.fill(x+gap+1,y,x+gap+5,y+1,ink);
                g.fill(x,y-gap-4,x+1,y-gap,ink);
                g.fill(x,y+gap+1,x+1,y+gap+5,ink);
            } else if (style == 1) {
                g.fill(x - 1, y - 1, x + 2, y + 2, ink);
            } else if (style == 2) {
                g.fill(x - 6, y, x - 1, y + 1, ink);
                g.fill(x + 2, y, x + 7, y + 1, ink);
                g.fill(x, y - 6, x + 1, y - 1, ink);
                g.fill(x, y + 2, x + 1, y + 7, ink);
            } else {
                g.fill(x - 2, y - 3, x + 3, y - 2, ink);
                g.fill(x - 2, y + 3, x + 3, y + 4, ink);
                g.fill(x - 3, y - 2, x - 2, y + 3, ink);
                g.fill(x + 3, y - 2, x + 4, y + 3, ink);
            }
        });

        HudWidget[] widgets = {fpsTpsDisplay, cpsCounter, comboCounter, reachDisplay};
        HudWidget[] visible = new HudWidget[widgets.length];
        HudElementRegistry.addLast(
            Identifier.fromNamespaceAndPath("blossom", "main"),
            (ctx, delta) -> {
                Minecraft client = Minecraft.getInstance();
                if (Telemetry.hidden(client)) {
                    telemetry.pause();
                    return;
                }
                int count = 0;
                for (HudWidget widget : widgets) {
                    if (HudLayout.opacity(widget.slot())>0 && widget.visible(config)) visible[count++] = widget;
                }
                boolean showKeys = config.keystrokesHud && HudLayout.opacity(4)>0 && GameGui.screen(client) == null;
                if (!telemetry.active() && count == 0 && !showKeys) return;
                float scale = HudLayout.scale();
                int w = HudLayout.view(ctx.guiWidth()), h = HudLayout.view(ctx.guiHeight());
                long now = System.nanoTime();
                HudLayout.prepare(w, h);
                HudLayout.startFrame(now);
                Telemetry.beginFrame(client, now, w);
                if (scale != 1) ctx.pose().pushMatrix().scale(scale, scale);
                try {
                    for (int i = 0; i < count; i++) {
                        HudWidget widget = visible[i];
                        int slot = widget.slot();
                        int x = HudLayout.left(slot, w), y = HudLayout.top(slot, h);
                        long timer = Performance.startWidget();
                        HudLayout.begin(ctx, slot, x, y);
                        try { widget.render(ctx, x, y); }
                        finally { HudLayout.end(ctx); Performance.endWidget(slot, timer); }
                    }
                    telemetry.render(ctx, client, w, h, now);
                    if (showKeys) {
                        long keysTimer = Performance.startWidget();
                        HudLayout.begin(ctx, 4, HudLayout.left(4, w), HudLayout.top(4, h));
                        try { keystrokesHud.render(ctx, client, w, h, now); }
                        finally { HudLayout.end(ctx); Performance.endWidget(4, keysTimer); }
                    }
                } finally {
                    if (scale != 1) ctx.pose().popMatrix();
                }
            }
        );

        LOGGER.info("[Perch] Initialized.");
    }

    private static Object warnedConnection;

    private static void bind(KeyMapping mapping, String id) {
        if (id == null || id.isBlank()) return;
        if ("key.keyboard.unknown".equals(id)) { mapping.setKey(InputConstants.UNKNOWN); return; }
        try {
            InputConstants.Key key = InputConstants.getKey(id);
            if (key != null && !key.equals(InputConstants.UNKNOWN)) mapping.setKey(key);
        } catch (IllegalArgumentException ex) {
            LOGGER.warn("Ignoring unsupported binding: {}", id);
        }
    }

    private static void compact(Identifier element,int id,float x,float y) {
        HudElementRegistry.replaceElement(element, vanilla -> (g,delta) -> {
            // Interactive chat keeps the game's untransformed mouse coordinates.
            if (!HudSignals.on(id) || id==232 && GameGui.screen(Minecraft.getInstance())!=null) {
                vanilla.extractRenderState(g,delta);
                return;
            }
            compactPose(g,id,x,y);
            try { vanilla.extractRenderState(g,delta); } finally { g.pose().popMatrix(); }
        });
    }

    private static void compactPose(net.minecraft.client.gui.GuiGraphicsExtractor g,int id,float x,float y) {
        float size=.85f*HudLayout.percent(HudCatalog.slot(id))/100f;
        g.pose().pushMatrix().translate(g.guiWidth()*x*(1-size),g.guiHeight()*y*(1-size)).scale(size,size);
    }
}
