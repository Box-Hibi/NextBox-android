package io.github.boxhibi.nyxbox;

public final class BufferRegression {
    public static void main(String[] args){
        var p=new NetworkPolicy();
        for(int i=0;i<9;i++)assert !p.stalled(2000L*i,true,true,2000,2200+350*i);
        assert p.stalled(18000,true,true,2000,5400);
        for(int i=0;i<25;i++)assert !p.stalled(20000L+2000*i,true,false,3000+2000*i,4500+2000*i);
        assert !p.stalled(90000,false,true,2000,2000);
        assert !p.stalled(120000,true,true,2000,2000);
        assert p.stalled(128000,true,true,2000,2000);
        assert NetworkPolicy.resumePoint(2000,true)==1350;
        assert NetworkPolicy.resumePoint(200,true)==0;
        for(int bits=0;bits<16;bits++){
            boolean online=(bits&1)!=0,metered=(bits&2)!=0,only=(bits&4)!=0,restricted=(bits&8)!=0;
            String wait=NetworkPolicy.downloadWait(online,metered,only,restricted);
            assert wait.isEmpty()==(online&&(!metered||!only&&!restricted));
            if(!online)assert wait.equals("offline");
            if(online&&metered&&only)assert wait.equals("metered");
        }
        assert NetworkPolicy.mayPreload(true,false,false,false,true);
        assert !NetworkPolicy.mayPreload(false,false,false,true,false);
        assert !NetworkPolicy.mayPreload(true,true,false,true,false);
        assert !NetworkPolicy.mayPreload(true,false,true,false,false);
        assert !NetworkPolicy.mayPreload(true,false,true,true,true);
        assert NetworkPolicy.mayPreload(true,false,true,true,false);
        for(int i=0;i<=5;i++){
            assert i*NetworkPolicy.warmBytes(true,false,35000,180000,2_000_000)==i*384*1024;
            assert i*NetworkPolicy.warmBytes(true,false,35000,180000,900_000)==i*192*1024;
        }
        assert NetworkPolicy.warmBytes(true,true,35000,190000,1500000)==192*1024;
        assert NetworkPolicy.warmBytes(true,false,35000,190000,1500000)==384*1024;
        assert NetworkPolicy.warmBytes(true,false,5000,190000,1500000)==0;
        assert NetworkPolicy.warmBytes(false,false,35000,190000,1500000)>0;
        assert NetworkPolicy.economy(false,true,100000,200,true);
        assert NetworkPolicy.offlineDelay(1,true)==60000;
        assert NetworkPolicy.offlineDelay(0,false)==3000;
        assert NetworkPolicy.offlineDelay(100,false)==60000;
        assert NetworkPolicy.warmRetry(1)==10000&&NetworkPolicy.warmRetry(3)==40000;
        assert NetworkPolicy.warmRetry(4)==-1;
        var clock=new ListenClock();
        clock.anchor(0,0,true,1);
        assert clock.sample(5000,5000,60000,true,1,false,false)==ListenClock.START;
        assert clock.sample(10000,5000,60000,true,1,false,false)==0;
        assert clock.sample(15000,55000,60000,true,1,false,false)==0;
        assert clock.heard==5000&&clock.takeSeconds(true)==5;
        clock.anchor(20000,6000,true,1);
        assert (clock.sample(21500,7500,60000,false,1,true,true)&ListenClock.SKIP)!=0;
        clock.reset();clock.anchor(0,0,true,1);
        int completions=0,bookmarks=0;
        for(int i=1;i<=12;i++){
            int flags=clock.sample(i*5000L,i*5000L,60000,true,1,false,false);
            if((flags&ListenClock.FINISHED)!=0)completions++;
            if((flags&ListenClock.BOOKMARK)!=0)bookmarks++;
        }
        assert completions==1&&bookmarks>=2&&clock.bookmark()==0;
        clock.reset();clock.anchor(500,0,true,2);
        clock.sample(5500,10000,60000,false,2,true,false);
        clock.sample(50000,10000,60000,false,2,true,false);
        assert clock.takeSeconds(true)==5;
        clock.reset();clock.anchor(0,0,true,1);
        assert (clock.sample(5000,4980,12000,true,1,false,false)&ListenClock.START)!=0;
        assert clock.takeSeconds(false)==0;
        clock.sample(5760,5740,12000,false,1,true,false);
        assert clock.takeSeconds(true)==5;
        clock.sample(5761,5740,12000,false,1,true,false);
        assert clock.takeSeconds(true)==0;
        clock.sample(9000,5740,12000,true,1,false,false);
        assert (clock.sample(11400,8140,12000,false,1,true,false)&ListenClock.START)==0;
        assert clock.takeSeconds(true)==3;
        System.out.println("OK 16 download policy cases, metered network limits, data saver, audio recovery, offline backoff, listening clock, pause, seek, speed, completion and skip");
    }
}
