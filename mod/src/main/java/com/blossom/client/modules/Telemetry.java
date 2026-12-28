package com.blossom.client.modules;

import com.blossom.client.GameGui;
import com.blossom.client.HudLayout;
import com.blossom.client.gui.StudioPaint;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.Item;
import static com.blossom.client.HudLayout.*;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.LightLayer;
import net.minecraft.world.item.BlockItem;
import net.minecraft.core.component.DataComponents;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.EntityHitResult;
import net.minecraft.world.phys.HitResult;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;

public final class Telemetry {
    private final LibraryHud library = new LibraryHud();
    public void chunk(int x,int z) { library.chunk(x,z); }
    public void shutdown() { stopMusic(); library.close(); }
    public static void allowHotwire(Class<?> contract,Object api) { LibraryHud.allow(contract,api); }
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
    private final boolean[] failed = new boolean[HudLayout.COUNT];
    private int drawCount, libraryRevision = -1;
    private final int[] counts = new int[9];
    private final HudSamples samples = new HudSamples();
    private final PerchIsland island = new PerchIsland();
    private static final String[] PIECES = {"Helmet", "Chest", "Leggings", "Boots"};
    private static Item pinned;
    private static String pinName;
    private static int pinRevision;
    private boolean moreCounts, watchPing, watchFps, watchArmor, watchIsland;

    public static boolean pin(Minecraft client) {
        if (client.player == null) return false;
        var stack = client.player.getMainHandItem();
        if (stack.isEmpty()) return false;
        pinned = stack.getItem();
        pinName = client.font.plainSubstrByWidth(stack.getHoverName().getString(), 110);
        pinRevision++;
        return true;
    }
    private final SodiumBridge sodium = new SodiumBridge();
    private boolean adaptive;
    private final FrameSamples frames = new FrameSamples();
    private final EquipmentHud inventory = new EquipmentHud(), equipment = new EquipmentHud();
    private Object lastWorld, lastPlayer;
    private long started;
    private int ticks, size, revision = -1;
    private boolean counters, basicCounts, heldStock, freeSlots;
    private Object biome;
    private String serverName, lastEffect, lastName;
    private final SystemReadings system = new SystemReadings();
    private boolean countFood, countBlocks, watchSystem;
    private double lastY;
    private double lastX, lastZ;

    private void rebuild() {
        if (!HudLayout.enabled(HudLayout.MUSIC) && !HudSignals.on(198) && !HudSignals.on(199) && !HudSignals.on(200)) stopMusic();
        currentTrack = null;
        size = drawCount = 0;
        values.reset();
        Arrays.fill(armorPercent, -1);
        basicCounts = moreCounts = false;
        watchIsland = HudLayout.enabled(ISLAND);
        watchArmor = watchIsland || HudLayout.enabled(12) || HudLayout.enabled(ARMOR_ALERT);
        watchPing = HudLayout.enabled(17) || HudLayout.enabled(GRAPH) || HudLayout.enabled(HIGH_PING);
        watchFps = HudLayout.enabled(AVG) || HudLayout.enabled(RANGE);
        samples.clear();
        island.clear();
        heldStock = HudLayout.enabled(SessionTools.STOCK);
        for (int i = HudLayout.EXTRA; i < lines.length; i++) {
            if (!HudLayout.enabled(i) || HudLayout.opacity(i)==0) continue;
            int index=size++;
            while(index>0 && HudLayout.option(9,enabled[index-1])>HudLayout.option(9,i)){
                enabled[index]=enabled[index-1];index--;
            }
            enabled[index]=i;
            if (i >= APPLE && i <= POTIONS) moreCounts = true;
            if (i >= 28 && i <= 31) basicCounts = true;
        }
        freeSlots = HudLayout.enabled(SessionTools.FREE) || HudLayout.enabled(FULL);
        lastEffect = lastName = null;
        watchSystem = HudLayout.enabled(CPU) || HudLayout.enabled(RAM) || HudLayout.enabled(GC);
        countFood = HudLayout.enabled(FOOD);
        countBlocks = HudLayout.enabled(BLOCKS);
        counters = library.inventoryEnabled() || countFood || countBlocks || basicCounts || moreCounts || heldStock || freeSlots || HudLayout.enabled(PIN);
        biome = serverName = null;
        adaptive = HudLayout.enabled(21) || HudLayout.enabled(22) || HudLayout.enabled(34);
        java.util.Arrays.fill(failed,false);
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

    // Tick and render must agree. Otherwise context hiding restarts the
    // media reader and rebuilds all samples once per tick while crouching.
    public static boolean hidden(Minecraft client) {
        var player = client.player;
        if (player == null || client.level == null || GameGui.hidden(client)) return true;
        if (HudSignals.on(241) && (player.isSpectator() || player.isUsingItem() || player.isCrouching())) return true;
        var screen = GameGui.screen(client);
        return (HudLayout.hideInMenus() && screen != null) ||
            screen instanceof com.blossom.client.gui.HudEditorScreen;
    }

    private void position(net.minecraft.world.entity.Entity p) {
        int x=p.getBlockX(), y=p.getBlockY(), z=p.getBlockZ();
        if (values.changed(5,x,y,z)) lines[5]="XYZ  "+x+"  "+y+"  "+z;
    }
    private void facing(net.minecraft.world.entity.Entity p) {
        var direction=p.getDirection();
        if (values.changed(6,direction.ordinal())) lines[6]="Facing  "+direction.getName();
    }

    public void tick(Minecraft client) {
        var p = client.player;
        if (p == null || client.level == null) {
            if (lastWorld != null) {
                pause();
                library.disconnect(client);
                libraryRevision = -1;
                TOOLS.clear();
                TOOLS.reset();
                pinned = null;
                pinName = null;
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
        long now = System.nanoTime();
        if (libraryRevision != HudLayout.revision()) { library.configure(client,now); libraryRevision = HudLayout.revision(); }
        boolean hidden = hidden(client);
        library.tick(client, now, !hidden);
        if (hidden) {
            pause();
            return;
        }
        if (lastPlayer != p || revision != HudLayout.revision()) {
            lastPlayer = p;
            if (started == 0) started = now;
            lastX = p.getX();
            lastY = p.getY();
            lastZ = p.getZ();
            rebuild();
        }
        if (size == 0) return;
        int interval = HudLayout.eco() ? 5 : 4;
        if (ticks++ % interval != 0) {
            // Position and direction are cheap to read. Rebuild text only on a block or facing change.
            if (!HudLayout.eco()) {
                if (HudLayout.option(10,5)==0 && HudLayout.enabled(5) && HudLayout.opacity(5)>0) position(p);
                if (HudLayout.option(10,6)==0 && HudLayout.enabled(6) && HudLayout.opacity(6)>0) facing(p);
            }
            return;
        }
        int speedFactor = 200 / interval;
        boolean second = (ticks - 1) % 20 == 0;
        if (second && watchSystem) system.poll(HudLayout.enabled(CPU), HudLayout.enabled(RAM), HudLayout.enabled(GC));
        if (second && watchPing) {
            var connection = client.getConnection();
            var info = connection == null ? null : connection.getPlayerInfo(p.getUUID());
            samples.ping(info == null ? -1 : info.getLatency());
        }
        if (second && watchFps) samples.fps(client.getFps());
        int weakest = -1;
        boolean armorDirty = false;
        if (watchArmor) {
            for (int j = 0; j < ARMOR.length; j++) {
                var item = p.getItemBySlot(ARMOR[j]);
                int max = item.isDamageableItem() ? item.getMaxDamage() : 0;
                int remaining = max == 0 ? 0 : max - item.getDamageValue();
                int percent = max == 0 ? -1 : Math.round(100f * remaining / max);
                armorDirty |= armorPercent[j] != percent;
                armorPercent[j] = percent;
                if (SessionTools.worn(remaining, max) && (weakest < 0 || percent < armorPercent[weakest])) weakest = j;
            }
        }
        int foodItems = 0, blocks = 0, empty = 0, supply = 0, pinnedCount = 0;
        Item tracked = HudLayout.enabled(PIN) ? pinned : null;
        if (counters) {
            library.beginBag();
            if (basicCounts || moreCounts) Arrays.fill(counts, 0);
            var bag = p.getInventory();
            var held = heldStock ? p.getMainHandItem() : null;
            var target = held == null || held.isEmpty() ? null : held.getItem();
            boolean checkItems = library.inventoryEnabled() || countFood || countBlocks || basicCounts || moreCounts || target != null || tracked != null;
            int slots = checkItems ? 37 : freeSlots ? 36 : 0;
            for (int slot = 0; slot < slots; slot++) {
                var stack = slot == 36 ? p.getOffhandItem() : bag.getItem(slot);
                if (stack.isEmpty()) {
                    if (slot < 36) empty++;
                    continue;
                }
                if (!checkItems) continue;
                if (library.inventoryEnabled()) library.stack(client,stack);
                var type = stack.getItem();
                if (countFood && stack.has(DataComponents.FOOD)) foodItems += stack.getCount();
                if (countBlocks && type instanceof BlockItem) blocks += stack.getCount();
                if (type == target) supply += stack.getCount();
                if (type == tracked) pinnedCount += stack.getCount();
                if (moreCounts) {
                    if (type == Items.GOLDEN_APPLE) counts[4] += stack.getCount();
                    else if (type == Items.ENCHANTED_GOLDEN_APPLE) counts[5] += stack.getCount();
                    else if (type == Items.OBSIDIAN) counts[6] += stack.getCount();
                    else if (type == Items.END_CRYSTAL) counts[7] += stack.getCount();
                    else if (type == Items.POTION || type == Items.SPLASH_POTION || type == Items.LINGERING_POTION)
                        counts[8] += stack.getCount();
                }
                if (!basicCounts) continue;
                if (type == Items.ARROW || type == Items.SPECTRAL_ARROW || type == Items.TIPPED_ARROW) counts[0] += stack.getCount();
                else if (type == Items.TOTEM_OF_UNDYING) counts[1] += stack.getCount();
                else if (type == Items.ENDER_PEARL) counts[2] += stack.getCount();
                else if (type == Items.FIREWORK_ROCKET) counts[3] += stack.getCount();
            }
            if (library.inventoryEnabled()) library.endBag(now);
        }
        MusicSession.artwork(HudSignals.on(198));
        if (!HudLayout.enabled(MUSIC) && (HudSignals.on(198)||HudSignals.on(199)||HudSignals.on(200))) music.poll();
        library.sample(client,now,second,lines);
        drawCount = 0;
        for (int n = 0; n < size; n++) {
            int i = enabled[n];
            int rate=HudLayout.option(10,i);
            if(i>=5 && i<=16 && i!=7 && rate>0 && !second && (rate==2 || ((ticks-1)/interval)%2!=0)) {
                if(lines[i]!=null)drawable[drawCount++]=i;
                continue;
            }
            if (!second && ((i >= 17 && i <= 20) || (i >= 24 && i <= 27) || i == 35 || i == DATE || i == DIFFICULTY || (i >= CPU && i <= GC))) {
                if (lines[i] != null) drawable[drawCount++] = i;
                continue;
            }
            switch (i) {
                case 5 -> position(p);
                case 6 -> facing(p);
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
                    if (armorDirty || lines[i] == null) {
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
                    int latency = samples.latency;
                    if (values.changed(i, latency)) lines[i] = latency < 0 ? "Ping  n/a" : "Ping  " + latency + " ms";
                }
                case 18 -> {
                    var time = LocalTime.now();
                    if (values.changed(i, time.getHour(), time.getMinute())) lines[i] = "Time  " + time.format(CLOCK);
                }
                case 19 -> {
                    long seconds = (now - started) / 1_000_000_000L;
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
                    long seconds = TOOLS.seconds(now);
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
                case ISLAND -> {
                    var item = p.getMainHandItem();
                    int max = item.isDamageableItem() ? item.getMaxDamage() : 0;
                    island.priority = HudLayout.alerts();
                    island.update(now, p.experienceLevel, lines[MUSIC], artist,
                        p.getHealth() > 0 && p.getHealth() <= 6,
                        SessionTools.airPercent(p.getAirSupply(), p.getMaxAirSupply()) <= 20,
                        SessionTools.worn(max - (max > 0 ? item.getDamageValue() : 0), max),
                        weakest < 0 ? null : PIECES[weakest], HudLayout.enabled(FULL) && empty == 0,
                        HudLayout.enabled(HIGH_PING) && samples.slow());
                }
                case PIN -> {
                    if (values.changed(i, pinnedCount, pinRevision))
                        lines[i] = tracked == null ? "Tools > Pin held item" : pinName + " x" + pinnedCount;
                }
                case ARMOR_ALERT -> {
                    int percent = weakest < 0 ? -1 : armorPercent[weakest];
                    if (values.changed(i, weakest, percent))
                        lines[i] = weakest < 0 ? null : PIECES[weakest] + " low  " + percent + "%";
                }
                case FULL -> lines[i] = empty == 0 ? "Inventory full" : null;
                case SHIELD -> {
                    var shield = p.getOffhandItem().getItem() == Items.SHIELD ? p.getOffhandItem() : p.getMainHandItem();
                    lines[i] = shield.getItem() != Items.SHIELD ? null :
                        p.getCooldowns().isOnCooldown(shield) ? "Shield cooling down" :
                        p.isUsingItem() && p.getUseItem() == shield ? "Shield raised" : "Shield ready";
                }
                case GRAPH -> {
                    if (values.changed(i, samples.latency))
                        lines[i] = samples.latency < 0 ? null : "Ping  " + samples.latency + " ms";
                }
                case HIGH_PING -> lines[i] = samples.slow() ? "High ping  200+ ms" : null;
                case XP -> {
                    int percent = Math.round(p.experienceProgress * 100);
                    if (values.changed(i, percent)) lines[i] = "XP  " + percent + "%";
                }
                case ABSORB -> {
                    int amount = Math.round(p.getAbsorptionAmount() * 2);
                    if (values.changed(i, amount)) lines[i] = amount == 0 ? null : "Absorb  " + amount / 2.0 + " HP";
                }
                case APPLE, ENCHANTED, OBSIDIAN, CRYSTAL, POTIONS -> {
                    int total = counts[4 + i - APPLE];
                    if (values.changed(i, total)) lines[i] = LABEL[i] + "  " + total;
                }
                case AVG -> {
                    if (values.changed(i, samples.average)) lines[i] = "Avg FPS  " + samples.average;
                }
                case RANGE -> {
                    if (values.changed(i, samples.min, samples.max)) lines[i] = "FPS  " + samples.min + " - " + samples.max;
                }
                case HudLayout.MUSIC -> {
                    var track = music.poll();
                    if (track != currentTrack || (ticks - 1) % 100 == 0) {
                        currentTrack = track;
                        int width = watchIsland ? 150 : HudLayout.WIDTH[i] - 8;
                        lines[i] = track == null ? null : client.font.plainSubstrByWidth(track.title(), width);
                        artist = track == null || track.artist().isBlank() ? null
                            : client.font.plainSubstrByWidth(track.artist(), width);
                    }
                }
                case CPU -> lines[i] = system.cpu();
                case RAM -> lines[i] = system.memory();
                case GC -> lines[i] = system.gc();
                case ATTACK -> {
                    int percent = Math.round(p.getAttackStrengthScale(0) * 100);
                    if (values.changed(i, percent)) lines[i] = "Attack  " + percent + "%";
                }
                case COOLDOWN -> {
                    var main = p.getMainHandItem();
                    var off = p.getOffhandItem();
                    int a = main.isEmpty() ? 0 : (int)Math.ceil(100 * p.getCooldowns().getCooldownPercent(main, 0));
                    int b = off.isEmpty() ? 0 : (int)Math.ceil(100 * p.getCooldowns().getCooldownPercent(off, 0));
                    if (values.changed(i, a, b)) lines[i] = a + b == 0 ? null :
                        (a > 0 ? "Main " + a + "%" : "") + (a > 0 && b > 0 ? "   " : "") + (b > 0 ? "Off " + b + "%" : "");
                }
                case TARGET -> {
                    if (client.hitResult instanceof BlockHitResult hit && hit.getType() == HitResult.Type.BLOCK) {
                        var pos = hit.getBlockPos();
                        if (values.changed(i, pos.getX(), pos.getY(), pos.getZ()) || lines[i] == null)
                            lines[i] = "XYZ  " + pos.getX() + "  " + pos.getY() + "  " + pos.getZ();
                    } else lines[i] = null;
                }
                case LOOK -> {
                    String name = null;
                    if (client.hitResult instanceof BlockHitResult hit && hit.getType() == HitResult.Type.BLOCK)
                        name = client.level.getBlockState(hit.getBlockPos()).getBlock().getName().getString();
                    else if (client.hitResult instanceof EntityHitResult hit)
                        name = hit.getEntity().getName().getString();
                    if (!java.util.Objects.equals(name, lastName) || (ticks - 1) % 100 == 0) {
                        lastName = name;
                        lines[i] = name == null ? null : client.font.plainSubstrByWidth(name, WIDTH[i] - 8);
                    }
                }
                case LIGHT -> {
                    var pos = p.blockPosition();
                    int block = client.level.getBrightness(LightLayer.BLOCK, pos);
                    int sky = client.level.getBrightness(LightLayer.SKY, pos);
                    if (values.changed(i, block, sky)) lines[i] = "Block  " + block + "   Sky  " + sky;
                }
                case LIMIT -> {
                    int top = client.level.getMaxY(), y = p.getBlockY();
                    if (values.changed(i, top, y)) lines[i] = "Max Y  " + top + "   " + (top - y) + " left";
                }
                case DIFFICULTY -> {
                    var difficulty = client.level.getDifficulty();
                    if (values.changed(i, difficulty.ordinal())) lines[i] = "World  " + difficulty.name();
                }
                case AXIS -> {
                    var facing = p.getDirection();
                    if (values.changed(i, facing.ordinal())) lines[i] = "Axis  " + switch (facing) {
                        case NORTH -> "-Z";
                        case SOUTH -> "+Z";
                        case WEST -> "-X";
                        default -> "+X";
                    };
                }
                case FOOD -> {
                    if (values.changed(i, foodItems)) lines[i] = "Food items  " + foodItems;
                }
                case BLOCKS -> {
                    if (values.changed(i, blocks)) lines[i] = "Blocks  " + blocks;
                }
                case WINGS -> {
                    var wings = p.getItemBySlot(EquipmentSlot.CHEST);
                    int max = wings.getItem() == Items.ELYTRA && wings.isDamageableItem() ? wings.getMaxDamage() : 0;
                    int uses = max == 0 ? 0 : max - wings.getDamageValue();
                    if (values.changed(i, uses, max)) lines[i] = SessionTools.worn(uses, max) ? "Elytra low  " + uses + " left" : null;
                }
                case EXPIRE -> {
                    int soonest = 201;
                    String name = null;
                    for (var effect : p.getActiveEffects()) {
                        int remaining = effect.getDuration();
                        if (!effect.isInfiniteDuration() && remaining > 0 && remaining < soonest) {
                            soonest = remaining;
                            name = effect.getEffect().value().getDisplayName().getString();
                        }
                    }
                    int seconds = (soonest + 19) / 20;
                    if (values.changed(i, seconds) || !java.util.Objects.equals(name, lastEffect)) {
                        lastEffect = name;
                        lines[i] = name == null ? null : client.font.plainSubstrByWidth(name, 104) + "  " + seconds + "s left";
                    }
                }
                case DATE -> {
                    var today = java.time.LocalDate.now();
                    if (values.changed(i, today.toEpochDay())) lines[i] = "Date  " + today;
                }
                case SessionTools.AIR -> {
                    int air = SessionTools.airPercent(p.getAirSupply(), p.getMaxAirSupply());
                    if (values.changed(i, air)) lines[i] = air == 100 ? null : "Air  " + air + "%";
                }
            }
            if (lines[i] != null || i == ISLAND || i == 21 || i == 22 || (i == 23 && effects[0] != null) || i == 33 || i == 34)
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
        island.clear();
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
        period = Math.max(period, 50_000_000L + Performance.pressure() * 25_000_000L);
        if (HudLayout.eco()) period = Math.max(period, 100_000_000L);
        if (HudLayout.enabled(33) || HudLayout.enabled(34)) {
            if (GameGui.screen(client) != null) frames.reset();
            else frames.sample(now, HudLayout.enabled(33));
        }
        for (int n = 0; n < drawCount; n++) {
            int i = drawable[n];
            int x = HudLayout.left(i, w), y = HudLayout.top(i, h);
            if (HudLayout.opacity(i)==0 || failed[i] || x >= w || y >= h || x + HudLayout.width(i) <= 0 || y + HudLayout.height(i) <= 0) continue;
            long timer = Performance.startWidget();
            HudLayout.begin(g, i, x, y);
            try {
                switch (i) {
                    case ISLAND -> island.draw(g, client.font, x, y, now);
                    case GRAPH -> {
                        int color = HudLayout.background();
                        if (color != 0) StudioPaint.card(g, x, y, 132, 34, color);
                        HudLine.measure(client.font, lines[i], i);
                        HudLine.paint(g, client.font, lines[i], i, x + 5, y + 3, HudLayout.ink(), color == 0);
                        if (Performance.pressure() > 0) {
                            int right = x + 125;
                            for (int r = 0; r < samples.runs(); r++) {
                                int bar = samples.height(r);
                                int left = x + 126 - 4 * samples.end(r);
                                g.fill(left, y + 32 - Math.abs(bar), right, y + 32, bar < 0 ? 0xFFFF9575 : HudLayout.ink());
                                right = left - 1;
                            }
                        } else for (int age = 0; age < samples.count(); age++) {
                            int ping = samples.recent(age);
                            int left = x + 122 - age * 4;
                            int bar = Math.clamp(ping / 15, 1, 18);
                            g.fill(left, y + 32 - bar, left + 3, y + 32, ping >= 200 ? 0xFFFF9575 : HudLayout.ink());
                        }
                    }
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
                        if (HudLayout.background() != 0) StudioPaint.card(g, x, y, 132, 34, HudLayout.background());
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
                        if (i >= com.blossom.client.HudCatalog.FIRST) library.draw(g, client, i, x, y, lines[i], now);
                        else if (lines[i] != null) HudLine.draw(g, client.font, lines[i], x, y, i);
                    }
                }
            } catch (RuntimeException error) {
                failed[i] = true;
                com.blossom.client.BlossomClient.LOGGER.warn("Skipping HUD slot {} until layout reload",i,error);
            } finally { HudLayout.end(g); Performance.endWidget(i, timer); }
        }
    }
}
