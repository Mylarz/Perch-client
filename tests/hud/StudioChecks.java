package com.blossom.client.gui;

import com.blossom.client.HudLayout;
import java.util.Properties;
import static com.blossom.client.HudLayout.*;

/** Runs in a fresh JVM with the client classpath. Never reads or writes a player layout. */
public final class StudioChecks {
    public static void main(String[] args) {
        if (!StudioChecks.class.desiredAssertionStatus()) throw new IllegalStateException("Use -ea");
        restore(new Properties());
        Studio studio = new Studio();
        HudLayout.EditState initial = new HudLayout.EditState();
        initial.capture();
        studio.start();
        toggle(5);
        resize(5, 120);
        move(5, 70, 120, 640, 360);
        change(7, 5, 0x1000000);
        change(4, COUNT - 1, COUNT);
        cycle(13);
        studio.commit();
        prepare(640, 360);
        assert !initial.matches() && enabled(5) && eco() && percent(5) == 120;
        assert left(5, 640) == 70 && top(5, 360) == 120;
        assert group(COUNT - 1) == COUNT && accent(5) == 0xffffffff;
        studio.history(false);
        assert initial.matches();
        studio.start();
        studio.commit();
        studio.history(true);
        assert enabled(5) && eco() && percent(5) == 120 && group(COUNT - 1) == COUNT;
        studio.history(false);
        studio.start();
        toggle(7);
        studio.commit();
        studio.history(true);
        assert enabled(7) && !enabled(5) && !eco();

        for (int n = 1; n <= 80; n++) {
            studio.start();
            change(7, 7, n);
            studio.commit();
        }
        for (int n = 0; n < 34; n++) studio.history(false);
        assert option(7, 7) == 48;
        for (int n = 0; n < 34; n++) studio.history(true);
        assert option(7, 7) == 80;

        restore(new Properties());
        for (int i = EXTRA; i < 24; i++) toggle(i);
        prepare(1100, 700);
        for (int i = 0; i < 24; i++) {
            int x = left(i, 1100), y = top(i, 700);
            assert x >= 0 && x + width(i) <= 1100 && y >= 0 && y + height(i) <= 700;
            for (int j = 0; j < i; j++) {
                int a = left(j, 1100), b = top(j, 700);
                assert x + width(i) + 2 <= a || a + width(j) + 2 <= x ||
                    y + height(i) + 2 <= b || b + height(j) + 2 <= y;
            }
        }
        System.out.println("Editor bounds, undo, redo, branch changes and history limits passed");
    }
}
