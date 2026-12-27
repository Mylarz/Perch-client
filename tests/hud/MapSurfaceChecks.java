package com.blossom.client.modules;

import java.util.Arrays;
import java.util.Random;
import static com.blossom.client.modules.MapSurface.*;

public final class MapSurfaceChecks {
    private static void verify(MapSurface surface, int[] expected) {
        surface.prepare();
        int runs = surface.count();
        surface.prepare();
        assert runs == surface.count();
        int[] actual = new int[CELLS];
        for (int i = 0; i < runs; i++) {
            int l = surface.left(i), r = surface.right(i), t = surface.top(i), b = surface.bottom(i);
            assert l >= 0 && l < r && r <= 72 && t >= 0 && t < b && b <= 72;
            assert l % 3 == 0 && r % 3 == 0 && b % 3 == 0 && t % 3 == 0;
            assert surface.color(i) != 0;
            for (int z = t / 3; z < b / 3; z++) {
                for (int x = l / 3; x < r / 3; x++) {
                    int k = z * SIDE + x;
                    assert actual[k] == 0 : "Overlapping map fills";
                    actual[k] = surface.color(i);
                }
            }
        }
        assert Arrays.equals(actual, expected) : "Lost or stale map cells";
    }

    public static void main(String[] args) {
        MapSurface queued = new MapSurface();
        queued.clear();
        boolean[] seen = new boolean[CELLS];
        for (int i=0;i<CELLS;i++) {
            int k = queued.next();
            assert !seen[k];
            seen[k] = true;
            queued.set(k, 1);
        }
        for (int n=0;n<100;n++) queued.chunk(-1,0,0,0,2);
        int affected=0;
        while (queued.refreshing()) {
            int k=queued.next();
            assert k%SIDE>=4 && k%SIDE<12 && k/SIDE>=12 && k/SIDE<20;
            affected++;
        }
        assert affected==64;
        long revision = queued.revision();
        queued.set(0, 1);
        assert queued.revision() == revision && !queued.refreshing();
        queued.shift(-2,1);
        int uncovered=0;
        while (queued.refreshing()) {
            int k=queued.next();
            assert queued.pixel(k)==0;
            queued.set(k,1);
            uncovered++;
        }
        assert uncovered==CELLS-(SIDE-2)*(SIDE-1);
        if (!MapSurfaceChecks.class.desiredAssertionStatus()) throw new IllegalStateException("Use -ea");
        MapSurface surface = new MapSurface();
        int[] reference = new int[CELLS];
        verify(surface, reference);
        for (int i = 0; i < CELLS; i++) surface.set(i, reference[i] = 0xff123456);
        verify(surface, reference);
        assert surface.count() == 1;
        for (int i = 0; i < CELLS; i++) surface.set(i, reference[i] = -1 - ((i + i / SIDE) & 1));
        verify(surface, reference);
        assert surface.count() == CELLS;
        Random random = new Random(87);
        for (int tick = 0; tick < 2000; tick++) {
            if (tick % 23 == 0) {
                int dx = random.nextInt(-8, 9), dz = random.nextInt(-8, 9);
                surface.shift(dx, dz);
                int[] next = new int[CELLS];
                for (int i = 0; i < CELLS; i++) {
                    int x = i % SIDE + dx, z = i / SIDE + dz;
                    if (x >= 0 && z >= 0 && x < SIDE && z < SIDE) next[i] = reference[z * SIDE + x];
                }
                reference = next;
            }
            for (int i = 0; i < 16; i++) {
                int k = random.nextInt(CELLS);
                surface.set(k, reference[k] = -random.nextInt(5));
            }
            verify(surface, reference);
        }
        surface.shift(-SIDE, 0);
        verify(surface, new int[CELLS]);
        surface.set(0, -1);
        surface.prepare();
        surface.clear();
        verify(surface, new int[CELLS]);
        System.out.println("Map coverage, shifts, holes, teleports and 2000 updates passed");
    }
}
