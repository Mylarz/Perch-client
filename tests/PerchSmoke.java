package com.blossom.client;

import com.blossom.client.gui.BlossomMenuScreen;
import com.blossom.client.gui.HudEditorScreen;
import com.blossom.client.gui.WidgetScreen;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.network.chat.Component;
import com.blossom.client.modules.CpsCounter;
import com.blossom.client.modules.FpsTpsDisplay;
import com.blossom.client.modules.Telemetry;
import com.blossom.client.modules.HudWidget;
import com.blossom.client.modules.ComboCounter;
import com.blossom.client.modules.ReachDisplay;
import net.minecraft.client.gui.screens.Screen;

// Loaded only by the isolated Loom test client.
public final class PerchSmoke implements ClientModInitializer {
    private static final class HudProbe extends Screen {
        private final CpsCounter clicks = new CpsCounter(true);
        private final FpsTpsDisplay fps = new FpsTpsDisplay(true);
        private final HudWidget[] widgets = {fps, clicks, new ComboCounter(true), new ReachDisplay(true)};
        private int draws;

        HudProbe() { super(Component.literal("Perch HUD test")); }

        @Override public void extractRenderState(GuiGraphicsExtractor g, int mx, int my, float delta) {
            Telemetry.beginFrame(Minecraft.getInstance(), System.nanoTime(), width);
            if (draws == 0) {
                for (int i = 0; i < 80; i++) clicks.recordLeft();
                clicks.tick();
            }
            int y = 6;
            for (int i = 0; i < widgets.length; i++) {
                HudWidget widget = widgets[i];
                if (widget.slot() != i) throw new AssertionError("Wrong saved HUD slot");
                int next = widget.render(g, 6, y);
                if (i < 2 ? next <= y : next != y) throw new AssertionError("Unexpected HUD height");
                y = next;
            }
            draws++;
        }
    }

    private int ticks;
    private Screen expected;

    @Override public void onInitializeClient() {
        var loader = net.fabricmc.loader.api.FabricLoader.getInstance();
        if (!loader.isModLoaded("perch_sodium")) throw new AssertionError("Missing companion JAR");
        boolean expectedSodium = "true".equals(System.getenv("PERCH_TEST_SODIUM"));
        var bridge = new com.blossom.client.modules.SodiumBridge();
        if (loader.isModLoaded("sodium") != expectedSodium || bridge.active() != expectedSodium)
            throw new AssertionError("Companion did not follow Sodium");
        for (int n = 0; n < 12; n++) bridge.period(1 + n * 25_000_000L);
        if (bridge.period(300_000_001L) != (expectedSodium ? 100_000_000L : 50_000_000L))
            throw new AssertionError("Incorrect refresh budget");
        BlossomClient.LOGGER.info("PERCH_SODIUM_TEST_PASSED active={}", expectedSodium);
        if (!HudLayout.LABEL[HudLayout.MUSIC].equals("Music") || HudLayout.WIDTH.length != HudLayout.COUNT ||
            HudLayout.HEIGHT[HudLayout.MUSIC] < 28 || HudLayout.LABEL.length != HudLayout.COUNT ||
            !HudLayout.LABEL[HudLayout.DATE].equals("Local date")) throw new AssertionError("HUD layout");
        ClientLifecycleEvents.CLIENT_STARTED.register(client ->
            ClientTickEvents.END_CLIENT_TICK.register(this::tick));
    }

    private void tick(Minecraft client) {
        // Asset loading replaces the initial screen. Count only unobscured ticks.
        if (GameGui.hasOverlay(client) || (ticks == 0 && GameGui.screen(client) == null)) return;
        if (++ticks % 20 != 0) return;
        if (expected != null && GameGui.screen(client) != expected)
            throw new AssertionError("Lost " + expected.getClass().getName() + " to " + GameGui.screen(client));
        switch (ticks) {
            case 20 -> expected = new BlossomMenuScreen();
            case 40 -> expected = new WidgetScreen();
            case 60 -> expected = WidgetScreen.tools();
            case 80 -> expected = WidgetScreen.plus();
            case 100 -> expected = new HudEditorScreen();
            case 120 -> {
                expected.onClose();
                if (!(GameGui.screen(client) instanceof BlossomMenuScreen))
                    throw new AssertionError("Editor did not return to menu");
                expected = new HudProbe();
            }
            case 140 -> {
                if (((HudProbe) expected).draws < 2)
                    throw new AssertionError("Missing repeated HUD frames");
                BlossomClient.LOGGER.info("PERCH_SCREEN_TEST_PASSED");
                client.stop();
                return;
            }
            default -> { return; }
        }
        GameGui.open(client, expected);
    }
}
