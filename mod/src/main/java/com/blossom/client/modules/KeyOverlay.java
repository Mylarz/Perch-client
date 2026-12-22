package com.blossom.client.modules;

import com.blossom.client.GameGui;
import com.blossom.client.HudLayout;
import com.blossom.client.gui.StudioPaint;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import org.lwjgl.glfw.GLFW;
import java.util.ArrayList;
import java.util.List;

/** Only the current visual state, never collect text events or save key presses. */
final class KeyOverlay {
    private record Key(String label,int code,int x,int y,int width) {}
    private final List<Key> keys=new ArrayList<>();
    private boolean[] down;
    private boolean visible;
    private int width;
    KeyOverlay(String layout) {
        String[] rows=layout.split("/");
        for(int r=0;r<rows.length;r++) {
            int x=0;
            for(String label:rows[r].split(" ")) {
                if(label.isEmpty()) continue;
                int code=code(label);
                if(code<0)continue;
                int span=label.length()==1?11:Math.max(14,label.length()*5+5);
                if (x+span>212) break;
                keys.add(new Key(label,code,x,12*r,span-1));
                x+=span;
            }
            width=Math.max(width,x);
        }
        down=new boolean[keys.size()];
    }
    private static int code(String name) {
        if(name.matches("[A-Z0-9]"))return name.charAt(0);
        if(name.matches("F([1-9]|1[012])"))return 289+Integer.parseInt(name.substring(1));
        return switch(name){
            case "Esc" -> 256; case "Enter" -> 257; case "Tab" -> 258; case "Back" -> 259;
            case "Space" -> 32; case "Shift" -> 340; case "Ctrl" -> 341; case "Alt" -> 342;
            case "Left" -> 263; case "Right" -> 262; case "Up" -> 265; case "Down" -> 264;
            case "Caps" -> 280; case "RAlt" -> 346; case "RCtrl" -> 345; case "RShift" -> 344;
            case "LMB" -> 0; case "RMB" -> 1;
            case "-" -> 45; case "=" -> 61; case "," -> 44; case "." -> 46;
            case "[" -> 91; case "]" -> 93; case ";" -> 59; case "'" -> 39;
            case "Slash" -> 47; case "Del" -> 261; case "Home" -> 268; case "End" -> 269;
            default -> -1;
        };
    }
    static KeyOverlay full() {
        return new KeyOverlay("Esc F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12/1 2 3 4 5 6 7 8 9 0 - = Back/Tab Q W E R T Y U I O P [ ]/Caps A S D F G H J K L ; ' Enter/Shift Z X C V B N M , . Slash RShift/Ctrl Alt Space RAlt RCtrl Left Up Down Right");
    }
    void sample(Minecraft mc) {
        visible=GameGui.screen(mc)==null && mc.isWindowActive();
        if(!visible){ java.util.Arrays.fill(down,false);return; }
        long handle=mc.getWindow().handle();
        for(int i=0;i<keys.size();i++) {
            int code=keys.get(i).code;
            down[i]=(code<2?GLFW.glfwGetMouseButton(handle,code):GLFW.glfwGetKey(handle,code))==GLFW.GLFW_PRESS;
        }
    }
    void draw(GuiGraphicsExtractor g,Minecraft mc,int x,int y,int space) {
        if(!visible || GameGui.screen(mc)!=null || !mc.isWindowActive())return;
        float scale=Math.min(1,space/(float)Math.max(1,width));
        g.pose().pushMatrix().translate(x,y).scale(scale,scale);
        try {
            for(int i=0;i<keys.size();i++) {
                Key key=keys.get(i);
                int color=down[i]?HudLayout.ink():HudLayout.background();
                if(color!=0)StudioPaint.box(g,key.x,key.y,key.width,11,color,false);
                StudioPaint.text(g,mc.font,key.label,key.x+key.width/2,key.y+5,key.width-2,
                    down[i]?0xff16161c:HudLayout.ink());
            }
        }finally{g.pose().popMatrix();}
    }
}
