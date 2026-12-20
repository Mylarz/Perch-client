package com.blossom.client.modules;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.concurrent.TimeUnit;

public class MusicSessionTest {
    private static String field(String s) {
        return Base64.getEncoder().encodeToString(s.getBytes(StandardCharsets.UTF_8));
    }

    public static void main(String[] args) throws Exception {
        assert MusicSession.parse(null) == null;
        assert MusicSession.parse("-") == null;
        assert MusicSession.parse("!!:") == null;
        assert MusicSession.parse(field("  ") + ":") == null;
        assert MusicSession.parse("a".repeat(2200) + ":") == null;
        var song = MusicSession.parse(field("夜 🎧 / 1999") + ":" + field("A\nB§c"));
        assert song.title().equals("夜 🎧 / 1999");
        assert song.artist().equals("A B c");
        assert MusicSession.parse(field("Title") + ":").artist().isEmpty();
        if (System.getProperty("os.name").startsWith("Windows")) {
            Process p = MusicSession.startReader();
            try {
                try (var out = p.getOutputStream()) {
                    out.write('\n');
                    out.write('\n');
                }
                if (!p.waitFor(20, TimeUnit.SECONDS) || p.exitValue() != 0)
                    throw new AssertionError("Windows media reader failed");
                var input = p.inputReader(StandardCharsets.US_ASCII);
                for (int i = 0; i < 2; i++) {
                    String line = input.readLine();
                    if (!"-".equals(line) && MusicSession.parse(line) == null)
                        throw new AssertionError("Invalid media response");
                }
            } finally { p.destroyForcibly(); }
            System.out.println("Windows media reader and shutdown passed");
        } else {
            try (var session = new MusicSession()) { assert session.poll() == null; }
        }
        System.out.println("Music metadata tests passed");
    }
}
