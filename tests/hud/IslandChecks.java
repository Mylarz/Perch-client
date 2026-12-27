package com.blossom.client.modules;

public final class IslandChecks {
    public static void main(String[] args) {
        if (!IslandChecks.class.desiredAssertionStatus()) throw new IllegalStateException("Run with -ea");
        IslandEvents island = new IslandEvents();
        island.update(1, 7, null, null, false, false, false, null, false, false);
        assert island.title() == null;
        island.update(2, 7, "Track", "Artist", false, false, false, null, false, false);
        assert "Track".equals(island.title()) && "Artist".equals(island.detail);
        island.update(3, 8, "Track", "Artist", true, true, true, "Helmet", true, true);
        assert "Low air".equals(island.title());
        island.update(4, 8, "Track", "Artist", true, false, true, "Helmet", true, true);
        assert "Low health".equals(island.title());
        island.update(5, 8, "Track", "Artist", false, false, false, null, false, false);
        assert "Level up".equals(island.title());
        island.update(4_000_000_003L, 8, "Track", "Artist", false, false, false, null, false, false);
        assert island.title() == null;
        island.clear();
        island.update(6_000_000_000L, 20, null, null, false, false, false, null, false, false);
        assert island.title() == null;

        HudSamples samples = new HudSamples();
        samples.clear();
        for (int i = 0; i < 100; i++) {
            samples.ping(i);
            samples.fps(i);
        }
        assert samples.count() == 30 && samples.recent(0) == 99 && samples.recent(29) == 70;
        assert samples.min == 40 && samples.max == 99 && samples.average == 70;
        samples.ping(200);
        assert !samples.slow();
        samples.ping(201);
        assert samples.slow();
        samples.ping(-1);
        assert samples.count() == 0 && !samples.slow();
        samples.clear();
        for(int i=0; i<30; i++) samples.ping(195);
        assert samples.runs()==1 && samples.end(0)==30;
        samples.ping(200);
        assert samples.runs()==2 && samples.height(0)==-13 && samples.height(1)==13;
        assert samples.end(0)==1 && samples.end(1)==30;
        samples.ping(-1);
        assert samples.runs()==0;
        samples.fps(123);
        assert samples.min == 123 && samples.max == 123 && samples.average == 123;
        System.out.println("Island and HUD samples passed");
    }
}
