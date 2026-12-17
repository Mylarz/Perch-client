package com.blossom.client.modules;

import com.blossom.client.HudLayout;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.entity.EquipmentSlot;

final class EquipmentHud {
    private static final EquipmentSlot[] SLOTS = {
        EquipmentSlot.MAINHAND, EquipmentSlot.HEAD, EquipmentSlot.CHEST,
        EquipmentSlot.LEGS, EquipmentSlot.FEET, EquipmentSlot.OFFHAND
    };

    static void draw(GuiGraphicsExtractor g, Minecraft client, int index, int x, int y) {
        int count = index == 21 ? 27 : SLOTS.length;
        int width = HudLayout.WIDTH[index];
        int height = HudLayout.HEIGHT[index];
        if (HudLayout.background() != 0) g.fill(x, y, x + width, y + height, HudLayout.background());
        for (int n = 0; n < count; n++) {
            ItemStack stack = index == 21 ? client.player.getInventory().getItem(n + 9)
                : client.player.getItemBySlot(SLOTS[n]);
            if (stack.isEmpty()) continue;
            int px = x + 2 + n % 9 * 18;
            int py = y + 2 + n / 9 * 18;
            g.fakeItem(stack, px, py);
            g.itemDecorations(client.font, stack, px, py);
        }
    }
}
