package com.blossom.client.modules;

import com.blossom.client.*;
import java.nio.file.*;
import java.nio.file.attribute.FileTime;

/** Run on an isolated Fabric client classpath. Does not write a user layout. */
public final class LibraryChecks {
    public static void main(String[] args) throws Exception {
        if (!LibraryChecks.class.desiredAssertionStatus()) throw new IllegalStateException("Use -ea");
        assert LibraryHud.worldTime(0).equals("6:00");
        assert LibraryHud.worldTime(18000).equals("0:00");
        assert LibraryHud.worldTime(-1).equals("5:59");
        var board=new SidebarReadings();
        board.title("§aBED WARS");
        board.accept("§bFinal Kills: 4");
        assert board.line(249).equals("Final Kills: 4");
        board.accept("Purse: 100");
        assert board.line(258)==null;
        board.title("SKYBLOCK");
        board.accept("Purse: 100");
        assert board.line(258).equals("Purse: 100");
        var remove=HudSources.register(174,()->"Alex\nSam");
        assert HudSources.read(174).equals("AlexSam");
        remove.run();
        assert HudSources.read(174)==null;
        var folder=Files.createTempDirectory("perch-test");
        var path=folder.resolve("206.txt");
        try {
            Files.writeString(path,"Twitch  5 viewers");
            int[] ids={206,207};
            assert LocalFeeds.read(folder,ids).get(206).equals("Twitch  5 viewers");
            Files.setLastModifiedTime(path,FileTime.fromMillis(System.currentTimeMillis()-180000));
            assert LocalFeeds.read(folder,ids).isEmpty();
            Files.writeString(path,"x".repeat(513));
            assert LocalFeeds.read(folder,ids).isEmpty();
        } finally {Files.deleteIfExists(path);Files.deleteIfExists(folder);}
        System.out.println("World clock, sidebar, external providers and expired feeds passed");
    }
}
