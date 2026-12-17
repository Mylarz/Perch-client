package com.blossom.client.modules;

import com.blossom.client.HudLayout;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.world.entity.EquipmentSlot;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

// Sample player data on the client thread. Rendering only reads cached strings.
public final class Telemetry {
    private static final DateTimeFormatter CLOCK = DateTimeFormatter.ofPattern("HH:mm");
    private static final EquipmentSlot[] ARMOR = {
        EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET
    };
    private final String[] lines = new String[HudLayout.COUNT];
    private Object lastWorld;
    private long started;
    private int ticks;
    private double lastX, lastZ;

    public void tick(Minecraft client) {
        var p = client.player;
        if (p == null || client.level == null) {
            lastWorld = null;
            started = 0;
            return;
        }
        if (lastWorld != client.level) {
            lastWorld = client.level;
            if (started == 0) started = System.nanoTime();
            lastX = p.getX();
            lastZ = p.getZ();
            ticks = 0;
            java.util.Arrays.fill(lines, null);
        }
        if (ticks++ % 4 != 0) return;
        if (on(5)) lines[5] = "XYZ  " + p.getBlockX() + "  " + p.getBlockY() + "  " + p.getBlockZ();
        if (on(6)) lines[6] = "Facing  " + p.getDirection().getName();
        if (on(7)) {
            double distance = Math.hypot(p.getX() - lastX, p.getZ() - lastZ);
            lines[7] = "Speed  " + (Math.round(distance * 50) / 10.0) + " b/s";
        }
        lastX = p.getX();
        lastZ = p.getZ();
        if (on(8)) lines[8] = "Health  " + Math.ceil(p.getHealth() * 2) / 2 + " / " + Math.round(p.getMaxHealth());
        if (on(9)) lines[9] = "Food  " + p.getFoodData().getFoodLevel() + " / 20";
        if (on(10)) lines[10] = "Saturation  " + Math.round(p.getFoodData().getSaturationLevel() * 10) / 10.0;
        if (on(11)) {
            var held = p.getMainHandItem();
            lines[11] = held.isDamageableItem()
                ? "Tool  " + (held.getMaxDamage() - held.getDamageValue()) + " / " + held.getMaxDamage() : null;
        }
        if (on(12)) {
            StringBuilder armor = new StringBuilder("Armor");
            for (var slot : ARMOR) {
                var item = p.getItemBySlot(slot);
                armor.append("  ");
                if (item.isDamageableItem()) {
                    armor.append(Math.round(100f * (item.getMaxDamage() - item.getDamageValue()) / item.getMaxDamage())).append('%');
                } else armor.append('-');
            }
            lines[12] = armor.toString();
        }
        if (on(13)) lines[13] = p.isCrouching() ? "Sneaking" : p.isSprinting() ? "Sprinting" : "Walking";
        if (on(14)) lines[14] = "Chunk  " + (p.getBlockX() >> 4) + "  " + (p.getBlockZ() >> 4);
        if (on(15)) lines[15] = "Yaw  " + Math.floorMod(Math.round(p.getYRot()), 360) + "  Pitch  " + Math.round(p.getXRot());
        if (on(16)) lines[16] = "XP level  " + p.experienceLevel;
        if ((ticks - 1) % 20 != 0) return;
        if (on(17)) {
            var connection = client.getConnection();
            var info = connection == null ? null : connection.getPlayerInfo(p.getUUID());
            lines[17] = info == null ? "Ping  n/a" : "Ping  " + info.getLatency() + " ms";
        }
        if (on(18)) lines[18] = "Time  " + LocalTime.now().format(CLOCK);
        if (on(19)) {
            long seconds = (System.nanoTime() - started) / 1_000_000_000L;
            lines[19] = String.format(Locale.ROOT, "Session  %d:%02d:%02d", seconds / 3600, seconds / 60 % 60, seconds % 60);
        }
        if (on(20)) {
            Runtime vm = Runtime.getRuntime();
            lines[20] = "Heap  " + ((vm.totalMemory() - vm.freeMemory()) >> 20) + " / " + (vm.maxMemory() >> 20) + " MB";
        }
    }

    private boolean on(int id) {
        if (HudLayout.enabled(id)) return true;
        lines[id] = null;
        return false;
    }

    public void render(GuiGraphicsExtractor g, Minecraft client) {
        if (lastWorld != client.level || client.player == null) return;
        for (int i = HudLayout.EXTRA; i < lines.length; i++) {
            if (lines[i] != null && HudLayout.enabled(i))
                HudLine.draw(g, client.font, lines[i], HudLayout.left(i, g.guiWidth()), HudLayout.top(i, g.guiHeight()));
        }
    }
}
