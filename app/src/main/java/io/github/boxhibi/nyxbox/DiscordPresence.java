package io.github.boxhibi.nyxbox;

import android.app.Activity;
import android.os.SystemClock;
import java.nio.charset.StandardCharsets;
import com.discord.socialsdk.DiscordSocialSdkInit;

/** Publish from the media session, including when the WebView is paused. Main looper only. */
final class DiscordPresence {
    private static native void publish(byte[] title,byte[] artist,byte[] cover,long start,long end);
    private static native int pump();
    private static native void release();
    private final Deck d;
    private boolean ready,running,failed,reported;
    private String last="";
    private long since,expires,nextRetry;
    private int ticks;
    DiscordPresence(Deck deck){d=deck;}
    boolean available(){return !failed;}
    void configure(Activity host,boolean enabled,long expiry){
        if(!enabled||failed){clear();ready=false;return;}
        try{
            DiscordSocialSdkInit.setEngineActivity(host);
            System.loadLibrary("nextbox_presence");
            expires=expiry;ready=true;sync();
        }catch(RuntimeException|LinkageError e){unavailable();}
    }
    private static byte[] utf8(String text){
        String s=text.replace("\0","").trim();
        if(s.length()>128)s=s.substring(0,s.offsetByCodePoints(0,Math.min(120,s.codePointCount(0,s.length()))));
        while(s.getBytes(StandardCharsets.UTF_8).length>120)s=s.substring(0,s.offsetByCodePoints(s.length(),-1));
        return s.getBytes(StandardCharsets.UTF_8);
    }
    // Use the public thumbnail from the queue, never a local media URI or signed query.
    static String artwork(String source,String id){
        try{
            java.net.URI uri=java.net.URI.create(source);
            String host=uri.getHost();
            if(host!=null&&"https".equalsIgnoreCase(uri.getScheme())&&uri.getRawUserInfo()==null&&uri.getPort()==-1
                    &&host.toLowerCase(java.util.Locale.ROOT).matches("([a-z0-9-]+\\.)*(ytimg\\.com|googleusercontent\\.com|ggpht\\.com|sndcdn\\.com|bcbits\\.com|mzstatic\\.com|scdn\\.co)")){
                String path=uri.getRawPath();
                if(path!=null&&path.length()>1&&path.length()+host.length()+8<=512)
                    return "https://"+host+path;
            }
        }catch(IllegalArgumentException ignored){}
        if(id!=null){
            var m=java.util.regex.Pattern.compile("^https://(?:(?:(?:www|music|m)\\.)?youtube\\.com/(?:watch\\?v=|shorts/)|youtu\\.be/)([\\w-]{11})(?:[?&#].*)?$").matcher(id);
            if(m.matches())return "https://i.ytimg.com/vi/"+m.group(1)+"/hqdefault.jpg";
        }
        return "";
    }
    private String artwork(){
        try{return artwork(d.at(d.player.getCurrentMediaItemIndex()).optString("cover"),d.current());}
        catch(Exception ignored){return "";}
    }
    private void unavailable(){
        clear();ready=false;failed=true;
        d.notifyUi("No se pudo iniciar la actividad de Discord en este dispositivo.");
    }
    void sync(){
        if(!ready)return;
        long now=System.currentTimeMillis();
        var p=d.player;
        if(expires<=now||d.privateListening||!p.isPlaying()||d.liveRadio()||d.current().isEmpty()){clear();return;}
        var m=p.getMediaMetadata();
        if(m.title==null||m.title.length()==0){clear();return;}
        String title=m.title.toString(),artist=m.artist==null?"":m.artist.toString();
        long pos=Math.max(0,p.getCurrentPosition()),dur=p.getDuration();
        double rate=Math.max(.05,p.getPlaybackParameters().speed);
        long start=now-Math.round(pos/rate);
        String cover=artwork();
        String key=cover+"\n"+d.current()+"\n"+title+"\n"+artist+"\n"+dur+"\n"+rate;
        if(running&&key.equals(last)&&Math.abs(start-since)<1500)return;
        try{
            publish(utf8(title),utf8(artist),cover.getBytes(StandardCharsets.UTF_8),start,dur>pos?start+Math.round(dur/rate):0);
            last=key;since=start;ticks=0;nextRetry=SystemClock.elapsedRealtime()+45000;
            if(!running){running=true;d.main.post(tick);}
        }catch(RuntimeException|LinkageError e){unavailable();}
    }
    private final Runnable tick=new Runnable(){
        public void run(){
            if(!running)return;
            if(expires<=System.currentTimeMillis()||d.privateListening){clear();return;}
            try{
                int result=pump();
                if(result<0){
                    if(!reported){reported=true;d.notifyUi("Discord no aceptó la actividad. Comprueba la sesión en la app de Discord.");}
                    if(SystemClock.elapsedRealtime()>=nextRetry){last="";sync();}
                }else if(result>0)reported=false;
                if(running)d.main.postDelayed(this,++ticks<24?100:750);
            }catch(RuntimeException|LinkageError e){unavailable();}
        }
    };
    void clear(){
        d.main.removeCallbacks(tick);
        if(running)try{release();}catch(RuntimeException|LinkageError ignored){}
        last="";running=false;reported=false;
    }
}
