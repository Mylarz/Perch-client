package com.blossom.client;

import net.minecraft.client.Minecraft;
import static org.lwjgl.sdl.SDLMouse.*;
import com.mojang.blaze3d.platform.InputConstants;

/** Keep saved overlay codes stable across the GLFW to SDL transition. */
public final class SdlInput {
    private SdlInput() {}
    public static int refresh(Minecraft mc) {
        var monitor = mc.getWindow().findBestMonitor();
        return monitor == null ? 0 : Math.round(monitor.currentMode().getRefreshRate());
    }
    public static int character(int scan) {
        if (scan >= 4 && scan <= 29) return scan - 4 + 'A';
        if (scan >= 30 && scan <= 38) return scan - 30 + '1';
        return switch (scan) { case 39 -> '0'; case 44 -> ' '; case 42 -> 259; default -> -1; };
    }
    public static boolean down(Minecraft mc, int key) {
        if (key == 0 || key == 1) return (nSDL_GetMouseState(0,0) & (key==0 ? SDL_BUTTON_LMASK : SDL_BUTTON_RMASK)) != 0;
        int scan = scan(key);
        return scan > 0 && InputConstants.isKeyDown(scan);
    }
    static int scan(int key) {
        if (key >= 'A' && key <= 'Z') return key - 'A' + 4;
        if (key >= '1' && key <= '9') return key - '1' + 30;
        if (key >= 290 && key <= 301) return key - 290 + 58;
        return switch (key) {
            case '0' -> 39; case 257 -> 40; case 256 -> 41; case 259 -> 42;
            case 258 -> 43; case ' ' -> 44; case '-' -> 45; case '=' -> 46;
            case '[' -> 47; case ']' -> 48; case ';' -> 51; case 39 -> 52;
            case ',' -> 54; case '.' -> 55; case '/' -> 56; case 280 -> 57;
            case 268 -> 74; case 261 -> 76; case 269 -> 77; case 262 -> 79;
            case 263 -> 80; case 264 -> 81; case 265 -> 82; case 341 -> 224;
            case 340 -> 225; case 342 -> 226; case 345 -> 228; case 344 -> 229;
            case 346 -> 230; default -> -1;
        };
    }
}
