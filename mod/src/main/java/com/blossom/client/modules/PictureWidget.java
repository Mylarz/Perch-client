package com.blossom.client.modules;

import com.mojang.blaze3d.platform.NativeImage;
import java.io.*;
import java.nio.file.*;
import java.util.concurrent.CompletableFuture;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;

/** Bounded asynchronous thumbnails. GPU operations remain on the client thread. */
final class PictureWidget {
    private record Pixels(int width,int height,int[] argb) {}
    private record Result(String key,Pixels pixels) {}
    private final Identifier texture;
    private final int id;
    private String previous;
    private CompletableFuture<Result> work;
    private long shown, next;
    private int w,h;

    PictureWidget(int id) {
        this.id=id;
        texture=Identifier.fromNamespaceAndPath("perch","local_image_"+id);
    }

    private static Pixels decode(byte[] input) throws IOException {
        if(input==null || input.length<8 || input.length>16777216) return null;
        try(var stream=new MemoryCacheImageInputStream(new ByteArrayInputStream(input))) {
            var readers=ImageIO.getImageReaders(stream);
            if(!readers.hasNext())return null;
            var reader=readers.next();
            try {
                reader.setInput(stream,true,true);
                int width=reader.getWidth(0),height=reader.getHeight(0);
                if(width<=0 || height<=0 || (long)width*height>16777216 || width>8192 || height>8192)return null;
                var args=reader.getDefaultReadParam();
                int step=Math.max(1,(Math.max(width,height)+255)/256);
                args.setSourceSubsampling(step,step,0,0);
                var img=reader.read(0,args);
                int a=img.getWidth(), b=img.getHeight();
                return new Pixels(a,b,img.getRGB(0,0,a,b,null,0,a));
            } finally { reader.dispose(); }
        }
    }

    private static Result load(int number,Path location,byte[] bytes,String old) {
        try {
            String key;
            if(bytes!=null) {
                key=Integer.toString(java.util.Arrays.hashCode(bytes));
                if(key.equals(old)) return null;
            } else {
                if(number==240) {
                    if(!Files.isDirectory(location,LinkOption.NOFOLLOW_LINKS))return new Result("",null);
                    Path latest=null;
                    try(var entries=Files.newDirectoryStream(location,"*.png")){
                        for(var path:entries)
                            if(latest==null || path.compareTo(latest)>0)latest=path;
                    }
                    location=latest;
                }
                if(location==null || !Files.isRegularFile(location,LinkOption.NOFOLLOW_LINKS) ||
                    Files.size(location)>16777216)return new Result("",null);
                key=location+"@"+Files.getLastModifiedTime(location);
                if(key.equals(old))return null;
                if(number==240 && old==null)return new Result(key,null);
                try(var in=Files.newInputStream(location,LinkOption.NOFOLLOW_LINKS)){bytes=in.readNBytes(16777217);}
            }
            return new Result(key,decode(bytes));
        } catch(IOException|RuntimeException e){return null;}
    }
    boolean sample(Minecraft mc,long now,byte[] input) {
        if ((id==163 || id==198) && input==null) { release(mc); return false; }
        if(work!=null && work.isDone()) {
            var result=work.getNow(null);
            work=null;
            if(result!=null) {
                release(mc);
                previous=result.key;
                if(result.pixels!=null) {
                    Pixels p=result.pixels;
                    w=p.width; h=p.height;
                    NativeImage image=new NativeImage(w,h,false);
                    for(int i=0;i<p.argb.length;i++) image.setPixel(i%w,i/w,p.argb[i]);
                    mc.getTextureManager().register(texture,new DynamicTexture(()->"Perch HUD",image));
                    shown=now;
                }
            }
        }
        if (work==null && (next==0 || now>=next)) {
            next=now+2000000000L;
            Path path=id==240?mc.gameDirectory.toPath().resolve("screenshots"):
                FabricLoader.getInstance().getConfigDir().resolve("perch-image.png");
            String old=previous;
            work=CompletableFuture.supplyAsync(()->load(id,path,input,old)).exceptionally(error->null);
        }
        return w>0 && (id!=240 || now-shown<6000000000L);
    }
    void draw(GuiGraphicsExtractor g,int x,int y,int width,int height) {
        if(w==0)return;
        float ratio=Math.min(width/(float)w,height/(float)h);
        int a=Math.max(1,Math.round(w*ratio)), b=Math.max(1,Math.round(h*ratio));
        g.blit(RenderPipelines.GUI_TEXTURED,texture,x+(width-a)/2,y+(height-b)/2,0f,0f,a,b,w,h,w,h,0xffffffff);
    }
    void release(Minecraft mc) {
        if(w>0)mc.getTextureManager().release(texture);
        w=h=0; work=null; previous=null; next=0;
    }
}
