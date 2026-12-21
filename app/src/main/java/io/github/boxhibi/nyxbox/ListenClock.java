package io.github.boxhibi.nyxbox;

/** Samples the audio clock only. No dependency on a visible Activity or a WebView timer. */
final class ListenClock {
    static final int START=1, BOOKMARK=2, FINISHED=4, SKIP=8;
    long position,duration,heard;
    private long previous,unreported,lastBookmark;
    private boolean active,started,completed;
    private float speed=1;
    void reset(){
        position=duration=heard=previous=unreported=lastBookmark=0;
        started=completed=active=false;
        speed=1;
    }
    void anchor(long now,long pos,boolean playing,float rate){
        previous=now;position=Math.max(0,pos);active=playing;speed=rate;
    }
    int sample(long now,long pos,long length,boolean playing,float rate,boolean flush,boolean skip){
        if(length>0)duration=length;
        long delta=pos-position;
        long wall=Math.max(0,now-previous);
        // A seek, an unreported pause or a frozen position is not listening time.
        if(active&&delta>0&&wall>0&&delta<=wall*speed+750){
            heard+=delta;
            unreported+=Math.min(wall,Math.round(delta/(double)Math.max(.1f,speed)));
        }
        anchor(now,pos,playing,rate);
        int flags=0;
        if(!started&&heard>=1000){started=true;flags|=START;}
        if(!started)return flags;
        if(duration>=30000&&!completed&&heard>=duration*.85){
            completed=true;flags|=FINISHED;
        }
        if(skip&&!completed&&heard<30000&&heard<duration/2)flags|=SKIP;
        long mark=bookmark();
        if(mark!=lastBookmark&&(mark==0||flush||Math.abs(mark-lastBookmark)>=15000)){
            lastBookmark=mark;flags|=BOOKMARK;
        }
        if(duration>0&&duration-position<12000&&(flags&(START|FINISHED))!=0)flags|=BOOKMARK;
        return flags;
    }
    long bookmark(){return position>=15000&&duration-position>=12000?position:0;}
    long takeSeconds(boolean flush){
        if(!flush&&unreported<15000)return 0;
        long seconds=unreported/1000;unreported%=1000;
        return seconds;
    }
}