package com.blossom.client.modules;

import com.blossom.client.mixin.FoodAccess;
import net.minecraft.client.Minecraft;
import net.minecraft.world.level.levelgen.WorldgenRandom;
import static com.blossom.client.modules.HudSignals.on;

/** Sample integrated server state on its own thread, never query an unloaded chunk. */
final class LocalWorld {
    private volatile boolean pending;
    private volatile int generation;
    private volatile String difficulty, slime, exhaustion, uptime;
    void reset() {
        generation++;
        difficulty=slime=exhaustion=uptime=null;
    }
    void sample(Minecraft mc) {
        var server=mc.getSingleplayerServer();
        if(server==null || pending)return;
        var dim=mc.level.dimension();
        var pos=mc.player.blockPosition();
        var id=mc.player.getUUID();
        int request=generation;
        boolean d=on(115), s=on(119), e=on(152), t=on(167);
        pending=true;
        server.execute(()->{
            try {
                var world=server.getLevel(dim);
                if(world==null || request!=generation || !world.hasChunkAt(pos))return;
                var player=server.getPlayerList().getPlayer(id);
                String local=d?"Local difficulty  "+Math.round(world.getCurrentDifficultyAt(pos).getEffectiveDifficulty()*100)/100f:null;
                String chunks=s && dim==net.minecraft.world.level.Level.OVERWORLD ?
                    WorldgenRandom.seedSlimeChunk(pos.getX()>>4,pos.getZ()>>4,world.getSeed(),987234911L).nextInt(10)==0?
                    "Slime chunk":"Normal chunk":null;
                String food=e && player!=null && (Object)player.getFoodData() instanceof FoodAccess access?
                    "Exhaustion  "+Math.round(access.perchExhaustion()*100)/100f:null;
                String time=t?"Server  "+LibraryHud.duration(server.getTickCount()/20):null;
                if(request==generation) { difficulty=local;slime=chunks;exhaustion=food;uptime=time; }
            } finally {pending=false;}
        });
    }
    String line(int id) {
        return switch(id){case 115->difficulty;case 119->slime;case 152->exhaustion;default->uptime;};
    }
}
