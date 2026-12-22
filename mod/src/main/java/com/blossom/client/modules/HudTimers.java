package com.blossom.client.modules;

import com.blossom.client.HudLayout;
import com.blossom.client.HudCatalog;
import java.time.LocalTime;

public final class HudTimers {
    private static final int[] minutes = {5,10,15};
    private static final long[] ends = new long[3];
    private static long begin, stopped, previous, split, reminder;
    private static int splits, alarm = -1, target = 1000, interval = 15;
    private static final long SECOND = 1_000_000_000L;
    private static void enable(int number) {
        int slot = HudCatalog.slot(number);
        if (!HudLayout.enabled(slot)) HudLayout.toggle(slot);
    }
    public static String label(int i) { return "T" + (i+1) + "   " + minutes[i] + " min +"; }
    public static void adjust(int i) { minutes[i] = minutes[i] == 60 ? 1 : minutes[i] + 1; }
    public static void start(int i) {
        ends[i] = System.nanoTime() + minutes[i]*60L*SECOND;
        enable(i == 0 ? 185 : 186);
    }
    public static void clear(int i) { ends[i] = 0; }
    public static void reset() { begin = stopped = previous = split = splits = 0; }
    public static void run() { reset(); previous = begin = System.nanoTime(); enable(193); }
    public static void finish() { if (begin != 0 && stopped == 0) stopped = System.nanoTime(); }
    public static void split() {
        if (begin == 0 || stopped != 0) return;
        long now = System.nanoTime();
        split = now - previous;
        previous = now;
        splits++;
        enable(194);
    }
    public static String alarmLabel() { return alarm < 0 ? "Set alarm +5m" : "Alarm  " + time(alarm); }
    public static void alarm() {
        alarm = ((alarm < 0 ? LocalTime.now().toSecondOfDay()/60 : alarm)+5)%1440;
        enable(192);
    }
    public static String goalLabel() { return "Goal  " + target + " m +"; }
    public static void goal() { target = target >= 5000 ? 500 : target + 500; enable(195); }
    public static String reminderLabel() { return "Start reminder every " + interval + " min"; }
    public static void remind() {
        reminder = System.nanoTime();
        enable(196);
    }
    private static String time(long seconds) {
        return (seconds/60 < 10 ? "0" : "") + seconds/60 + ":" + (seconds%60 < 10 ? "0" : "") + seconds%60;
    }
    private static String left(int i, long now) {
        return ends[i] == 0 ? "--" : now >= ends[i] ? "Done" : time((ends[i]-now+SECOND-1)/SECOND);
    }
    static String line(int id, long now, long distance) {
        return switch (id) {
            case 185 -> "Timer  " + left(0,now);
            case 186 -> "1 " + left(0,now) + "  2 " + left(1,now) + "  3 " + left(2,now);
            case 192 -> alarm < 0 ? "Set in timer controls" :
                (LocalTime.now().toSecondOfDay()/60 == alarm ? "Alarm now  " : "Alarm  ") + time(alarm);
            case 193 -> begin == 0 ? "Run  --" : (stopped == 0 ? "Run  " : "Final  ") +
                time(((stopped == 0 ? now : stopped)-begin)/SECOND);
            case 194 -> splits == 0 ? "Split  --" : "Split " + splits + "  " + time(split/SECOND) + "." + split/100000000%10;
            case 195 -> distance >= target ? "Goal reached!" : "Goal  " + distance + " / " + target + " m";
            case 196 -> {
                if (reminder == 0) reminder = now;
                long seconds = (now-reminder)/SECOND;
                yield seconds >= interval*60 && seconds%(interval*60) < 10 ? "Break reminder" :
                    "Reminder  " + time(interval*60-seconds%(interval*60));
            }
            default -> null;
        };
    }
}
