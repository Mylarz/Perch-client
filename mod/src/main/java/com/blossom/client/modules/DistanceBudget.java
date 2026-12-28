package com.blossom.client.modules;

/** Only cap effective view distance. Never edit options.txt or simulation distance. */
final class DistanceBudget {
    private int reduction, slow, fast;
    private long next;
    void reset(){reduction=slow=fast=0;next=0;}
    int limit(int requested){return Math.min(requested,Math.max(6,requested-reduction));}
    void sample(long now,int pressure,int p95,int target){
        if(now<next)return;
        next=now+1_000_000_000L;
        slow=pressure>=2 && p95*target>1150 ? slow+1:0;
        fast=pressure==0 && p95>0 && p95*target<=1100 ? fast+1:0;
        if(slow>=6 || fast>=18){
            reduction=Math.clamp(reduction+(slow>=6?2:-1),0,6);
            slow=fast=0;
            next=now+8_000_000_000L;
        }
    }
}
