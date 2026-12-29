package io.github.boxhibi.nyxbox;

import org.json.JSONObject;
import android.os.Handler;
import android.os.Looper;
import java.nio.charset.StandardCharsets;

/** Optional native companion built only with the official Discord SDK. */
final class DiscordPresence {
    private static native void publish(byte[] title,byte[] artist,long start,long end);
    private static native void pump();
    private static native void release();
    private static final boolean loaded=load();
    private static boolean load(){
        try{System.loadLibrary("nextbox_presence");return true;}
        catch(LinkageError unavailable){return false;}
    }
    private final Handler handler=new Handler(Looper.getMainLooper());
    private boolean running;
    private final Runnable tick=new Runnable(){
        public void run(){if(running){pump();handler.postDelayed(this,100);}}
    };
    boolean available(){return loaded;}
    private byte[] utf8(String text){
        String s=text.replace("\0","").trim();
        while(s.getBytes(StandardCharsets.UTF_8).length>120)s=s.substring(0,s.offsetByCodePoints(s.length(),-1));
        return s.getBytes(StandardCharsets.UTF_8);
    }
    void update(JSONObject data){
        if(!loaded)return;
        long start=data.optLong("start")/1000,duration=data.optLong("duration")/1000;
        publish(utf8(data.optString("title")),utf8(data.optString("artist")),start,duration>0?start+duration:0);
        if(!running){running=true;handler.post(tick);}
    }
    void clear(){
        if(running){running=false;handler.removeCallbacks(tick);release();}
    }
}
