package com.blossom.client.modules;

import net.minecraft.client.Minecraft;
import net.minecraft.world.scores.DisplaySlot;
import net.minecraft.world.scores.PlayerTeam;
import java.util.Arrays;
import java.util.Locale;
import java.util.regex.Pattern;

/** Only read information already supplied by the server's visible sidebar. */
final class SidebarReadings {
    private static final Pattern STYLE = Pattern.compile("§.");
    private final String[] values = new String[266];
    private boolean beds, sky, islands, duels;
    private final String[] last=new String[64];
    private String heading;
    private int length;

    void refresh(Minecraft mc) {
        var board = mc.level.getScoreboard();
        var objective = board.getDisplayObjective(DisplaySlot.SIDEBAR);
        if (objective == null) {
            if (heading!=null) {Arrays.fill(values,null); Arrays.fill(last,null); heading=null; length=0;}
            return;
        }
        String next=objective.getDisplayName().getString();
        boolean dirty=!next.equals(heading);
        int scanned = 0, used=0;
        for (var entry : board.listPlayerScores(objective)) {
            if (++scanned > 64) break;
            if (entry.owner().startsWith("#")) continue;
            var text = PlayerTeam.formatNameForTeam(board.getPlayersTeam(entry.owner()), entry.ownerName());
            String value=text.getString();
            dirty|=!value.equals(last[used]);
            last[used++]=value;
        }
        if (!dirty && used==length) return;
        Arrays.fill(last,used,last.length,null);
        Arrays.fill(values,null);
        heading=next;
        length=used;
        title(next);
        for (int i=0;i<used;i++) accept(last[i]);
    }

    void title(String name) {
        String mode = STYLE.matcher(name).replaceAll("").toLowerCase(Locale.ROOT).replace(" ", "");
        beds = mode.contains("bedwars");
        sky = mode.contains("skywars");
        islands = mode.contains("skyblock");
        duels = mode.contains("duels");
    }

    void accept(String raw) {
        String line = STYLE.matcher(raw).replaceAll("").strip();
        if (line.isEmpty() || line.length() > 80) return;
        String s = line.toLowerCase(Locale.ROOT);
        if (s.startsWith("party:")) values[169] = line;
        if (s.startsWith("balance:") || s.startsWith("coins:")) values[175] = line;
        if (s.contains("cooldown:")) values[177] = line;
        if (s.startsWith("network level:")) values[253] = line;
        if (s.startsWith("session:")) values[254] = line;
        if (s.startsWith("achievement")) values[255] = line;
        if (s.startsWith("last match:")) values[264] = line;
        if (s.startsWith("win rate:")) values[265] = line;
        if (beds) {
            if (s.contains("diamond") || s.contains("emerald")) values[246] = line;
            if (s.startsWith("winstreak:") || s.startsWith("win streak:")) values[248] = line;
            if (s.startsWith("final kills:")) values[249] = line;
            if (s.startsWith("beds broken:") || s.startsWith("beds destroyed:")) values[250] = line;
            if (s.startsWith("time:") || s.startsWith("game time:")) values[251] = line;
            if (s.startsWith("kills:") || s.startsWith("deaths:")) append(247,line);
        }
        if (sky && (s.startsWith("kills:") || s.startsWith("players left:"))) append(252,line);
        if (duels && (s.startsWith("wins:") || s.startsWith("opponent:") || s.startsWith("hits:"))) append(263,line);
        if (islands) {
            if (s.contains("skill") || s.startsWith("xp:")) values[256] = line;
            if (s.startsWith("time elapsed:") || s.startsWith("dungeon time:")) values[257] = line;
            if (s.startsWith("purse:") || s.startsWith("piggy:")) values[258] = line;
            if (s.contains("mana")) values[259] = line;
            if (s.contains("health") || s.contains("❤")) values[260] = line;
            if (s.contains("defense") || s.contains("❈")) values[261] = line;
            if (s.startsWith("pet:")) values[262] = line;
        }
    }
    private void append(int id,String value) {
        if (values[id] == null) values[id] = value;
        else if (values[id].length()+value.length() < 45) values[id] += "   " + value;
    }
    String line(int id) { return values[id]; }
}
