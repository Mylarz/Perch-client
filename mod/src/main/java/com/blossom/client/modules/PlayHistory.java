package com.blossom.client.modules;

import java.nio.file.*;
import java.util.Properties;
import java.time.LocalDate;
import java.util.concurrent.CompletableFuture;
import net.fabricmc.loader.api.FabricLoader;

/** Only accessed on the client thread. File writes use immutable snapshots in submission order. */
final class PlayHistory {
    private final Path file = FabricLoader.getInstance().getConfigDir().resolve("perch-playtime.properties");
    private final Properties totals = new Properties();
    private CompletableFuture<Void> writes = CompletableFuture.completedFuture(null);
    private long previous, dirty;
    private String day, week, server, host;

    PlayHistory() {
        if (Files.isRegularFile(file)) try (var in = Files.newInputStream(file)) {
            totals.load(in);
        } catch (Exception ignored) { totals.clear(); }
    }
    private long read(String key) {
        if (key==null) return 0;
        try { return Math.max(0,Long.parseLong(totals.getProperty(key,"0"))); }
        catch (NumberFormatException ignored) { return 0; }
    }
    private void add(String key,long seconds) { totals.setProperty(key,Long.toString(read(key)+seconds)); }
    void update(long now,String address, boolean perServer) {
        var date = LocalDate.now();
        day = "day."+date;
        week = "week."+date.minusDays(date.getDayOfWeek().getValue()-1);
        if (perServer && !address.equals(host)) {
            host = address;
            server = "world."+java.util.UUID.nameUUIDFromBytes(address.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        }
        if (previous == 0) previous = now;
        long elapsed = (now-previous)/1000000000L;
        if (elapsed < 1) return;
        previous += elapsed*1000000000L;
        add("total",elapsed); add(day,elapsed); add(week,elapsed);
        if (perServer) add(server,elapsed);
        dirty += elapsed;
        if (dirty >= 60 && writes.isDone()) flush();
    }
    void pause() { previous = 0; flush(); }
    void finish() {
        pause();
        try { writes.get(1,java.util.concurrent.TimeUnit.SECONDS); }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        catch (java.util.concurrent.ExecutionException | java.util.concurrent.TimeoutException ignored) {}
    }
    void flush() {
        if (dirty == 0) return;
        dirty = 0;
        var copy = new Properties();
        copy.putAll(totals);
        writes = writes.thenRunAsync(() -> {
            try {
                Files.createDirectories(file.getParent());
                Path temp = Files.createTempFile(file.getParent(),"perch-playtime-", ".tmp");
                try {
                    try (var out = Files.newOutputStream(temp)) { copy.store(out,"Seconds with playtime tracking enabled"); }
                    Files.move(temp,file,StandardCopyOption.REPLACE_EXISTING);
                } finally { Files.deleteIfExists(temp); }
            } catch (java.io.IOException error) {
                com.blossom.client.BlossomClient.LOGGER.warn("Could not save playtime",error);
            }
        });
    }
    String line(int id) {
        long seconds = read(switch(id){case 189 -> day; case 190 -> week; case 191 -> server; default -> "total";});
        return switch(id){case 189 -> "Today"; case 190 -> "Week"; case 191 -> "Server"; default -> "Total";}
            + "  " + seconds/3600+"h "+seconds/60%60+"m "+seconds%60+"s";
    }
}
