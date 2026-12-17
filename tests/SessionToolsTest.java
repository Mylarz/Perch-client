import com.blossom.client.modules.SessionTools;

public class SessionToolsTest {
    public static void main(String[] args) {
        var tools = new SessionTools();
        assert !tools.running() && tools.seconds(100) == 0;
        tools.toggle(0);
        assert tools.seconds(999_999_999L) == 0;
        tools.toggle(1_750_000_000L);
        assert tools.seconds(8_000_000_000L) == 1;
        tools.toggle(8_000_000_000L);
        assert tools.seconds(8_250_000_000L) == 2;
        tools.reset();
        assert tools.seconds(9_000_000_000L) == 0 && !tools.running();
        assert tools.guidance(10, -5) == null;
        tools.mark(10, -5);
        assert tools.guidance(10, -5).equals("At marker");
        assert tools.guidance(7, -1).equals("Mark  5 m  NE");
        assert tools.guidance(10, -10).equals("Mark  5 m  S");
        int revision = tools.revision();
        tools.mark(-10, -5);
        assert revision != tools.revision() && tools.guidance(10, -5).equals("Mark  20 m  W");
        tools.clear();
        assert tools.guidance(0, 0) == null;
        String[] directions = {"S","SW","W","NW","N","NE","E","SE"};
        for (int i = -16; i <= 16; i++) assert SessionTools.heading(45 * i).equals(directions[i & 7]);
        assert !SessionTools.worn(0, 0) && !SessionTools.worn(11, 100);
        assert SessionTools.worn(10, 100) && SessionTools.worn(1, 5);
        assert SessionTools.airPercent(150, 300) == 50;
        assert SessionTools.airPercent(-12, 300) == 0;
        assert SessionTools.airPercent(400, 300) == 100;
        assert SessionTools.airPercent(0, 0) == 100;
        System.out.println("Stopwatch, marker, headings, air and durability passed");
    }
}
