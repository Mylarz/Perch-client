package com.blossom.client.modules;

import com.blossom.client.GameGui;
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
    public static final SessionTools TOOLS = new SessionTools();
    private static final DateTimeFormatter CLOCK = DateTimeFormatter.ofPattern("HH:mm");
    private static final EquipmentSlot[] ARMOR = {
        EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET
    };
    private final MusicSession music = new MusicSession();
    private MusicSession.Track currentTrack;
    private String artist;

    public void stopMusic() {
        music.close();
        currentTrack = null;
        artist = lines[HudLayout.MUSIC] = null;
    }

    private final String[] lines = new String[HudLayout.COUNT];
    private final String[] effects = new String[5];
    private final Object[] effectTypes = new Object[effects.length];
    private final String[] effectNames = new String[effects.length];
    private final HudValues effectTimes = new HudValues(effects.length);
    private final int[] enabled = new int[HudLayout.COUNT];
    private final HudValues values = new HudValues(HudLayout.COUNT);
    private final int[] armorPercent = new int[4];
    private final int[] drawable = new int[HudLayout.COUNT];
    private int drawCount;
    private final int[] counts = new int[4];
    private final SodiumBridge sodium = new SodiumBridge();
    private boolean adaptive;
    private final FrameSamples frames = new FrameSamples();
    private final EquipmentHud inventory = new EquipmentHud(), equipment = new EquipmentHud();
    private Object lastWorld, lastPlayer;
    private long started;
    private int ticks, size, revision = -1;
    private boolean counters, basicCounts, heldStock, freeSlots;
    private Object biome;
    private String serverName;
    private double lastY;
    private double lastX, lastZ;

    private void rebuild() {
        if (!HudLayout.enabled(HudLayout.MUSIC)) stopMusic();
        currentTrack = null;
        size = drawCount = 0;
        values.reset();
        Arrays.fill(armorPercent, -1);
        basicCounts = false;
        heldStock = HudLayout.enabled(SessionTools.STOCK);
        for (int i = HudLayout.EXTRA; i < lines.length; i++) {
            if (!HudLayout.enabled(i)) continue;
            enabled[size++] = i;
            if (i >= 28 && i <= 31) basicCounts = true;
        }
        freeSlots = HudLayout.enabled(SessionTools.FREE);
        counters = basicCounts || heldStock || freeSlots;
        biome = serverName = null;
        adaptive = HudLayout.enabled(21) || HudLayout.enabled(22) || HudLayout.enabled(34);
        revision = HudLayout.revision();
        Arrays.fill(lines, null);
        Arrays.fill(effects, null);
        Arrays.fill(effectTypes, null);
        effectTimes.reset();
        inventory.clear();
        equipment.clear();
        frames.reset();
        ticks = 0;
    }

    public void tick(Minecraft client) {
        var p = client.player;
        if (p == null || client.level == null) {
            if (lastWorld != null) {
                pause();
                TOOLS.clear();
                TOOLS.reset();
            }
            lastWorld = lastPlayer = null;
            started = 0;
            return;
        }
        if (lastWorld != client.level) {
            TOOLS.clear();
            lastWorld = client.level;
            pause();
        }
        if (GameGui.hidden(client) || (HudLayout.hideInMenus() && GameGui.screen(client) != null) ||
            GameGui.screen(client) instanceof com.blossom.client.gui.HudEditorScreen) {
            pause();
            return;
        }
        if (lastPlayer != p || revision != HudLayout.revision()) {
            lastPlayer = p;
            if (started == 0) started = System.nanoTime();
            lastX = p.getX();
            lastY = p.getY();
            lastZ = p.getZ();
            rebuild();
        }
        if (size == 0) return;
        int interval = HudLayout.eco() ? 5 : 4;
        if (ticks++ % interval != 0) return;
        int speedFactor = 200 / interval;
        boolean second = (ticks - 1) % 20 == 0;
        int empty = 0, supply = 0;
        if (counters) {
            if (basicCounts) Arrays.fill(counts, 0);
            var bag = p.getInventory();
            var held = heldStock ? p.getMainHandItem() : null;
            var target = held == null || held.isEmpty() ? null : held.getItem();
            int slots = basicCounts || target != null ? 37 : freeSlots ? 36 : 0;
            for (int slot = 0; slot < slots; slot++) {
                var stack = slot == 36 ? p.getOffhandItem() : bag.getItem(slot);
                if (stack.isEmpty()) {
                    if (slot < 36) empty++;
                    continue;
                }
                if (!basicCounts && target == null) continue;
                var type = stack.getItem();
                if (type == target) supply += stack.getCount();
                if (!basicCounts) continue;
                if (type == Items.ARROW || type == Items.SPECTRAL_ARROW || type == Items.TIPPED_ARROW) counts[0] += stack.getCount();
                else if (type == Items.TOTEM_OF_UNDYING) counts[1] += stack.getCount();
                else if (type == Items.ENDER_PEARL) counts[2] += stack.getCount();
                else if (type == Items.FIREWORK_ROCKET) counts[3] += stack.getCount();
            }
        }
        drawCount = 0;
        for (int n = 0; n < size; n++) {
            int i = enabled[n];
            if (!second && ((i >= 17 && i <= 20) || (i >= 24 && i <= 27) || i == 35)) {
                if (lines[i] != null) drawable[drawCount++] = i;
                continue;
            }
            switch (i) {
                case 5 -> {
                    int x = p.getBlockX(), y = p.getBlockY(), z = p.getBlockZ();
                    if (values.changed(i, x, y, z)) lines[i] = "XYZ  " + x + "  " + y + "  " + z;
                }
                case 6 -> {
                    var facing = p.getDirection();
                    if (values.changed(i, facing.ordinal())) lines[i] = "Facing  " + facing.getName();
                }
                case 7 -> {
                    double x = p.getX(), z = p.getZ();
                    long speed = x == lastX && z == lastZ ? 0 : Math.round(Math.hypot(x - lastX, z - lastZ) * speedFactor);
                    if (values.changed(i, speed)) lines[i] = "Speed  " + speed / 10.0 + " b/s";
                    lastX = x;
                    lastZ = z;
                }
                case 8 -> {
                    int halfHearts = (int)Math.ceil(p.getHealth() * 2), max = Math.round(p.getMaxHealth());
                    if (values.changed(i, halfHearts, max)) lines[i] = "Health  " + halfHearts / 2.0 + " / " + max;
                }
                case 9 -> {
                    int food = p.getFoodData().getFoodLevel();
                    if (values.changed(i, food)) lines[i] = "Food  " + food + " / 20";
                }
                case 10 -> {
                    int saturation = Math.round(p.getFoodData().getSaturationLevel() * 10);
                    if (values.changed(i, saturation)) lines[i] = "Saturation  " + saturation / 10.0;
                }
                case 11 -> {
                    var held = p.getMainHandItem();
                    int max = held.isDamageableItem() ? held.getMaxDamage() : 0;
                    int remaining = max == 0 ? 0 : max - held.getDamageValue();
                    if (values.changed(i, remaining, max))
                        lines[i] = max == 0 ? null : "Tool  " + remaining + " / " + max;
                }
                case 12 -> {
                    boolean dirty = lines[i] == null;
                    for (int j = 0; j < ARMOR.length; j++) {
                        var item = p.getItemBySlot(ARMOR[j]);
                        int max = item.isDamageableItem() ? item.getMaxDamage() : 0;
                        int percent = max == 0 ? -1 : Math.round(100f * (max - item.getDamageValue()) / max);
                        dirty |= armorPercent[j] != percent;
                        armorPercent[j] = percent;
                    }
                    if (dirty) {
                        StringBuilder armor = new StringBuilder("Armor");
                        for (int percent : armorPercent) {
                            armor.append("  ");
                            if (percent >= 0) armor.append(percent).append('%');
                            else armor.append('-');
                        }
                        lines[i] = armor.toString();
                    }
                }
                case 13 -> lines[i] = p.isCrouching() ? "Sneaking" : p.isSprinting() ? "Sprinting" : "Walking";
                case 14 -> {
                    int x = p.getBlockX() >> 4, z = p.getBlockZ() >> 4;
                    if (values.changed(i, x, z)) lines[i] = "Chunk  " + x + "  " + z;
                }
                case 15 -> {
                    int yaw = Math.floorMod(Math.round(p.getYRot()), 360), pitch = Math.round(p.getXRot());
                    if (values.changed(i, yaw, pitch)) lines[i] = "Yaw  " + yaw + "  Pitch  " + pitch;
                }
                case 16 -> {
                    if (values.changed(i, p.experienceLevel)) lines[i] = "XP level  " + p.experienceLevel;
                }
                case 17 -> {
                    var connection = client.getConnection();
                    var info = connection == null ? null : connection.getPlayerInfo(p.getUUID());
                    int latency = info == null ? -1 : info.getLatency();
                    if (values.changed(i, latency)) lines[i] = latency < 0 ? "Ping  n/a" : "Ping  " + latency + " ms";
                }
                case 18 -> {
                    var time = LocalTime.now();
                    if (values.changed(i, time.getHour(), time.getMinute())) lines[i] = "Time  " + time.format(CLOCK);
                }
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
                        int slot = used++;
                        var type = effect.getEffect().value();
                        // Refresh translations after language/resource changes without
                        // remeasuring every name for each timer update.
                        boolean refresh = effectTypes[slot] != type || (ticks - 1) % 100 == 0;
                        if (refresh) {
                            effectTypes[slot] = type;
                            effectNames[slot] = client.font.plainSubstrByWidth(type.getDisplayName().getString(), 86);
                        }
                        long seconds = effect.isInfiniteDuration() ? -1 : (effect.getDuration() + 19L) / 20;
                        int level = effect.getAmplifier() + 1;
                        if (effectTimes.changed(slot, seconds, level) || refresh || effects[slot] == null) {
                            String remaining = seconds < 0 ? "∞" : clock(seconds);
                            effects[slot] = effectNames[slot] + " " + level + "  " + remaining;
                        }
                    }
                    Arrays.fill(effects, used, effects.length, null);
                }
                case 24 -> {
                    var current = client.level.getBiome(p.blockPosition());
                    if (current != biome || (ticks - 1) % 100 == 0) {
                        biome = current;
                        lines[i] = client.font.plainSubstrByWidth(current.unwrapKey()
                            .map(k -> "Biome  " + k.identifier().getPath().replace('_', ' ')).orElse("Biome  ?"), 144);
                    }
                }
                case 25 -> {
                    if (lines[i] == null || (ticks - 1) % 100 == 0)
                        lines[i] = client.font.plainSubstrByWidth("World  " + client.level.dimension().identifier().getPath(), 128);
                }
                case 26 -> {
                    var server = client.getCurrentServer();
                    String name = server == null ? null : server.name;
                    if (name != serverName || lines[i] == null || (ticks - 1) % 100 == 0) {
                        serverName = name;
                        lines[i] = name == null ? "Singleplayer" : client.font.plainSubstrByWidth(name, 128);
                    }
                }
                case 27 -> {
                    var connection = client.getConnection();
                    int players = connection == null ? -1 : connection.getOnlinePlayers().size();
                    if (values.changed(i, players)) lines[i] = players < 0 ? null : "Players  " + players;
                }
                case 28 -> { if (values.changed(i, counts[0])) lines[i] = "Arrows  " + counts[0]; }
                case 29 -> { if (values.changed(i, counts[1])) lines[i] = "Totems  " + counts[1]; }
                case 30 -> { if (values.changed(i, counts[2])) lines[i] = "Pearls  " + counts[2]; }
                case 31 -> { if (values.changed(i, counts[3])) lines[i] = "Rockets  " + counts[3]; }
                case 32 -> {
                    var item = p.getOffhandItem();
                    lines[i] = item.isEmpty() ? null : client.font.plainSubstrByWidth(item.getHoverName().getString(), 100) + " ×" + item.getCount();
                }
                case 35 -> lines[i] = client.level.isThundering() ? "Thunder" : client.level.isRaining() ? "Rain" : "Clear";
                case 36 -> {
                    var dimension = client.level.dimension();
                    if (dimension == Level.OVERWORLD) {
                        int x = Math.floorDiv(p.getBlockX(), 8), z = Math.floorDiv(p.getBlockZ(), 8);
                        if (values.changed(i, x, z)) lines[i] = "Nether  " + x + "  " + z;
                    } else if (dimension == Level.NETHER) {
                        int x = p.getBlockX() * 8, z = p.getBlockZ() * 8;
                        if (values.changed(i, x, z)) lines[i] = "Overworld  " + x + "  " + z;
                    } else lines[i] = null;
                }
                case SessionTools.WATCH -> {
                    long seconds = TOOLS.seconds(System.nanoTime());
                    boolean running = TOOLS.running();
                    if (values.changed(i, seconds, running ? 1 : 0))
                        lines[i] = (running ? "Timer  " : "Paused  ") + seconds / 3600 + ":" + clock(seconds % 3600);
                }
                case SessionTools.MARK -> {
                    int x = p.getBlockX(), z = p.getBlockZ();
                    if (values.changed(i, x, z, TOOLS.revision())) lines[i] = TOOLS.guidance(x, z);
                }
                case SessionTools.FREE -> {
                    if (values.changed(i, empty)) lines[i] = empty == 0 ? "Inventory full" : "Slots free  " + empty;
                }
                case SessionTools.STOCK -> {
                    if (values.changed(i, supply)) lines[i] = supply == 0 ? null : "Held total  " + supply;
                }
                case SessionTools.TOOL -> {
                    var item = p.getMainHandItem();
                    int max = item.isDamageableItem() ? item.getMaxDamage() : 0;
                    int remaining = max == 0 ? 0 : max - item.getDamageValue();
                    if (values.changed(i, remaining, max))
                        lines[i] = SessionTools.worn(remaining, max) ? "Tool low  " + remaining + " left" : null;
                }
                case SessionTools.LOCAL -> {
                    int x = p.getBlockX() & 15, z = p.getBlockZ() & 15;
                    if (values.changed(i, x, z)) lines[i] = "Chunk XZ  " + x + "  " + z;
                }
                case SessionTools.COMPASS -> {
                    int yaw = Math.floorMod(Math.round(p.getYRot()), 360);
                    if (values.changed(i, yaw)) lines[i] = SessionTools.heading(yaw) + "  " + yaw + "°";
                }
                case SessionTools.HEALTH -> lines[i] = p.getHealth() <= 6 && p.getHealth() > 0 ? "Low health!" : null;
                case SessionTools.CLIMB -> {
                    double y = p.getY();
                    long speed = Math.round((y - lastY) * speedFactor);
                    if (values.changed(i, speed)) lines[i] = "Vertical  " + speed / 10.0 + " b/s";
                    lastY = y;
                }
                case HudLayout.MUSIC -> {
                    var track = music.poll();
                    if (track != currentTrack || (ticks - 1) % 100 == 0) {
                        currentTrack = track;
                        int width = HudLayout.WIDTH[i] - 8;
                        lines[i] = track == null ? null : client.font.plainSubstrByWidth(track.title(), width);
                        artist = track == null || track.artist().isBlank() ? null
                            : client.font.plainSubstrByWidth(track.artist(), width);
                    }
                }
                case SessionTools.AIR -> {
                    int air = SessionTools.airPercent(p.getAirSupply(), p.getMaxAirSupply());
                    if (values.changed(i, air)) lines[i] = air == 100 ? null : "Air  " + air + "%";
                }
            }
            if (lines[i] != null || i == 21 || i == 22 || (i == 23 && effects[0] != null) || i == 33 || i == 34)
                drawable[drawCount++] = i;
        }
    }

    private static String clock(long seconds) {
        return (seconds < 600 ? "0" : "") + seconds / 60 + ":" + (seconds % 60 < 10 ? "0" : "") + seconds % 60;
    }

    public static void beginFrame(Minecraft mc, long now, int width) { HudLine.begin(mc.font, now, width); }

    public boolean active() { return drawCount != 0; }

    public void pause() {
        if (lastPlayer == null) return;
        stopMusic();
        lastPlayer = null;
        biome = serverName = null;
        drawCount = 0;
        inventory.clear();
        equipment.clear();
        frames.reset();
    }

    public void render(GuiGraphicsExtractor g, Minecraft client, int w, int h, long now) {
        if (lastWorld != client.level || lastPlayer != client.player || drawCount == 0 || revision != HudLayout.revision()) return;
        long period = adaptive ? sodium.period(now) : 50_000_000L;
        if (HudLayout.eco()) period = Math.max(period, 100_000_000L);
        if (HudLayout.enabled(33) || HudLayout.enabled(34)) {
            if (GameGui.screen(client) != null) frames.reset();
            else frames.sample(now, HudLayout.enabled(33));
        }
        for (int n = 0; n < drawCount; n++) {
            int i = drawable[n];
            int x = HudLayout.left(i, w), y = HudLayout.top(i, h);
            HudLayout.begin(g, i, x, y);
            try {
                switch (i) {
                    case HudLayout.MUSIC -> {
                        int next = HudLine.draw(g, client.font, lines[i], x, y, i);
                        if (artist != null) HudLine.draw(g, client.font, artist, x, next, HudLayout.COUNT + 7);
                    }
                    case 21, 22 -> (i == 21 ? inventory : equipment).draw(g, client, i, x, y, now, period);
                    case 23 -> {
                        for (int j = 0; j < effects.length && effects[j] != null; j++)
                            y = HudLine.draw(g, client.font, effects[j], x, y, HudLayout.COUNT + 2 + j);
                    }
                    case 33 -> HudLine.draw(g, client.font, frames.label(), x, y, i);
                    case 34 -> {
                        if (HudLayout.background() != 0) g.fill(x, y, x + 132, y + 34, HudLayout.background());
                        int limit = frames.prepareGraph(now, period);
                        int right = x + 130;
                        for (int run = 0; run < limit; run++) {
                            int bar = frames.graphBar(run);
                            int left = x + 130 - frames.graphEnd(run);
                            g.fill(left, y + 32 - Math.abs(bar), right, y + 32, bar < 0 ? 0xFFFF9575 : HudLayout.ink());
                            right = left;
                        }
                    }
                    default -> {
                        if (lines[i] != null) HudLine.draw(g, client.font, lines[i], x, y, i);
                    }
                }
            } finally { HudLayout.end(g); }
        }
    }
}
