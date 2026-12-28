package com.blossom.client.modules;

import net.minecraft.client.Minecraft;
import net.minecraft.world.level.storage.LevelResource;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

final class WorldScope {
    static String id(Minecraft mc) {
        var local=mc.getSingleplayerServer();
        var server=mc.getCurrentServer();
        if(mc.level==null || (local==null && server==null)) return null;
        String key=local!=null?"world/"+local.getWorldPath(LevelResource.ROOT).toAbsolutePath().normalize()
            :"server/"+server.ip.toLowerCase(java.util.Locale.ROOT);
        return token(key);
    }
    static String token(String key) {
        return UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8)).toString();
    }
}
