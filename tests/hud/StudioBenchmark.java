package com.blossom.client.gui;
import java.util.Properties;
import static com.blossom.client.HudLayout.*;
import java.lang.management.ManagementFactory;

public final class StudioBenchmark {
    private static final com.sun.management.ThreadMXBean mx=(com.sun.management.ThreadMXBean)ManagementFactory.getThreadMXBean();
    private static final long tid=Thread.currentThread().threadId();
    private static void run(int n,Studio studio){
        for(int i=0;i<n;i++) {
            studio.start();
            move(5,i%480,(i%550),1100,700);
            studio.commit();
            if(i%8==7){studio.history(false);studio.history(true);}
        }
    }
    public static void main(String[] args) {
        if (!mx.isThreadAllocatedMemorySupported()) throw new UnsupportedOperationException("Allocation tracking unavailable");
        mx.setThreadAllocatedMemoryEnabled(true);
        restore(new Properties());
        for(int i=5;i<80;i++) toggle(i);
        prepare(1100,700);
        Studio studio=new Studio();
        run(2000,studio);
        for(int t=0;t<5;t++) {
            long b=mx.getThreadAllocatedBytes(tid);
            long start=System.nanoTime();
            run(2000,studio);
            long end=System.nanoTime();
            long count=mx.getThreadAllocatedBytes(tid)-b;
            System.out.printf("%.1f ns/edit, %.0f B/edit%n",(end-start)/2000.,count/2000.);
        }
        for(int i=80;i<COUNT;i++) if(!enabled(i))toggle(i);
        for(int count=0;count<3;count++){
            long start=System.nanoTime();
            for(int j=0;j<20;j++)prepare(640+j%2,360);
            System.out.printf("Dense layout %.3f ms/repack%n",(System.nanoTime()-start)/20000000.);
        }
    }
}
