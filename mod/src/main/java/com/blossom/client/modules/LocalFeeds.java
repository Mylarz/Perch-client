package com.blossom.client.modules;

import java.nio.file.*;
import java.util.concurrent.CompletableFuture;
import java.util.*;
import net.fabricmc.loader.api.FabricLoader;

/** One-way local display values. Never read credentials or load executable content. */
final class LocalFeeds {
    private Path root;
    private CompletableFuture<Map<Integer,String>> pending;
    private Map<Integer,String> current=Map.of();
    private int[] ids=new int[0];

    void configure(int[] active) {
        ids=Arrays.stream(active).filter(id->id>=202 && id<=212).toArray();
        pending=null;
        current=Map.of();
    }
    void poll() {
        if(ids.length==0)return;
        if(pending!=null) {
            if(!pending.isDone())return;
            current=pending.getNow(Map.of());
        }
        if (root == null) root = FabricLoader.getInstance().getConfigDir().resolve("perch-feeds");
        int[] requested=ids;
        pending=CompletableFuture.supplyAsync(()->read(root,requested)).exceptionally(error->Map.of());
    }
    String line(int id){return current.get(id);}
    static Map<Integer,String> read(Path root,int[] requested) {
        Map<Integer,String> result=new HashMap<>();
        if(!Files.isDirectory(root,LinkOption.NOFOLLOW_LINKS))return result;
        for(int id:requested) {
            Path path=root.resolve(id+".txt");
            try {
                if(!Files.isRegularFile(path,LinkOption.NOFOLLOW_LINKS))continue;
                long age=System.currentTimeMillis()-Files.getLastModifiedTime(path).toMillis();
                long lifetime=id>=210?8000:id>=206?120000:30000;
                if(age< -5000||age>lifetime||Files.size(path)>512)continue;
                try(var in=Files.newInputStream(path,LinkOption.NOFOLLOW_LINKS)) {
                    String value=new String(in.readNBytes(512),java.nio.charset.StandardCharsets.UTF_8)
                        .replaceAll("[\\p{Cntrl}\\p{Cf}§]"," ").strip();
                    if(!value.isEmpty())result.put(id,value.substring(0,Math.min(80,value.length())));
                }
            }catch(java.io.IOException ignored){}
        }
        return result;
    }
}
