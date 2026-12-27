package com.blossom.client.modules;

import com.blossom.client.*;
import com.blossom.client.gui.StudioPaint;
import java.nio.file.*;
import java.util.*;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.core.BlockPos;
import net.minecraft.world.level.levelgen.Heightmap;

public final class Navigation {
    private static final Path FILE = FabricLoader.getInstance().getConfigDir().resolve("perch-waypoints.properties");
    private record Point(String name, String dimension, int x, int y, int z) {
        boolean inside(int a,int b,int c,String world) {
            return world.equals(dimension) && Math.abs(a-x)<=1 && Math.abs(b-y)<=2 && Math.abs(c-z)<=1;
        }
    }
    private static final Point[] points = new Point[8];
    private static int selected;
    private static Point here, start, end;
    private static long began, result;
    private static boolean armed;
    private static String status = "Load saved points";
    public static String label() { return "Slot "+(selected+1)+" / "+(points[selected]==null?"Empty":points[selected].name); }
    public static String status() { return status; }
    public static void next() { selected=(selected+1)%points.length; }
    private static void enable(int number) {
        int i=HudCatalog.slot(number);
        if (!HudLayout.enabled(i)) HudLayout.toggle(i);
    }
    private static boolean confirm;
    public static void mark() {
        confirm=false;
        if (here==null) return;
        points[selected]=new Point("Point "+(selected+1),here.dimension,here.x,here.y,here.z);
        enable(98);
        status="Marked. Save to keep";
    }
    public static void remove() { points[selected]=null; status="Cleared local slot"; }
    public static void gate(boolean first) {
        if (here==null) return;
        if (first) start=here; else end=here;
        armed=false; began=result=0;
        enable(86);
        status=first?"Start set":"Finish set";
    }
    public static void save() {
        if (Files.exists(FILE) && !confirm) { confirm=true; status="Press Save again to replace slots"; return; }
        confirm=false;
        Properties data=new Properties();
        for(int i=0;i<points.length;i++) {
            var p=points[i];
            if(p!=null) data.setProperty("point."+(i+1),p.name+","+p.dimension+","+p.x+","+p.y+","+p.z);
        }
        try {
            Files.createDirectories(FILE.getParent());
            Path tmp=Files.createTempFile(FILE.getParent(),"waypoints-",".tmp");
            try {
                try(var out=Files.newBufferedWriter(tmp)){data.store(out,"name,dimension,x,y,z");}
                Files.move(tmp,FILE,StandardCopyOption.REPLACE_EXISTING);
                status="Saved 8 slots";
            } finally { Files.deleteIfExists(tmp); }
        } catch(java.io.IOException e){status="Save failed";}
    }
    public static void load() {
        confirm=false;
        try {
            if(!Files.isRegularFile(FILE,LinkOption.NOFOLLOW_LINKS)||Files.size(FILE)>8192) {status="Check waypoint file";return;}
            Properties data=new Properties();
            try(var in=Files.newBufferedReader(FILE)){data.load(in);}
            Point[] replacement=new Point[8];
            for(int i=0;i<8;i++){
                String value=data.getProperty("point."+(i+1));
                if(value==null)continue;
                String[] fields=value.split(",",-1);
                if(fields.length!=5 || !fields[0].matches("[\\p{L}0-9 _.-]{1,24}") ||
                    !fields[1].matches("[a-z0-9_.:/-]{1,96}")) throw new IllegalArgumentException();
                int x=Integer.parseInt(fields[2]), y=Integer.parseInt(fields[3]), z=Integer.parseInt(fields[4]);
                if(Math.abs((long)x)>30000000 || Math.abs((long)z)>30000000 || Math.abs((long)y)>4096)
                    throw new IllegalArgumentException();
                replacement[i]=new Point(fields[0],fields[1],x,y,z);
            }
            System.arraycopy(replacement,0,points,0,8);
            status="Loaded 8 slots";
        }catch(java.io.IOException|IllegalArgumentException e){status="Invalid waypoint file";}
    }

    static void update(Minecraft mc,long now) {
        var p=mc.player;
        int x=p.getBlockX(),y=p.getBlockY(),z=p.getBlockZ();
        String key=mc.level.dimension().identifier().toString();
        if(here==null || here.x!=x || here.y!=y || here.z!=z || !here.dimension.equals(key))
            here=new Point("",key,x,y,z);
        if (!HudSignals.on(86) || start==null || end==null) return;
        boolean inside=start.inside(x,y,z,key);
        if (inside) {armed=true; began=result=0;}
        else if(armed) {armed=false; began=now;}
        if(began!=0 && end.inside(x,y,z,key)) {result=now-began; began=0;}
    }
    static void clear() {
        confirm=false; here=start=end=null; began=result=0; armed=false;
        Arrays.fill(points,null); status="Load saved points";
    }
    static String course(long now) {
        if (start==null || end==null) return "Set course in Library";
        if (armed) return "Leave start to run";
        if (began==0 && result==0) return "Return to start";
        return (began!=0?"Run  ":"Finish  ")+Math.round((began!=0?now-began:result)/10000000.0)/100.0+"s";
    }
    static String waypoint() {
        Point p=points[selected];
        if (p==null || here==null) return "Select point in Library";
        if (!here.dimension.equals(p.dimension)) return p.name+" / "+p.dimension;
        int dx=p.x-here.x,dz=p.z-here.z;
        return p.name+"  "+Math.round(Math.hypot(dx,dz))+"m "+SessionTools.heading(Math.toDegrees(Math.atan2(-dx,dz)))+" Y"+p.y;
    }

    /** North-up surface sampler. Only query loaded columns. Never scan an entire region per frame. */
    static final class MapTile {
        private static final int SIDE = MapSurface.SIDE;
        private final MapSurface surface = new MapSurface();
        private final BlockPos.MutableBlockPos pos = new BlockPos.MutableBlockPos();
        private final int scale;
        private int centerX, centerZ;
        private final Identifier key;
        private DynamicTexture texture;
        private long uploaded = -1;
        private boolean fallback;
        private Object dimension;

        MapTile(int scale) {
            this.scale = scale;
            key = Identifier.fromNamespaceAndPath("perch","surface_"+scale);
        }

        void close(Minecraft mc) {
            if (texture != null) mc.getTextureManager().release(key);
            texture = null;
            uploaded = -1;
        }

        private void upload(Minecraft mc) {
            if (fallback || uploaded == surface.revision()) return;
            try {
                NativeImage image = texture == null ? new NativeImage(SIDE,SIDE,false) : texture.getPixels();
                for (int i=0;i<MapSurface.CELLS;i++) image.setPixel(i%SIDE,i/SIDE,surface.pixel(i));
                if (texture == null) {
                    texture = new DynamicTexture(()->"Perch map", image);
                    mc.getTextureManager().register(key, texture);
                } else texture.upload();
                uploaded = surface.revision();
            } catch (RuntimeException error) {
                fallback = true;
                close(mc);
                com.blossom.client.BlossomClient.LOGGER.warn("Using rectangle map renderer",error);
            }
        }

        void chunk(int x,int z) {
            if (dimension!=null) surface.chunk(x,z,centerX,centerZ,scale);
        }

        void sample(Minecraft mc) {
            int x = Math.floorDiv(mc.player.getBlockX(), scale);
            int z = Math.floorDiv(mc.player.getBlockZ(), scale);
            int dx = x - centerX, dz = z - centerZ;
            if (dimension != mc.level.dimension() || Math.abs(dx) >= 4 || Math.abs(dz) >= 4) {
                if (dimension != mc.level.dimension()) surface.clear();
                else surface.shift(dx, dz);
                dimension = mc.level.dimension();
                centerX = x;
                centerZ = z;
            }
            int budget = Math.min(HudLayout.eco() ? 8 : 16, 16 - 4 * Performance.pressure());
            if (!surface.refreshing()) budget = Math.max(2,budget / 2);
            for (int i = 0; i < budget; i++) {
                int k = surface.next();
                int a = (centerX + k % SIDE - SIDE / 2) * scale;
                int b = (centerZ + k / SIDE - SIDE / 2) * scale;
                if (!mc.level.hasChunkAt(pos.set(a, 0, b))) continue;
                int h = mc.level.getHeight(Heightmap.Types.WORLD_SURFACE, a, b) - 1;
                if (h < mc.level.getMinY()) {
                    surface.set(k, 0);
                    continue;
                }
                pos.set(a, h, b);
                surface.set(k, 0xff000000 | mc.level.getBlockState(pos).getMapColor(mc.level, pos).col);
            }
            upload(mc);
            if (fallback) surface.prepare();
        }

        void draw(GuiGraphicsExtractor g, int x, int y) {
            int background = HudLayout.background();
            if (background != 0) StudioPaint.card(g, x, y, 80, 80, background);
            if (texture != null) {
                g.blit(RenderPipelines.GUI_TEXTURED,key,x+4,y+4,0f,0f,72,72,SIDE,SIDE,SIDE,SIDE,0xffffffff);
            } else for (int i = 0; i < surface.count(); i++) {
                g.fill(x + 4 + surface.left(i), y + 4 + surface.top(i),
                    x + 4 + surface.right(i), y + 4 + surface.bottom(i), surface.color(i));
            }
            if(here!=null){
                int a=x+41+(Math.floorDiv(here.x,scale)-centerX)*3;
                int b=y+41+(Math.floorDiv(here.z,scale)-centerZ)*3;
                g.fill(a-2,b-2,a+3,b+3,0xff121217);
                g.fill(a-1,b-1,a+2,b+2,HudLayout.ink());
            }
        }
    }
}
