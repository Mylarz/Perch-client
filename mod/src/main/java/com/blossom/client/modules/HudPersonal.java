package com.blossom.client.modules;

import java.nio.file.*;
import java.util.*;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;

final class HudPersonal {
    private static final Path CONFIG=FabricLoader.getInstance().getConfigDir();
    static String message() { return read("perch-text.txt","Set config/perch-text.txt",80); }
    static String layout() {
        String fallback="W / A S D / LMB Space RMB";
        String value=read("perch-keys.txt",fallback,160);
        return value.split("/",4).length>3 ? fallback : value;
    }
    static String[] friends() {
        return Arrays.stream(read("perch-friends.txt","",1024).split("[ ,]+"))
            .filter(name->name.matches("[A-Za-z0-9_]{1,16}")).distinct().limit(64).toArray(String[]::new);
    }
    static String online(Minecraft mc,String[] friends) {
        if(friends.length==0)return "Set config/perch-friends.txt";
        if(mc.getConnection()==null)return null;
        int n=0;
        for(var name:friends)if(mc.getConnection().getPlayerInfo(name)!=null)n++;
        return "Friends here  "+n+" / "+friends.length;
    }
    static boolean usingShaders(){
        if(!FabricLoader.getInstance().isModLoaded("iris"))return false;
        try{
            Class<?> type=Class.forName("net.irisshaders.iris.api.v0.IrisApi");
            return Boolean.TRUE.equals(type.getMethod("isShaderPackInUse").invoke(type.getMethod("getInstance").invoke(null)));
        }catch(ReflectiveOperationException | LinkageError | RuntimeException ignored){return false;}
    }
    static String shaders() {
        if (!FabricLoader.getInstance().isModLoaded("iris")) return null;
        try {
            Object api=Class.forName("net.irisshaders.iris.api.v0.IrisApi").getMethod("getInstance").invoke(null);
            if(!Boolean.TRUE.equals(api.getClass().getMethod("isShaderPackInUse").invoke(api)))return "Shaders off";
        }catch(ReflectiveOperationException | LinkageError | RuntimeException e){return null;}
        Properties properties=new Properties();
        Path file=CONFIG.resolve("iris.properties");
        try {
            if(Files.isRegularFile(file,LinkOption.NOFOLLOW_LINKS) && Files.size(file)<16384)
                try(var in=Files.newInputStream(file)){properties.load(in);}
        }catch(Exception ignored){}
        return properties.getProperty("shaderPack","Shaders on");
    }
    static String read(String name,String fallback,int max) {
        Path file=CONFIG.resolve(name);
        try {
            if (Files.isRegularFile(file,LinkOption.NOFOLLOW_LINKS) && Files.size(file)<=4096) {
                try (var reader = Files.newBufferedReader(file)) {
                    String line = reader.readLine();
                    if (line != null && !line.isBlank()) return line.substring(0,Math.min(max,line.length()));
                }
            }
        } catch (java.io.IOException ignored) {}
        return fallback;
    }
}
