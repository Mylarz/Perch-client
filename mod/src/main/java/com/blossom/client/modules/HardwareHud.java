package com.blossom.client.modules;

import java.nio.file.Path;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.CompletableFuture;

/** Read-only Windows probes. One bounded process off the game thread, only on explicit opt-in. */
final class HardwareHud {
    private static final String QUERY = """
        $ErrorActionPreference = 'SilentlyContinue'
        $sensors = if ($mask -band 15) {Get-CimInstance -Namespace root/LibreHardwareMonitor -ClassName Sensor}
        function Reading($type,$match,$name) {
            $r = $sensors | Where-Object { $_.SensorType -eq $type -and $_.Identifier -match $match -and $_.Name -match $name } |
                Select-Object -First 1
            if ($null -ne $r) { return [int]$r.Value }
            return -1
        }
        $gpu = Reading Load gpu 'GPU Core|D3D 3D'
        $gt = Reading Temperature gpu 'GPU Core|GPU Temperature'
        $ct = Reading Temperature cpu 'Package|Core Max|Tctl'
        $ram = Reading SmallData gpu 'Memory Used'
        $battery = if ($mask -band 16) {Get-CimInstance Win32_Battery | Select-Object -First 1}
        $charge = if ($null -eq $battery) {-1} else {[int]$battery.EstimatedChargeRemaining}
        if (($mask -band 1) -and $gpu -lt 0) {
            $engines = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine
            $engine = $engines | Where-Object Name -Like '*engtype_3D' | Measure-Object UtilizationPercentage -Maximum
            if ($engine.Count -gt 0) { $gpu = [int]$engine.Maximum }
        }
        if (($mask -band 8) -and $ram -lt 0) {
            $m = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory |
                Measure-Object DedicatedUsage -Sum
            if ($m.Count -gt 0) { $ram = [int]($m.Sum / 1MB) }
        }
        $stats = if ($mask -band 32) {Get-NetAdapter -Physical | Get-NetAdapterStatistics}
        $total = ($stats | Measure-Object ReceivedUnicastPackets -Sum).Sum
        $drops = ($stats | Measure-Object ReceivedDiscardedPackets -Sum).Sum
        [Console]::WriteLine("$gpu,$gt,$ct,$ram,$charge,$total,$drops")
        """;
    private static final String[] NAMES={"GPU  ","GPU  ","CPU  ","VRAM  ","Battery  "};
    private static final String[] UNITS={"%","°C","°C"," MiB","%"};
    private CompletableFuture<int[]> job;
    private long next;
    private int[] values;
    private static volatile String loss="Adapter drops  --";
    private static long received=-1, discarded;
    static synchronized void counters(long total,long drops) {
        long good=total-received, lost=drops-discarded;
        loss=received>=0 && good>=0 && lost>=0 && good+lost>0 ?
            "Adapter drops  "+Math.round(10000.0*lost/(good+lost))/100.0+"%" : "Adapter drops  --";
        received=total; discarded=drops;
    }
    String line(int id,long now) {
        if (job!=null && job.isDone()) {
            values=job.getNow(null);
            job=null;
        }
        if (job==null && (next==0 || now>=next)) {
            next=now+10000000000L;
            int mask=(HudSignals.on(8)?1:0) | (HudSignals.on(9)?2:0) | (HudSignals.on(10)?4:0)
                | (HudSignals.on(11)?8:0) | (HudSignals.on(13)?16:0) | (HudSignals.on(179)?32:0);
            job=CompletableFuture.supplyAsync(()->read(mask)).exceptionally(e->null);
        }
        if(id==179)return loss;
        int i=id==13?4:id-8;
        return NAMES[i]+(values==null || values[i]<0?"--":values[i]+UNITS[i]);
    }
    private static int[] read(int mask) {
        if (!System.getProperty("os.name","").startsWith("Windows")) return null;
        Process process=null;
        try {
            String shell=Path.of(System.getenv("SystemRoot"),"System32","WindowsPowerShell","v1.0","powershell.exe").toString();
            process=new ProcessBuilder(shell,"-NoLogo","-NonInteractive","-NoProfile","-Command","$mask = "+mask+"\n"+QUERY)
                .redirectError(ProcessBuilder.Redirect.DISCARD).start();
            if (!process.waitFor(5,TimeUnit.SECONDS) || process.exitValue()!=0) return null;
            try(var in=process.getInputStream()) {
                String[] fields=new String(in.readNBytes(128),StandardCharsets.US_ASCII).trim().split(",",-1);
                if (fields.length!=7) return null;
                int[] result=new int[5];
                for(int i=0;i<5;i++)result[i]=Integer.parseInt(fields[i]);
                if((mask&32)!=0 && !fields[5].isBlank()&&!fields[6].isBlank()) counters(Long.parseLong(fields[5]),Long.parseLong(fields[6]));
                return result;
            }
        } catch(InterruptedException e) {
            Thread.currentThread().interrupt();
            return null;
        } catch(java.io.IOException|RuntimeException e) {return null;}
        finally { if(process!=null && process.isAlive()) process.destroyForcibly(); }
    }
}
