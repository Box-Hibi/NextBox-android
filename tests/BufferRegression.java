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
        assert NetworkPolicy.warmBytes(true,true,35000,190000,1500000)==192*1024;
        assert NetworkPolicy.warmBytes(true,false,35000,190000,1500000)==384*1024;
        assert NetworkPolicy.warmBytes(true,false,5000,190000,1500000)==0;
        assert NetworkPolicy.warmBytes(false,false,35000,190000,1500000)>0;
        assert NetworkPolicy.economy(false,true,100000,200,true);
        System.out.println("OK current audio priority, progress and stalls");
    }
}
