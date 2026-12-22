package com.blossom.client.modules;

import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.item.ItemEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.network.protocol.game.ClientboundDamageEventPacket;
import net.minecraft.network.protocol.game.ClientboundEntityEventPacket;
import net.minecraft.network.protocol.game.ClientboundTakeItemEntityPacket;
import static com.blossom.client.modules.HudSignals.on;

/** Counts observations attributed to this client. Never infer a kill from a missing entity. */
public final class CombatReadings {
    private static int pops, kills, streak, attempts, hits, lastTarget=-1, pickupCount;
    private static long confirmed, swung, attacked, taken, deathTime, jump;
    private static long droppedAt, victimAt;
    private static int blocks, placed, victim = -1;
    private static float victimHealth, dealt;
    private static final float[] recent = new float[5];
    private static final long[] seconds = new long[5];
    private static boolean stackDrop;
    public static void dropped(boolean all) { if(on(146)){droppedAt=System.nanoTime();stackDrop=all;} }
    public static void mined() { if(on(158)) blocks++; }
    public static void placed() { if(on(159)) placed++; }
    private static double direction;
    private static String picked;
    private static boolean countHits() { return on(42)||on(48)||on(62); }
    private static boolean countKills() { return on(48)||on(49)||on(51)||on(52); }
    private static boolean local(Minecraft mc) {
        return mc.isSameThread() && mc.player!=null && mc.level!=null;
    }
    public static void swing() {
        if (!countHits()) return;
        attempts++;
        swung=System.nanoTime();
    }
    public static void damage(ClientboundDamageEventPacket pkt) {
        Minecraft mc=Minecraft.getInstance();
        if (!local(mc)) return;
        var p=mc.player;
        long now=System.nanoTime();
        if (pkt.entityId()==p.getId()) {
            var enemy=mc.level.getEntity(pkt.sourceCauseId());
            if(enemy!=null && enemy!=p && (on(38)||on(47))) {
                direction=Math.toDegrees(Math.atan2(-(enemy.getX()-p.getX()),enemy.getZ()-p.getZ()));
                attacked=now;
            }
        } else if (pkt.sourceCauseId()==p.getId() && (countHits()||countKills()||on(40)||on(41))) {
            if ((on(40)||on(41)) && mc.level.getEntity(pkt.entityId()) instanceof LivingEntity entity) {
                victim=entity.getId();
                victimHealth=entity.getHealth()+entity.getAbsorptionAmount();
                victimAt=now;
            }
            if (swung!=0 && now-swung<800000000L) { hits++; swung=0; }
            confirmed=now;
            if(mc.level.getEntity(pkt.entityId()) instanceof Player) {
                lastTarget=pkt.entityId();
                deathTime=now;
            }
        }
    }
    public static void updated(int id) {
        if (id!=victim) return;
        var mc=Minecraft.getInstance();
        long now=System.nanoTime();
        if (!local(mc) || now-victimAt>750000000L) return;
        if (mc.level.getEntity(id) instanceof LivingEntity e) {
            float delta=victimHealth-e.getHealth()-e.getAbsorptionAmount();
            if(delta<=0)return;
            victim=-1;
            dealt+=delta;
            long time=now/1000000000L;
            int k=Math.floorMod(time,5);
            recent[k]=(seconds[k]==time?recent[k]:0)+delta;
            seconds[k]=time;
        }
    }
    private static float dps(long now) {
        float total=0;
        for(int i=0;i<5;i++) if(now/1000000000L-seconds[i]<5)total+=recent[i];
        return Math.round(total*2)/10f;
    }
    public static void event(ClientboundEntityEventPacket pkt) {
        Minecraft mc=Minecraft.getInstance();
        if (!local(mc)) return;
        if(pkt.getEventId()==35 && on(37) && pkt.getEntity(mc.level)==mc.player) pops++;
        if(pkt.getEventId()==3 && countKills()) {
            var entity=pkt.getEntity(mc.level);
            if(entity==mc.player) streak=0;
            else if(entity instanceof Player && entity.getId()==lastTarget && System.nanoTime()-deathTime<500000000L) {
                kills++; streak++; lastTarget=-1;
            }
        }
    }
    public static void pickup(ClientboundTakeItemEntityPacket pkt) {
        Minecraft mc=Minecraft.getInstance();
        if(!local(mc)||!on(145)||pkt.getPlayerId()!=mc.player.getId()) return;
        if(mc.level.getEntity(pkt.getItemId()) instanceof ItemEntity item) {
            picked=item.getItem().getHoverName().getString();
            pickupCount=pkt.getAmount();
            taken=System.nanoTime();
        }
    }
    static void jumped(long now) { if(attacked!=0 && now-attacked<1000000000L) jump=now; }
    static String line(int id,long now,float yaw,int deaths) {
        return switch(id) {
            case 37 -> "Totem pops  "+pops;
            case 38 -> attacked!=0 && now-attacked<2000000000L ?
                "Hit from  "+new String[]{"front","front right","right","back right","behind","back left","left","front left"}
                [Math.floorMod(Math.round((direction-yaw)/45),8)] : null;
            case 40 -> "Est. damage  "+Math.round(dealt*10)/10f;
            case 41 -> "Est. DPS  "+dps(now);
            case 146 -> droppedAt!=0 && now-droppedAt<2000000000L ? stackDrop?"Stack dropped":"Item dropped":null;
            case 158 -> "Mined  "+blocks;
            case 159 -> "Placed  "+placed;
            case 42 -> "Click hits  "+(attempts==0?"--":Math.round(100.0*hits/attempts)+"%");
            case 47 -> jump>attacked && now-jump<2000000000L ? "Jump  +"+(jump-attacked)/1000000+" ms" : null;
            case 48 -> "PvP  ~"+kills+" K  "+deaths+" D  "+hits+" hits";
            case 49 -> "Est. kills  "+kills;
            case 51 -> "Est. streak  "+streak;
            case 52 -> "Est. K/D  "+Math.round(100.0*kills/Math.max(1,deaths))/100.0;
            case 62 -> confirmed!=0 && now-confirmed<550000000L?"Hit confirmed":null;
            case 145 -> picked!=null && now-taken<3000000000L?"+"+pickupCount+" "+picked:null;
            default -> null;
        };
    }
    static void reset() {
        pops=kills=streak=attempts=hits=pickupCount=0;
        lastTarget=-1;
        confirmed=swung=attacked=taken=deathTime=jump=0;
        picked=null;
        victim=-1; droppedAt=0; blocks=placed=0; dealt=0;
        java.util.Arrays.fill(recent,0);
    }
}
