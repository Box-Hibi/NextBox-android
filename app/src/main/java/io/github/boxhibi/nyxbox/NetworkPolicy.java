package io.github.boxhibi.nyxbox;

/** Decisions in bits/s and milliseconds. No Android dependencies. */
final class NetworkPolicy {
    static boolean economy(boolean low,boolean auto,long estimate,int networkKbps,boolean recentStall){
        if(low)return true;
        if(!auto)return false;
        return recentStall || estimate>0 && estimate<550_000 || networkKbps>0 && networkKbps<650;
    }
    static long resumePoint(long position,boolean stalled){
        return Math.max(0,position-(stalled?650:150));
    }
    static long offlineDelay(int attempt,boolean hasCallback){
        // A registered callback normally wakes us immediately on validation.
        if(hasCallback)return 60000;
        return Math.min(60000L,3000L<<Math.min(5,Math.max(0,attempt)));
    }
    static boolean mayPreload(boolean online,boolean low,boolean metered,boolean mobile,boolean restricted){
        return online&&!low&&(!metered||mobile&&!restricted);
    }
    static String downloadWait(boolean online,boolean metered,boolean unmeteredOnly,boolean restricted){
        if(!online)return "offline";
        if(metered&&unmeteredOnly)return "metered";
        return metered&&restricted?"saver":"";
    }
    static long warmRetry(int failures){
        if(failures>=4)return -1;
        return 10000L<<Math.max(0,failures-1);
    }
    static int warmBytes(boolean metered,boolean saver,long ahead,long remaining,long estimate){
        boolean buffered=remaining>0&&remaining<=ahead+600;
        if(remaining<1000||!buffered&&ahead<(saver?26000:13000))return 0;
        if(metered){
            if(!buffered&&(estimate<550000||ahead<22000))return 0;
            return !saver&&estimate>=1500000&&(buffered||ahead>=30000)?384*1024:192*1024;
        }
        return saver?192*1024:512*1024;
    }
    private long stoppedAt=-1,lastMs=-1,position=-1,buffer=-1;
    void reset(){stoppedAt=-1;lastMs=-1;position=-1;buffer=-1;}
    boolean stalled(long now,boolean eligible,boolean buffering,long pos,long buffered){
        if(!eligible){reset();return false;}
        if(stoppedAt<0||pos!=position)stoppedAt=now;
        if(now-stoppedAt>=(pos==0?32000:18000)){reset();return true;}
        if(lastMs<0 || pos!=position || buffering && buffered>buffer+250){
            lastMs=now;position=pos;buffer=buffered;return false;
        }
        if(now-lastMs<(pos==0?16000:7500))return false;
        reset();return true;
    }
}
