package com.blossom.client;

import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.systems.RenderSystem;
import net.minecraft.client.renderer.texture.*;
import net.minecraft.resources.Identifier;
import net.minecraft.server.packs.resources.ResourceManager;

/** Reloads read a synchronized CPU copy. The texture manager owns the GPU allocation. */
public final class PerchTexture extends TextureProvider2d {
    private final int width, height;
    private final byte[] rgba;
    private TextureManager manager;
    private Identifier id;

    public PerchTexture(java.util.function.Supplier<String> label, NativeImage image) {
        try (image) {
            width = image.getWidth();
            height = image.getHeight();
            rgba = new byte[width*height*4];
            image.getPixelBytes().get(rgba);
        }
    }

    public void register(TextureManager manager, Identifier id) {
        this.manager = manager;
        this.id = id;
        manager.registerProvider(id,this);
    }

    @Override public synchronized TextureContents prepareState(ResourceManager resources, Identifier name) {
        var image = new NativeImage(width,height,false);
        image.getPixelBytes().put(rgba);
        return new TextureContents(image,null);
    }

    private NativeImage staging;
    public NativeImage buffer() {
        if (staging == null) staging = new NativeImage(width,height,false);
        return staging;
    }

    public void closeBuffer() {
        if (staging != null) staging.close();
        staging = null;
    }

    public synchronized void update(NativeImage image) {
        if (image == staging) {
            image.getPixelBytes().get(rgba);
            if (manager.getTexture(id) instanceof TextureResources texture) {
                image.writeToGpuTexture(RenderSystem.getDevice().createCommandEncoder(),texture.texture());
            }
        }
    }
}
