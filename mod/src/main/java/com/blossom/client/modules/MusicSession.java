package com.blossom.client.modules;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Base64;

/** One local Windows media reader per enabled HUD. No track history or network access. */
public final class MusicSession implements AutoCloseable {
    public record Track(String title, String artist) {}
    private static volatile int progress = -1;
    private static volatile byte[] cover;
    private static volatile boolean readCover;
    private static final java.util.concurrent.atomic.AtomicInteger action = new java.util.concurrent.atomic.AtomicInteger();
    public static void command(int id) { if (id>=1 && id<=3) action.set(id); }
    static void artwork(boolean on) { readCover=on; if (!on) cover=null; }
    static int progress() { return progress; }
    static byte[] cover() { return cover; }
    private static final boolean WINDOWS = System.getProperty("os.name", "").startsWith("Windows");
    private static final long TIMEOUT = 12_000_000_000L;
    private static final long BACKOFF = 60_000_000_000L;

    // Fixed script only. Metadata travels out as data and is never part of a command.
    // Wait for a request on stdin so closing Minecraft also ends the reader.
    private static final String QUERY = """
        $ErrorActionPreference = 'Stop'
        Add-Type -AssemblyName System.Runtime.WindowsRuntime
        $managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
        $propsType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType=WindowsRuntime]
        $method = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
            $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Length -eq 1 -and
            $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
        } | Select-Object -First 1
        function Resolve-Media($op, $type) {
            $task = $method.MakeGenericMethod($type).Invoke($null, @($op))
            if (-not $task.Wait(3000)) { throw 'Media timeout' }
            return $task.Result
        }
        function Field([string]$text) {
            if ($text.Length -gt 256) { $text = $text.Substring(0,256) }
            return [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($text))
        }
        $manager = Resolve-Media ($managerType::RequestAsync()) $managerType
        $lastTitle = ''
        while ($null -ne ($request = [Console]::ReadLine())) {
            $line = '-'
            try {
                $session = $manager.GetCurrentSession()
                if (!$session -or $session.GetPlaybackInfo().PlaybackStatus.ToString() -ne 'Playing') {
                    $session = $null
                    foreach ($candidate in $manager.GetSessions()) {
                        if ($candidate.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing') {
                            $session = $candidate
                            break
                        }
                    }
                }
                if ($session) {
                    switch ($request.Substring(0,1)) {
                        '1' { $null = Resolve-Media ($session.TrySkipPreviousAsync()) ([bool]) }
                        '2' { $null = Resolve-Media ($session.TryTogglePlayPauseAsync()) ([bool]) }
                        '3' { $null = Resolve-Media ($session.TrySkipNextAsync()) ([bool]) }
                    }
                    $info = Resolve-Media ($session.TryGetMediaPropertiesAsync()) $propsType
                    if ($info.Title) {
                        $line = (Field $info.Title) + ':' + (Field $info.Artist)
                        $t = $session.GetTimelineProperties()
                        $length = ($t.EndTime-$t.StartTime).TotalSeconds
                        $pos = ($t.Position-$t.StartTime).TotalSeconds
                        if ($session.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing') {
                            $pos += ([DateTimeOffset]::Now-$t.LastUpdatedTime).TotalSeconds
                        }
                        $pct = if ($length -gt 0) { [int][Math]::Min(100,[Math]::Max(0,100*$pos/$length)) } else { -1 }
                        $art = '-'
                        if ($request.EndsWith('Y') -and $info.Thumbnail) {
                            if ($lastTitle -eq $line) { $art = '=' }
                            else {
                                try {
                                    $type = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType=WindowsRuntime]
                                    $stream = Resolve-Media ($info.Thumbnail.OpenReadAsync()) $type
                                    if ($stream.Size -gt 0 -and $stream.Size -le 1048576) {
                                        $inputStream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
                                        $memory = New-Object System.IO.MemoryStream
                                        $inputStream.CopyTo($memory)
                                        $art = [Convert]::ToBase64String($memory.ToArray())
                                        $lastTitle = $line
                                        $memory.Dispose()
                                        $inputStream.Dispose()
                                    }
                                    $stream.Dispose()
                                } catch {}
                            }
                        } else { $lastTitle = '' }
                        $line += ':' + $pct + ':' + $art
                    }
                }
            } catch { $line = '-' }
            [Console]::WriteLine($line)
        }
        """;

    static Process startReader() throws IOException {
        var shell = Path.of(System.getenv("SystemRoot"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
        return new ProcessBuilder(shell.toString(), "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", QUERY)
            .redirectError(ProcessBuilder.Redirect.DISCARD).start();
    }

    private static String field(String data) {
        String text = new String(Base64.getDecoder().decode(data), StandardCharsets.UTF_8);
        return text.replaceAll("[\\p{Cc}\\p{Cf}§]", " ").strip();
    }

    static Track parse(String line) {
        if (line == null || line.length() > 2100) return null;
        int split = line.indexOf(':');
        if (split <= 0) return null;
        try {
            String title = field(line.substring(0, split));
            return title.isBlank() ? null : new Track(title, field(line.substring(split + 1)));
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private static final class Reader implements Runnable {
        volatile boolean stopped;
        volatile Process process;
        volatile Track track;
        volatile long heartbeat = System.nanoTime();
        final Thread thread = Thread.ofPlatform().daemon().name("Perch media").unstarted(this);

        public void run() {
            try {
                if (stopped) return;
                process = startReader();
                try (var input = process.inputReader(StandardCharsets.US_ASCII);
                     var output = process.getOutputStream()) {
                    String previous = null;
                    while (!stopped) {
                        output.write('0'+action.getAndSet(0));
                        output.write(readCover?'Y':'N');
                        output.write('\n');
                        output.flush();
                        String line = input.readLine();
                        if (line == null) break;
                        String[] parts=line.split(":",4);
                        if (parts.length==4) {
                            line=parts[0]+":"+parts[1];
                            progress=Integer.parseInt(parts[2]);
                            if (!readCover || parts[3].equals("-")) cover=null;
                            else if (!parts[3].equals("=")) cover=Base64.getDecoder().decode(parts[3]);
                        } else { progress=-1; cover=null; }
                        if (!line.equals(previous)) track = parse(line);
                        previous = line;
                        heartbeat = System.nanoTime();
                        Thread.sleep(1500);
                    }
                }
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
            } catch (IOException | RuntimeException ignored) {
                // Some systems disable PowerShell or do not expose media sessions.
            } finally {
                track = null;
                if (process != null) process.destroy();
            }
        }

        void stop() {
            stopped = true;
            thread.interrupt();
            Process p = process;
            if (p != null) p.destroy();
        }
    }

    private Reader reader;
    private long retryAt;

    public Track poll() {
        if (!WINDOWS) return null;
        long now = System.nanoTime();
        if (reader != null && (!reader.thread.isAlive() || now - reader.heartbeat > TIMEOUT)) {
            close();
            retryAt = now + BACKOFF;
        }
        if (reader == null && (retryAt == 0 || now - retryAt >= 0)) {
            reader = new Reader();
            reader.thread.start();
        }
        return reader == null ? null : reader.track;
    }

    @Override public void close() {
        if (reader != null) reader.stop();
        progress=-1;
        cover=null;
        action.set(0);
        reader = null;
    }
}
