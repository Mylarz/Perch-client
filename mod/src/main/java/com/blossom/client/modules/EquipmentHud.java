package com.blossom.client.modules;

import com.blossom.client.HudLayout;
import com.blossom.client.gui.StudioPaint;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.entity.EquipmentSlot;
import java.util.Arrays;

/** Prepare only occupied slots at the requested cadence. The extractor itself is frame-local. */
final class EquipmentHud {
    private static final EquipmentSlot[] SLOTS = {
        EquipmentSlot.MAINHAND, EquipmentSlot.HEAD, EquipmentSlot.CHEST,
        EquipmentSlot.LEGS, EquipmentSlot.FEET, EquipmentSlot.OFFHAND
    };
    private final ItemStack[] items = new ItemStack[27];
    private final int[] dx = new int[27], dy = new int[27];
    private final boolean[] decorated = new boolean[27];
    private int size;
    private long refreshed;
    private boolean ready;

    void clear() {
        Arrays.fill(items, 0, size, null);
        size = 0;
        ready = false;
    }

    private void refresh(Minecraft client, boolean inventory, long now) {
        var player = client.player;
        var bag = player.getInventory();
        var cooldowns = player.getCooldowns();
        int count = inventory ? 27 : SLOTS.length;
        int used = 0;
        for (int n = 0; n < count; n++) {
            ItemStack stack = inventory ? bag.getItem(n + 9) : player.getItemBySlot(SLOTS[n]);
            if (stack.isEmpty()) continue;
            items[used] = stack;
            dx[used] = 2 + n % 9 * 18;
            dy[used] = 2 + n / 9 * 18;
            decorated[used] = stack.getCount() != 1 || stack.isBarVisible() || cooldowns.isOnCooldown(stack);
            used++;
        }
        if (used < size) Arrays.fill(items, used, size, null);
        size = used;
        refreshed = now;
        ready = true;
    }

    void draw(GuiGraphicsExtractor g, Minecraft client, int index, int x, int y, long now, long period) {
        if (!ready || now - refreshed >= period) refresh(client, index == 21, now);
        int color = HudLayout.background();
        if (color != 0) StudioPaint.card(g, x, y, HudLayout.WIDTH[index], HudLayout.HEIGHT[index], color);
        for (int n = 0; n < size; n++) {
            ItemStack stack = items[n];
            if (stack.isEmpty()) continue;
            int px = x + dx[n], py = y + dy[n];
            g.fakeItem(stack, px, py);
            if (decorated[n]) g.itemDecorations(client.font, stack, px, py);
        }
    }
}
