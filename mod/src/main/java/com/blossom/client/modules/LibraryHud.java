package com.blossom.client.modules;

import com.blossom.client.*;
import com.blossom.client.gui.StudioPaint;
import java.util.*;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.core.component.DataComponents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.item.*;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;
import static com.blossom.client.modules.HudSignals.on;

/** Sample on client ticks. Only plot cached data in the render pass. */
final class LibraryHud {
    private final SidebarReadings sidebar = new SidebarReadings();
    private final Map<Object,Double> traveled = new HashMap<>();
    private final int[] accel = new int[30], trailX = new int[20], trailY = new int[20];
    private final int[] bars = new int[4];
    private final boolean[] previous = new boolean[HudLayout.COUNT];
    private final boolean[] failed = new boolean[HudLayout.COUNT];
    private int[] active = new int[0];
    private final LocalFeeds feeds=new LocalFeeds();
    private PlayHistory history;
    private KeyOverlay keyboard, custom;
    private String[] friends;
    private String shaders;
    private final LocalWorld local=new LocalWorld();
    private final Map<Integer,PictureWidget> pictures=new HashMap<>();
    private void releasePictures(Minecraft mc, boolean all) {
        pictures.entrySet().removeIf(entry -> {
            if (!all && on(entry.getKey())) return false;
            entry.getValue().release(mc);
            return true;
        });
    }
    private final HardwareHud hardware=new HardwareHud();
    private Navigation.MapTile near, far;
    private long joined, idle, hit, flash, lastSecond, sampleStart, invTime, sprint;
    private int jumps, deaths, samples, peak, clicks, xp, gained, cursor, scrollX, scrollY, lastBag = -1;
    private double x,y,z,distance,pace,maxSpeed,fall,damage;
    private float yaw,pitch,health;
    private boolean needsTicks, ready, alive, grounded, moving, track, watchBoard, watchHistory, showing, flying;
    private String notification, inventory, text, mods, inputs = "";
    private ItemStack pearl;
    private Object lastPlayer, dimension;
    private final String[] wire = new String[3];
    private static Object hotwire;
    private static Class<?> contract;
    private static final String[] MOONS = {"Full","Waning gibbous","Last quarter","Waning crescent","New","Waxing crescent","First quarter","Waxing gibbous"};
    private static final String[] DIRECTIONS = {"S","SW","W","NW","N","NE","E","SE"};
    private static final String[] CONTROLS = {"W","A","S","D","Jump","LMB","RMB"};

    public static void allow(Class<?> type, Object api) { contract = type; hotwire = api; }

    private void readHotwire() {
        Arrays.fill(wire, "Open Hotwire first");
        if (hotwire == null) return;
        try {
            var status = contract.getMethod("getStatus").invoke(hotwire);
            if (!"READY".equals(String.valueOf(status.getClass().getMethod("state").invoke(status)))) return;
            if (on(213)) wire[0] = "Hotwire  " + ((List<?>)contract.getMethod("getMods").invoke(hotwire)).size() + " mods";
            if (on(214)) wire[1] = "Pending  " + ((List<?>)contract.getMethod("getPendingTasks").invoke(hotwire)).size();
            if (on(215)) {
                Object profile = contract.getMethod("findCurrentProfile").invoke(hotwire);
                wire[2] = profile == null ? "No active profile" : "Profile  " + profile;
            }
        } catch (ReflectiveOperationException | LinkageError | RuntimeException error) {
            hotwire = null;
        }
    }

    void configure(Minecraft mc,long now) {
        releasePictures(mc,false);
        Arrays.fill(failed,false);
        var ids = new int[HudLayout.COUNT-HudCatalog.FIRST];
        int n = 0;
        watchBoard = watchHistory = track = needsTicks = false;
        StringJoiner names = new StringJoiner(", ");
        for (int i=0;i<HudLayout.COUNT;i++) {
            boolean enabled = i < 5 ? core(i) : HudLayout.enabled(i);
            if (enabled && i != HudCatalog.slot(220)) names.add(HudLayout.LABEL[i]);
            if (previous[i] != enabled && showing && on(221)) {
                notification = HudLayout.LABEL[i] + (enabled ? " on" : " off");
                flash = now;
            }
            previous[i] = enabled;
            if (!enabled || i < HudCatalog.FIRST) continue;
            var entry = HudCatalog.entry(i);
            ids[n++] = entry.number();
            needsTicks |= switch(entry.number()) {
                case 38,39,44,45,47,48,50,52,56,61,69,70,74,76,77,78,79,80,81,82,83,84,85,87,
                     115,116,118,119,151,152,167,187,188,189,190,191,195,243 -> true;
                default -> false;
            };
            watchBoard |= entry.source() == HudCatalog.SIDEBAR;
            watchHistory |= entry.number() >= 188 && entry.number() <= 191;
            track |= entry.number() == 143 || entry.number() == 36;
        }
        if (!needsTicks) lastSecond=0;
        active = Arrays.copyOf(ids,n);
        feeds.configure(active);
        mods = names.toString();
        showing = true;
        lastBag = -1;
        if (!watchHistory && history != null) history.pause();
        if (on(71) && keyboard==null) keyboard=KeyOverlay.full();
        if (on(72)) custom=new KeyOverlay(HudPersonal.layout());
        if (!on(99) && near!=null) { near.close(mc); near=null; }
        if (!on(100) && far!=null) { far.close(mc); far=null; }
        if (on(168)) friends=HudPersonal.friends();
        if (on(235)) shaders=HudPersonal.shaders();
        if (on(218)) text = HudPersonal.message();
    }
    private static boolean core(int i) {
        var c = BlossomClient.config;
        if (c == null) return false;
        return switch(i) {
            case 0 -> c.fpsTpsDisplay;
            case 1 -> c.cpsCounter;
            case 2 -> c.comboCounter;
            case 3 -> c.reachDisplay && !HudLayout.multiplayer();
            default -> c.keystrokesHud;
        };
    }

    void close() { if (history != null) history.finish(); }
    void disconnect(Minecraft mc) {
        releasePictures(mc,true);
        if (history!=null) history.pause();
        Navigation.clear();
        local.reset();
        if (near!=null) near.close(mc);
        if (far!=null) far.close(mc);
        near=far=null;
        HudSignals.reset();
        joined = sampleStart = hit = sprint = flash = invTime = lastSecond = 0;
        distance = pace = maxSpeed = fall = damage = 0;
        jumps = deaths = peak = clicks = samples = gained = cursor = 0;
        lastBag = -1;
        inventory = notification = null;
        inputs = ""; buttons = presses = 0;
        ready = showing = false;
        lastPlayer = dimension = null;
        traveled.clear();
        Arrays.fill(accel,0);
        Arrays.fill(trailX,0);
        Arrays.fill(trailY,0);
    }
    void chunk(int x,int z) {
        if (near!=null) near.chunk(x,z);
        if (far!=null) far.chunk(x,z);
    }

    void tick(Minecraft mc, long now, boolean visible) {
        if (joined == 0) joined = now;
        if (on(86) || on(98) || on(99) || on(100) || GameGui.screen(mc)!=null) Navigation.update(mc,now);
        if (active.length == 0) { ready = false; return; }
        var p = mc.player;
        // Preserve session statistics and course state while hidden. Skip
        // expensive visual-only world queries and key polling until visible.
        if (visible) {
            if (on(99)) { if (near == null) near = new Navigation.MapTile(2); near.sample(mc); }
            if (on(100)) { if (far == null) far = new Navigation.MapTile(12); far.sample(mc); }
            if (on(71)) keyboard.sample(mc);
            if (on(72)) custom.sample(mc);
        }
        if (!needsTicks) { ready=false; return; }
        var world = mc.level.dimension();
        double nx = p.getX(), ny = p.getY(), nz = p.getZ();
        float hp = p.getHealth() + p.getAbsorptionAmount();
        boolean ground = p.onGround();
        if (!ready || lastPlayer != p || dimension != world) {
            local.reset();
            x=nx; y=ny; z=nz; health=hp; alive=p.isAlive(); grounded=ground;
            moving = p.isSprinting(); xp = p.totalExperience;
            lastPlayer=p; dimension=world; ready=true; idle=now; fall=0;
            if (sampleStart == 0) sampleStart = now;
        }
        double step = Math.hypot(nx-x,nz-z);
        if (step > 12) step=0;
        double speed = step*20;
        if (step > .001 || ny != y || yaw != p.getYRot() || pitch != p.getXRot() ||
            mc.options.keyAttack.isDown() || mc.options.keyUse.isDown() || mc.options.keyJump.isDown()) idle=now;
        if (grounded && !ground && ny-y > .15 && mc.options.keyJump.isDown()) { jumps++; CombatReadings.jumped(now); }
        if (alive && !p.isAlive()) deaths++;
        if (hp < health && alive) { damage += health-hp; hit=now; }
        if (moving && !p.isSprinting()) sprint=now;
        if (on(151)) gained += Math.max(0,p.totalExperience-xp);
        xp=p.totalExperience;
        if (on(118) && step > 0 && (traveled.size()<128 || traveled.containsKey(world))) traveled.merge(world,step,Double::sum);
        distance += step;
        maxSpeed = Math.max(maxSpeed,speed);
        flying = p.isFallFlying();
        fall = ground || flying || ny>y ? 0 : fall + Math.min(12,y-ny);
        int index = cursor++;
        if (on(79)) accel[index%30] = Math.clamp(Math.round((speed-pace)*3),-14,14);
        if (on(69) || on(70)) {
            scrollX=Math.clamp(Math.round(HudSignals.dx*.2),-65,65);
            scrollY=Math.clamp(Math.round(HudSignals.dy*.2),-13,13);
            trailX[index%20]=scrollX; trailY[index%20]=scrollY;
            HudSignals.dx=HudSignals.dy=0;
        }
        if (on(87) && GameGui.screen(mc)==null && mc.isWindowActive()) {
            var k=mc.options;
            int bits=(k.keyUp.isDown()?1:0)|(k.keyLeft.isDown()?2:0)|(k.keyDown.isDown()?4:0)|
                (k.keyRight.isDown()?8:0)|(k.keyJump.isDown()?16:0)|(k.keyAttack.isDown()?32:0)|(k.keyUse.isDown()?64:0);
            for (int j=0;j<7;j++) if ((bits & 1<<j)!=0 && (buttons & 1<<j)==0) {
                historyKeys[presses++%5]=CONTROLS[j];
                var list = new StringJoiner("  ");
                for(int a=Math.max(0,presses-5);a<presses;a++) list.add(historyKeys[a%5]);
                inputs=list.toString();
            }
            buttons=bits;
        }
        pace=speed; x=nx; y=ny; z=nz; yaw=p.getYRot(); pitch=p.getXRot();
        grounded=ground; alive=p.isAlive(); health=hp; moving=p.isSprinting();
        if (now-lastSecond >= 1000000000L || lastSecond==0) {
            if (lastSecond != 0 && (on(44)||on(45))) {
                int count=HudSignals.clicks;
                peak=Math.max(peak,count); clicks+=count; samples++;
            }
            HudSignals.clicks=0;
            if (watchHistory) {
                if (history==null) history=new PlayHistory();
                var server=mc.getCurrentServer();
                history.update(now,server==null?"local":server.ip,on(191));
            }
            lastSecond=now;
        }
    }
    private int presses, buttons;
    private final String[] historyKeys=new String[5];

    boolean inventoryEnabled() { return track; }
    private int bag;
    private String cooling;
    void beginBag() { bag=0; cooling=null; }
    void stack(Minecraft mc, ItemStack stack) {
        bag+=stack.getCount();
        if (on(36) && mc.player.getCooldowns().isOnCooldown(stack))
            cooling=stack.getHoverName().getString()+"  "+Math.ceil(100*mc.player.getCooldowns().getCooldownPercent(stack,0))+"%";
    }
    void endBag(long now) {
        if (lastBag>=0 && lastBag!=bag) {
            inventory="Inventory  "+(bag>lastBag?"+":"")+(bag-lastBag);
            invTime=now;
        }
        lastBag=bag;
    }
    static String duration(long sec) { return sec/3600+"h "+sec/60%60+"m "+sec%60+"s"; }
    private static double decimal(double v) { return Math.round(v*10)/10.0; }
    static String worldTime(long value) {
        long minutes = (Math.floorMod(value,24000L)*1440/24000+360)%1440;
        return minutes/60+":"+(minutes%60<10?"0":"")+minutes%60;
    }
    private static String version(String id) {
        return FabricLoader.getInstance().getModContainer(id).map(m -> m.getMetadata().getVersion().getFriendlyString()).orElse("?");
    }
    void sample(Minecraft mc,long now,boolean second,String[] lines) {
        if (active.length==0) return;
        if (second && (on(115)||on(119)||on(152)||on(167))) local.sample(mc);
        if (second) feeds.poll();
        if (second && watchBoard) sidebar.refresh(mc);
        if (second && (on(213)||on(214)||on(215))) readHotwire();
        for(int id:active) {
            var slot=HudCatalog.slot(id);
            if (!second && !fast(id)) continue;
            if (failed[slot]) continue;
            try {
                String value;
                if (HudCatalog.entry(slot).source()!=HudCatalog.BUILT_IN) {
                    value=HudSources.read(id);
                    if (value==null) value=HudCatalog.entry(slot).source()==HudCatalog.FEED ? feeds.line(id) : sidebar.line(id);
                } else value=read(mc,id,now);
                lines[slot]=value==null || value.length()<=80 ? value : value.substring(0,80);
            } catch (RuntimeException error) {
                lines[slot]=null;
                failed[slot]=true;
                BlossomClient.LOGGER.warn("Skipping HUD data source {} until layout reload",id,error);
            }
        }
    }
    private static boolean fast(int id) {
        return switch(id) {
            case 173,174,38,47,59,62,145,86,98,19,35,36,39,46,53,56,57,58,61,73,74,75,76,77,78,80,81,82,83,85,87,
                105,106,113,116,118,143,153,193,194,221,226,227,228,229,243 -> true;
            default -> false;
        };
    }

    private String read(Minecraft mc,int id,long now) {
        var p=mc.player;
        var level=mc.level;
        var server=mc.getCurrentServer();
        long age=HudSignals.packet==0 ? 0 : (now-HudSignals.packet)/1000000000L;
        return switch(id) {
            case 8,9,10,11,13,179 -> hardware.line(id,now);
            case 17,69,70,71,72,79 -> "";
            case 18 -> {
                if(mc.getConnection()==null) yield null;
                var c=mc.getConnection().getConnection();
                yield "Packets  "+Math.round(c.getAverageReceivedPackets())+" in / "+Math.round(c.getAverageSentPackets())+" out";
            }
            case 20 -> "Loaded entities  "+level.getEntityCount();
            case 21 -> "Loaded chunks  "+level.getChunkSource().getLoadedChunksCount();
            case 19 -> age>=3 && server!=null ? "Time update late  "+age+"s" : null;
            case 22 -> System.getProperty("os.arch")+"  "+Runtime.getRuntime().availableProcessors()+" logical CPUs";
            case 35 -> {
                if (pearl==null) pearl=Items.ENDER_PEARL.getDefaultInstance();
                float remaining=p.getCooldowns().getCooldownPercent(pearl,0);
                yield remaining>0 ? "Pearl  "+(int)Math.ceil(remaining*100)+"%" : null;
            }
            case 36 -> cooling;
            case 40,41,146,158,159,37,38,42,47,48,49,51,52,62,145 -> CombatReadings.line(id,now,yaw,deaths);
            case 39 -> "HP lost  "+decimal(damage);
            case 44 -> "Avg CPS  "+decimal(clicks/(double)Math.max(1,samples));
            case 45 -> "Peak CPS  "+peak;
            case 46 -> HudSignals.gap==0 ? null : "Click gap  "+HudSignals.gap+" ms";
            case 50 -> "Deaths  "+deaths;
            case 53 -> "Armor base  "+Math.min(80,p.getArmorValue()*4)+"%";
            case 56 -> hit!=0 && now-hit<15000000000L ? "Since damage  "+(now-hit)/1000000000L+"s" : null;
            case 57 -> p.isUsingItem() && p.getUseItem().getItem()==Items.BOW ?
                "Bow  "+Math.min(100,p.getTicksUsingItem()*5)+"%" : null;
            case 58 -> {
                var held=p.getMainHandItem().getItem()==Items.CROSSBOW ? p.getMainHandItem() : p.getOffhandItem();
                yield held.getItem()!=Items.CROSSBOW ? null : CrossbowItem.isCharged(held) ? "Crossbow charged" : "Crossbow empty";
            }
            case 59 -> mc.hitResult instanceof net.minecraft.world.phys.EntityHitResult target &&
                target.getEntity() instanceof net.minecraft.world.entity.item.PrimedTnt tnt ?
                "TNT  "+decimal(tnt.getFuse()/20.0)+"s" : null;
            case 61 -> sprint!=0 && now-sprint<1000000000L ? moving ? "Sprint resumed" : "Sprint stopped" : null;
            case 73 -> HudSignals.scroll!=0 && now-HudSignals.scrollTime<800000000L ?
                HudSignals.scroll>0 ? "Scroll up" : "Scroll down" : null;
            case 74 -> "Sprint  "+(mc.options.toggleSprint().get()?"Toggle":"Hold")+(moving?" / active":"");
            case 75 -> "Sneak  "+(mc.options.toggleCrouch().get()?"Toggle":"Hold")+(p.isCrouching()?" / active":"");
            case 76 -> "Jumps  "+jumps;
            case 77 -> "Travel  "+decimal(distance)+" m";
            case 78 -> "Peak  "+decimal(maxSpeed)+" b/s";
            case 80 -> flying ? "Flight  "+decimal(p.getDeltaMovement().length()*20)+" b/s" : null;
            case 81 -> flying ? "Pitch  "+decimal(pitch)+"°" : null;
            case 82 -> flying ? "Altitude  "+decimal(y) : null;
            case 83 -> fall>0 ? "Fall  "+decimal(fall)+" m" : null;
            case 84 -> p.getVehicle() instanceof net.minecraft.world.entity.animal.equine.AbstractHorse horse ?
                "Mount  "+decimal(horse.getHealth())+"/"+decimal(horse.getMaxHealth())+" HP  "+decimal(pace)+" b/s" : null;
            case 85 -> p.getVehicle() instanceof net.minecraft.world.entity.vehicle.boat.AbstractBoat ?
                "Boat  "+decimal(pace)+" b/s" : null;
            case 86 -> Navigation.course(now);
            case 98 -> Navigation.waypoint();
            case 99,100 -> "";
            case 87 -> inputs.isEmpty() ? null : inputs;
            case 101 -> p.getLastDeathLocation().map(d->"Death  "+d.dimension().identifier().getPath()+"  "+
                d.pos().getX()+" "+d.pos().getY()+" "+d.pos().getZ()).orElse(null);
            case 102 -> {
                var spawn=level.getRespawnData().pos();
                yield "Spawn  "+spawn.getX()+" "+spawn.getY()+" "+spawn.getZ();
            }
            case 105 -> mc.gameMode!=null && mc.gameMode.isDestroying() ?
                "Mining  "+Math.clamp((mc.gameMode.getDestroyStage()+1)*10,0,100)+"%" : null;
            case 106 -> {
                if (!(mc.hitResult instanceof BlockHitResult hitBlock) || hitBlock.getType()!=HitResult.Type.BLOCK) yield null;
                var pos=hitBlock.getBlockPos();
                float hardness=level.getBlockState(pos).getDestroySpeed(level,pos);
                yield hardness<0 ? "Unbreakable" : "Hardness  "+hardness;
            }
            case 108 -> "Day  "+Math.floorDiv(level.getOverworldClockTime(),24000L);
            case 109 -> "World  "+worldTime(level.getOverworldClockTime());
            case 110 -> "Moon  "+MOONS[Math.floorMod(Math.floorDiv(level.getOverworldClockTime(),24000L),8)];
            case 111 -> {
                int t=Math.floorMod(level.getOverworldClockTime(),24000);
                yield (t<12000?"Sunset  ":"Sunrise  ")+((12000-t%12000+19)/20)+" game s";
            }
            case 113 -> "Border  "+Math.round(level.getWorldBorder().getDistanceToBorder(p))+" m";
            case 115,119,152,167 -> local.line(id);
            case 116 -> {
                int d=Math.floorMod(Math.round(yaw/45f),8);
                yield DIRECTIONS[(d+7)%8]+"    [ "+DIRECTIONS[d]+" ]    "+DIRECTIONS[(d+1)%8];
            }
            case 118 -> level.dimension().identifier().getPath()+"  "+Math.round(traveled.getOrDefault(dimension,0d))+" m";
            case 143 -> now-invTime<4000000000L ? inventory : null;
            case 147,148 -> {
                var names=new ArrayList<String>();
                if(id==148) enchant(p.getMainHandItem(),names);
                else for(var slot:ARMOR) enchant(p.getItemBySlot(slot),names);
                yield names.isEmpty()?null:names.get((int)(now/2000000000L%names.size()));
            }
            case 156 -> {
                var contents=p.getMainHandItem().get(DataComponents.CONTAINER);
                if(contents==null) yield null;
                int count=0;
                String first=null;
                for(var item:contents.nonEmptyItems()) {
                    if(count++==0) first=item.create().getHoverName().getString();
                }
                yield count==0?"Empty container":count+" stacks / "+first;
            }
            case 157 -> mc.hitResult instanceof net.minecraft.world.phys.EntityHitResult target &&
                target.getEntity() instanceof net.minecraft.world.entity.item.ItemEntity drop ?
                "Item est.  "+Math.max(0,6000-drop.getAge())/20+"s" : null;
            case 151 -> "XP/h  "+Math.round(gained*3600000000000.0/Math.max(1000000000L,now-sampleStart));
            case 153 -> {
                var food=p.getMainHandItem().get(DataComponents.FOOD);
                yield food==null ? null : "Food +"+Math.max(0,Math.min(food.nutrition(),20-p.getFoodData().getFoodLevel()));
            }
            case 160 -> server==null ? null : server.ip;
            case 163,198,219,240 -> {
                byte[] input = id==163 && server!=null ? server.getIconBytes() : id==198 ? MusicSession.cover() : null;
                boolean loaded=pictures.computeIfAbsent(id,PictureWidget::new).sample(mc,now,input);
                yield loaded ? "" : null;
            }
            case 199 -> MusicSession.progress()<0 ? null : "Song  "+MusicSession.progress()+"%";
            case 200 -> "Media / Library controls";
            case 216,239 -> "";
            case 164 -> server==null || server.version==null ? null : "Server  "+server.version.getString();
            case 165 -> mc.getConnection()==null ? null : mc.getConnection().serverBrand();
            case 166 -> "Connected  "+duration((now-joined)/1000000000L);
            case 170 -> {
                var team=p.getTeam();
                if (team==null) yield null;
                net.minecraft.world.entity.player.Player nearest=null;
                double best=Double.MAX_VALUE, dirX=0, dirZ=0;
                for (var other:level.players()) {
                    if (other==p || other.getTeam()!=team) continue;
                    double dx=other.getX()-x,dz=other.getZ()-z;
                    double squared=dx*dx+dz*dz;
                    if (squared>=best || other.isInvisibleTo(p) || !p.hasLineOfSight(other)) continue;
                    best=squared;
                    nearest=other;
                    dirX=dx;
                    dirZ=dz;
                }
                yield nearest==null ? null : nearest.getName().getString()+"  "+Math.round(Math.sqrt(best))+"m "+
                    SessionTools.heading(Math.toDegrees(Math.atan2(-dirX,dirZ)));
            }
            case 178 -> age>=8 && server!=null ? "Server time stalled  "+age+"s" : null;
            case 168 -> HudPersonal.online(mc,friends);
            case 176 -> {
                String name=null;
                for(var pack:mc.getResourcePackRepository().getSelectedPacks())
                    if(pack.getPackSource()==net.minecraft.server.packs.repository.PackSource.SERVER) name=pack.getId();
                yield name==null ? null : "Server pack  "+name;
            }
            case 235 -> shaders;
            case 171 -> p.getTeam()==null ? null : p.getTeam().getDisplayName().getString()+"  "+p.getTeam().getPlayers().size()+" members";
            case 180 -> HudSignals.tps==0 || age>=3 ? null : "Est. TPS  "+decimal(HudSignals.tps);
            case 185,186,192,193,194,195,196 -> HudTimers.line(id,now,(long)distance);
            case 187 -> "Idle  "+duration((now-idle)/1000000000L);
            case 188,189,190,191 -> history==null ? null : history.line(id);
            case 201 -> "Master  "+Math.round(mc.options.getSoundSourceVolume(SoundSource.MASTER)*100)+"%";
            case 213,214,215 -> wire[id-213];
            case 217 -> "PERCH";
            case 218 -> text;
            case 220 -> {
                if (mods.isEmpty()) yield null;
                if (mods.length()<=27) yield mods;
                int start=(int)((now/3000000000L)%((mods.length()+26)/27))*27;
                yield mods.substring(start,Math.min(mods.length(),start+27));
            }
            case 221 -> now-flash<2500000000L ? notification : null;
            case 226 -> gauge(0,p.experienceProgress,"XP  "+Math.round(100*p.experienceProgress)+"%");
            case 227 -> gauge(1,p.getHealth()/Math.max(1f,p.getMaxHealth()),"HP  "+decimal(p.getHealth()));
            case 228 -> gauge(2,p.getFoodData().getFoodLevel()/20f,"Food  "+p.getFoodData().getFoodLevel());
            case 229 -> gauge(3,p.getArmorValue()/20f,"Armor  "+p.getArmorValue());
            case 234 -> String.join(", ",mc.getResourcePackRepository().getSelectedIds());
            case 236 -> "Minecraft  "+version("minecraft");
            case 237 -> "Perch mod  "+version("blossom-client");
            case 238 -> p.getName().getString();
            case 243 -> mc.getFps()+" FPS   Y "+p.getBlockY()+"   "+decimal(pace)+" b/s";
            case 244,245 -> null;
            default -> null;
        };
    }

    private static final net.minecraft.world.entity.EquipmentSlot[] ARMOR={
        net.minecraft.world.entity.EquipmentSlot.HEAD, net.minecraft.world.entity.EquipmentSlot.CHEST,
        net.minecraft.world.entity.EquipmentSlot.LEGS, net.minecraft.world.entity.EquipmentSlot.FEET
    };
    private static void enchant(ItemStack stack,List<String> names) {
        var set=stack.getEnchantments();
        for(var enchantment:set.keySet())
            names.add(net.minecraft.world.item.enchantment.Enchantment.getFullname(enchantment,set.getLevel(enchantment)).getString());
    }

    private String gauge(int index,float value,String line) {
        bars[index]=Math.clamp(Math.round(74*value),0,74);
        return line;
    }

    void draw(GuiGraphicsExtractor g,Minecraft mc,int slot,int x,int y,String line,long now) {
        int id=HudCatalog.entry(slot).number();
        int bg=HudLayout.background(), ink=HudLayout.ink();
        if (id==71 || id==72) {
            (id==71?keyboard:custom).draw(g,mc,x,y,HudLayout.WIDTH[slot]);
        } else if (id==163 || id==198 || id==219 || id==240) {
            pictures.get(id).draw(g,x,y,HudLayout.WIDTH[slot],HudLayout.HEIGHT[slot]);
        } else if (id==216 && Performance.pressure()<2) {
            net.minecraft.client.gui.screens.inventory.InventoryScreen.extractEntityInInventoryFollowsMouse(
                g,x,y,x+44,y+74,32,.0625f,x+22,y+34,mc.player);
        } else if (id==239 || id==216) {
            if (id==216) { x+=10; y+=25; }
            var skin=mc.player.getSkin().body().texturePath();
            var pipe=net.minecraft.client.renderer.RenderPipelines.GUI_TEXTURED;
            g.blit(pipe,skin,x,y,8f,8f,24,24,8,8,64,64,0xffffffff);
            g.blit(pipe,skin,x,y,40f,8f,24,24,8,8,64,64,0xffffffff);
        } else if (id==99 || id==100) {
            (id==99?near:far).draw(g,x,y);
        } else if (id==221 && HudLayout.motion()) {
            float t=Math.clamp((now-flash)/180000000f,0f,1f);
            g.pose().pushMatrix().translate(0,5*(1-t)*(1-t));
            try { HudLine.draw(g,mc.font,line,x,y,slot); } finally { g.pose().popMatrix(); }
        } else if (id==199 || id>=226 && id<=229) {
            if (bg!=0) StudioPaint.box(g,x,y,148,14,bg,false);
            HudLine.measure(mc.font,line,slot);
            HudLine.paint(g,mc.font,line,slot,x+5,y+3,ink,bg==0);
            StudioPaint.box(g,x+68,y+5,74,4,0x55FFFFFF,false);
            int filled=id==199 ? Math.clamp(MusicSession.progress()*74/100,0,74) : bars[id-226];
            if (filled>0) StudioPaint.box(g,x+68,y+5,filled,4,ink,false);
        } else if (id==17 || id==79) {
            if (bg!=0) StudioPaint.card(g,x,y,148,34,bg);
            for (int j=0;j<30;j++) {
                int h=id==17 ? HudSignals.graph[Math.floorMod(HudSignals.cursor+j,30)] : accel[Math.floorMod(cursor+j,30)];
                int base=y+(id==17?29:17), left=x+14+j*4;
                if (h!=0) g.fill(left,base-Math.max(0,h),left+3,base-Math.min(0,h),h<0?0xffff9677:ink);
            }
        } else if (id==69 || id==70) {
            if (bg!=0) StudioPaint.card(g,x,y,148,34,bg);
            g.fill(x+73,y+16,x+75,y+18,0x88FFFFFF);
            for (int j=id==69?19:0;j<20;j++) {
                int k=Math.floorMod(cursor+j,20);
                int a=x+72+trailX[k],b=y+15+trailY[k];
                StudioPaint.box(g,a,b,4,4,(ink&0xffffff)|((65+10*j)<<24),false);
            }
        } else HudLine.draw(g,mc.font,line,x,y,slot);
    }
}
