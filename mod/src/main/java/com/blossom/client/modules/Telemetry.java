package com.blossom.client.modules;

import com.blossom.client.HudLayout;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.Level;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;

public final class Telemetry {
    private static final DateTimeFormatter CLOCK = DateTimeFormatter.ofPattern("HH:mm");
    private static final EquipmentSlot[] ARMOR = {
        EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET
    };
    private final String[] lines = new String[HudLayout.COUNT];
    private final String[] effects = new String[5];
    private final int[] enabled = new int[HudLayout.COUNT];
    private final int[] counts = new int[4];
    private final FrameSamples frames = new FrameSamples();
    private final EquipmentHud inventory = new EquipmentHud(), equipment = new EquipmentHud();
    private Object lastWorld, lastPlayer;
    private long started;
    private int ticks, size, revision = -1;
    private boolean counters;
    private double lastX, lastZ;

    private void rebuild() {
        size = 0;
        counters = false;
        for (int i = HudLayout.EXTRA; i < lines.length; i++) {
            if (!HudLayout.enabled(i)) continue;
            enabled[size++] = i;
            if (i >= 28 && i <= 31) counters = true;
        }
        revision = HudLayout.revision();
        Arrays.fill(lines, null);
        Arrays.fill(effects, null);
        inventory.clear();
        equipment.clear();
        frames.reset();
        ticks = 0;
    }

    public void tick(Minecraft client) {
        var p = client.player;
        if (p == null || client.level == null) {
            if (lastWorld != null) pause();
            lastWorld = lastPlayer = null;
            started = 0;
            return;
        }
        if (client.options.hideGui || client.screen instanceof com.blossom.client.gui.HudEditorScreen) {
            pause();
            return;
        }
        if (lastWorld != client.level || lastPlayer != p || revision != HudLayout.revision()) {
            lastWorld = client.level;
            lastPlayer = p;
            if (started == 0) started = System.nanoTime();
            lastX = p.getX();
            lastZ = p.getZ();
            rebuild();
        }
        if (size == 0 || (ticks++ & 3) != 0) return;
        boolean second = (ticks - 1) % 20 == 0;
        if (counters) {
            Arrays.fill(counts, 0);
            for (int slot = 0; slot <= 36; slot++) {
                var stack = slot == 36 ? p.getOffhandItem() : p.getInventory().getItem(slot);
                if (stack.isEmpty()) continue;
                var type = stack.getItem();
                if (type == Items.ARROW || type == Items.SPECTRAL_ARROW || type == Items.TIPPED_ARROW) counts[0] += stack.getCount();
                else if (type == Items.TOTEM_OF_UNDYING) counts[1] += stack.getCount();
                else if (type == Items.ENDER_PEARL) counts[2] += stack.getCount();
                else if (type == Items.FIREWORK_ROCKET) counts[3] += stack.getCount();
            }
        }
        for (int n = 0; n < size; n++) {
            int i = enabled[n];
            if (!second && ((i >= 17 && i <= 20) || (i >= 24 && i <= 27) || i == 35)) continue;
            switch (i) {
                case 5 -> lines[i] = "XYZ  " + p.getBlockX() + "  " + p.getBlockY() + "  " + p.getBlockZ();
                case 6 -> lines[i] = "Facing  " + p.getDirection().getName();
                case 7 -> {
                    double distance = Math.hypot(p.getX() - lastX, p.getZ() - lastZ);
                    lines[i] = "Speed  " + (Math.round(distance * 50) / 10.0) + " b/s";
                    lastX = p.getX();
                    lastZ = p.getZ();
                }
                case 8 -> lines[i] = "Health  " + Math.ceil(p.getHealth() * 2) / 2 + " / " + Math.round(p.getMaxHealth());
                case 9 -> lines[i] = "Food  " + p.getFoodData().getFoodLevel() + " / 20";
                case 10 -> lines[i] = "Saturation  " + Math.round(p.getFoodData().getSaturationLevel() * 10) / 10.0;
                case 11 -> {
                    var held = p.getMainHandItem();
                    lines[i] = held.isDamageableItem()
                        ? "Tool  " + (held.getMaxDamage() - held.getDamageValue()) + " / " + held.getMaxDamage() : null;
                }
                case 12 -> {
                    StringBuilder armor = new StringBuilder("Armor");
                    for (var slot : ARMOR) {
                        var item = p.getItemBySlot(slot);
                        armor.append("  ");
                        if (item.isDamageableItem()) {
                            armor.append(Math.round(100f * (item.getMaxDamage() - item.getDamageValue()) / item.getMaxDamage())).append('%');
                        } else armor.append('-');
                    }
                    lines[i] = armor.toString();
                }
                case 13 -> lines[i] = p.isCrouching() ? "Sneaking" : p.isSprinting() ? "Sprinting" : "Walking";
                case 14 -> lines[i] = "Chunk  " + (p.getBlockX() >> 4) + "  " + (p.getBlockZ() >> 4);
                case 15 -> lines[i] = "Yaw  " + Math.floorMod(Math.round(p.getYRot()), 360) + "  Pitch  " + Math.round(p.getXRot());
                case 16 -> lines[i] = "XP level  " + p.experienceLevel;
                case 17 -> {
                    var connection = client.getConnection();
                    var info = connection == null ? null : connection.getPlayerInfo(p.getUUID());
                    lines[i] = info == null ? "Ping  n/a" : "Ping  " + info.getLatency() + " ms";
                }
                case 18 -> lines[i] = "Time  " + LocalTime.now().format(CLOCK);
                case 19 -> {
                    long seconds = (System.nanoTime() - started) / 1_000_000_000L;
                    lines[i] = "Session  " + seconds / 3600 + ":" + clock(seconds % 3600);
                }
                case 20 -> {
                    Runtime vm = Runtime.getRuntime();
                    lines[i] = "Heap  " + ((vm.totalMemory() - vm.freeMemory()) >> 20) + " / " + (vm.maxMemory() >> 20) + " MB";
                }
                case 23 -> {
                    int used = 0;
                    for (var effect : p.getActiveEffects()) {
                        if (used == effects.length) break;
                        String name = effect.getEffect().value().getDisplayName().getString();
                        String remaining = effect.isInfiniteDuration() ? "∞" : clock((effect.getDuration() + 19L) / 20);
                        effects[used++] = client.font.plainSubstrByWidth(name, 86) + " " + (effect.getAmplifier() + 1) + "  " + remaining;
                    }
                    Arrays.fill(effects, used, effects.length, null);
                }
                case 24 -> lines[i] = client.font.plainSubstrByWidth(client.level.getBiome(p.blockPosition()).unwrapKey()
                    .map(k -> "Biome  " + k.identifier().getPath().replace('_', ' ')).orElse("Biome  ?"), 144);
                case 25 -> lines[i] = client.font.plainSubstrByWidth("World  " + client.level.dimension().identifier().getPath(), 128);
                case 26 -> {
                    var server = client.getCurrentServer();
                    lines[i] = server == null ? "Singleplayer" : client.font.plainSubstrByWidth(server.name, 128);
                }
                case 27 -> {
                    var connection = client.getConnection();
                    lines[i] = connection == null ? null : "Players  " + connection.getOnlinePlayers().size();
                }
                case 28 -> lines[i] = "Arrows  " + counts[0];
                case 29 -> lines[i] = "Totems  " + counts[1];
                case 30 -> lines[i] = "Pearls  " + counts[2];
                case 31 -> lines[i] = "Rockets  " + counts[3];
                case 32 -> {
                    var item = p.getOffhandItem();
                    lines[i] = item.isEmpty() ? null : client.font.plainSubstrByWidth(item.getHoverName().getString(), 100) + " ×" + item.getCount();
                }
                case 35 -> lines[i] = client.level.isThundering() ? "Thunder" : client.level.isRaining() ? "Rain" : "Clear";
                case 36 -> {
                    var dimension = client.level.dimension();
                    if (dimension == Level.OVERWORLD)
                        lines[i] = "Nether  " + Math.floorDiv(p.getBlockX(), 8) + "  " + Math.floorDiv(p.getBlockZ(), 8);
                    else if (dimension == Level.NETHER)
                        lines[i] = "Overworld  " + (p.getBlockX() * 8) + "  " + (p.getBlockZ() * 8);
                    else lines[i] = null;
                }
            }
        }
    }

    private static String clock(long seconds) {
        return (seconds < 600 ? "0" : "") + seconds / 60 + ":" + (seconds % 60 < 10 ? "0" : "") + seconds % 60;
    }

    public static void beginFrame(Minecraft mc, long now) { HudLine.begin(mc.font, now); }

    public boolean active() { return size != 0; }

    public void pause() {
        if (lastPlayer == null) return;
        lastPlayer = null;
        inventory.clear();
        equipment.clear();
        frames.reset();
    }

    public void render(GuiGraphicsExtractor g, Minecraft client, int w, int h, long now) {
        if (lastWorld != client.level || lastPlayer != client.player || size == 0 || revision != HudLayout.revision()) return;
        if (HudLayout.enabled(33) || HudLayout.enabled(34)) {
            if (client.screen != null) frames.reset();
            else frames.sample(now, HudLayout.enabled(33));
        }
        for (int n = 0; n < size; n++) {
            int i = enabled[n];
            int x = HudLayout.left(i, w), y = HudLayout.top(i, h);
            switch (i) {
                case 21, 22 -> (i == 21 ? inventory : equipment).draw(g, client, i, x, y, now);
                case 23 -> {
                    for (int j = 0; j < effects.length && effects[j] != null; j++)
                        y = HudLine.draw(g, client.font, effects[j], x, y, HudLayout.COUNT + 2 + j);
                }
                case 33 -> HudLine.draw(g, client.font, frames.label(), x, y, i);
                case 34 -> {
                    if (HudLayout.background() != 0) g.fill(x, y, x + 132, y + 34, HudLayout.background());
                    int limit = frames.prepareGraph(now);
                    if (limit == 0) break;
                    int right = x + 130, bar = frames.graphBar(0);
                    for (int age = 1; age <= limit; age++) {
                        int next = age < limit ? frames.graphBar(age) : 0;
                        if (next == bar) continue;
                        int left = x + 130 - 2 * age;
                        g.fill(left, y + 32 - Math.abs(bar), right, y + 32, bar < 0 ? 0xFFFF9575 : HudLayout.ink());
                        right = left;
                        bar = next;
                    }
                }
                default -> {
                    if (lines[i] != null) HudLine.draw(g, client.font, lines[i], x, y, i);
                }
            }
        }
    }
}
