package io.github.boxhibi.nyxbox;

import android.os.SystemClock;
import androidx.media3.common.C;
import androidx.media3.exoplayer.audio.TeeAudioProcessor;
import java.nio.*;
import java.util.Arrays;
import java.util.concurrent.*;

/** Logarithmic frequency bank on decoded samples. No microphone or session capture. */
final class Meter implements TeeAudioProcessor.AudioBufferSink {
    private final float[] samples=new float[2048];
    private final ExecutorService analysis=Executors.newSingleThreadExecutor();
    private final float[] frame=new float[2048];
    private volatile boolean busy;
    private volatile int generation;
    private double[] coeff=new double[32];
    private long requested;
    void close(){listening=false;generation++;analysis.shutdownNow();}
    Meter(){
        for(int n=0;n<2048;n++)window[n]=(float)(.5-.5*Math.cos(2*Math.PI*n/2047));
    }
    private final float[] window=new float[2048];
    private int stride,cursor;
    volatile boolean listening,bubble;
    volatile int[] levels=new int[32];
    volatile long captured;
    @Override public void flush(int rate,int channels,int encoding){
        stride=encoding==C.ENCODING_PCM_16BIT?channels*2:0;
        cursor=0;Arrays.fill(samples,0);levels=new int[32];
        generation++;requested=0;
        coeff=new double[32];
        if(rate>0)for(int k=0;k<32;k++)coeff[k]=2*Math.cos(2*Math.PI*Math.min(rate*.45,50*Math.pow(300,k/31.0))/rate);
    }
    @Override public void handleBuffer(ByteBuffer source){
        if(stride<=0||!(listening||bubble))return;
        ByteBuffer b=source.duplicate().order(ByteOrder.nativeOrder());
        for(int p=Math.max(b.position(),b.limit()-2048*stride);p+stride<=b.limit();p+=stride){
            float mono=0;
            for(int c=0;c<stride;c+=2)mono+=b.getShort(p+c);
            samples[cursor++ & 2047]=mono/(stride*16384f);
        }
        long now=SystemClock.elapsedRealtime();
        // A visual frame can be skipped. Never run the frequency bank on Media3's audio thread.
        if(busy||now-requested<50||analysis.isShutdown())return;
        busy=true;requested=now;
        int split=cursor&2047,ticket=generation;
        System.arraycopy(samples,split,frame,0,2048-split);
        System.arraycopy(samples,0,frame,2048-split,split);
        double[] bank=coeff;
        try{analysis.execute(()->{
            try{if((listening||bubble)&&ticket==generation)analyze(bank,ticket,now);}
            finally{busy=false;}
        });}catch(RejectedExecutionException stopped){busy=false;}
    }
    private void analyze(double[] bank,int ticket,long now){
        int[] out=new int[32];
        for(int k=0;k<32;k++){
            double a=0,b1=0,q=bank[k];
            for(int n=0;n<2048;n++){
                double v=window[n]*frame[n]+q*a-b1;
                b1=a;a=v;
            }
            double energy=Math.max(0,a*a+b1*b1-q*a*b1);
            out[k]=(int)Math.min(100,Math.max(0,100+14*Math.log10(energy/(512*512)+1e-10)));
        }
        if(ticket==generation&&listening){levels=out;captured=now;}
    }
}
