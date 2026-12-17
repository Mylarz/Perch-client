import com.blossom.client.modules.FrameSamples;

public class FrameSamplesTest {
    public static void main(String[] args) {
        FrameSamples f = new FrameSamples();
        long t = 1;
        f.sample(t);
        for (int i = 0; i < 100; i++) f.sample(t += 10_000_000);
        assert f.label().equals("1% low 100  P99 10.0 ms") : f.label();
        f.reset();
        f.sample(t);
        for (int i = 0; i < 99; i++) f.sample(t += 10_000_000);
        f.sample(t += 50_000_000);
        assert f.label().equals("1% low 20  P99 10.0 ms") : f.label();
        for (int i = 0; i < 2048; i++) f.sample(t += 5_000_000);
        assert f.count() == 1024;
        assert f.recent(0) == 5_000_000;
        assert f.recent(1024) == 0;
        f.reset();
        assert f.count() == 0 && f.recent(0) == 0;
        System.out.println("Stable cadence, outlier, wraparound and reset passed");
    }
}
