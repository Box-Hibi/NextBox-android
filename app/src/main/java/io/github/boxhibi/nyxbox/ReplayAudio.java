package io.github.boxhibi.nyxbox;

import android.net.Uri;
import androidx.media3.common.*;
import androidx.media3.datasource.cache.CacheDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.ProgressiveMediaSource;
import java.util.Calendar;
import org.json.*;

/** The featured track uses the same source policy as regular playback. The main player retains its queue, position and listening statistics. */
final class ReplayAudio {
    final MainActivity host;
    ExoPlayer clip;
    int request;
    JSONObject remaining;
    boolean resume;
    String saved="",active="";
    int revision;
    long deadline;
    boolean expired,open;
    private float sleepGain=1,clipGain=1;
    void sleep(float gain,boolean ended){
        if(ended&&open){
            expired=true;resume=false;pause();signal("");return;
        }
        sleepGain=gain;
        if(clip!=null)clip.setVolume(clipGain*gain);
    }
    ReplayAudio(MainActivity h){host=h;}
    void handle(JSONObject data){
        String mode=data.optString("mode");
        if(mode.equals("end")){end(true);return;}
        if(expired)return;
        open=true;
        if(mode.equals("pause")||!host.visible()){pause();return;}
        if(Calendar.getInstance().get(Calendar.MONTH)!=Calendar.DECEMBER){end(true);return;}
        preview(data);
    }
    void preview(JSONObject data){
        JSONArray items=data.optJSONArray("ids");
        if(items==null)return;
        int ticket=++request;
        Deck deck=host.deck;
        String previous=active;
        boolean online=deck.connected()&&!FeaturePolicy.blocked("streaming")&&deck.output==null;
        remaining=null;
        host.io.execute(()->{
            String fallback="";
            ProgressiveMediaSource other=null;boolean fromStart=false;int chosen=-1;
            for(int i=0;i<Math.min(32,items.length());i++){
                String id=items.optString(i);
                if(id.isEmpty()||id.length()>4096)continue;
                try{
                    Uri uri=deck.vault.local(id);boolean head=false;
                    ProgressiveMediaSource src;
                    if(uri!=null){
                        src=new ProgressiveMediaSource.Factory(new androidx.media3.datasource.DefaultDataSource.Factory(host))
                            .createMediaSource(MediaItem.fromUri(uri));
                    }else{
                        var hit=deck.disk.complete(id);
                        if(hit==null&&online&&Catalog.supported(id)){
                            Uri address=new Uri.Builder().scheme("nyx").authority("audio").appendQueryParameter("id",id).build();
                            src=new ProgressiveMediaSource.Factory(deck.playbackSources).createMediaSource(MediaItem.fromUri(address));
                        }else{
                            if(hit==null){hit=deck.disk.preview(id);head=true;}
                            if(hit==null)continue;
                            var local=new CacheDataSource.Factory().setCache(Deck.mediaCache);
                            src=new ProgressiveMediaSource.Factory(local).createMediaSource(new MediaItem.Builder()
                                .setUri(hit.url).setCustomCacheKey(hit.key).build());
                        }
                    }
                    fallback=id;other=src;fromStart=head;chosen=i;
                    if(data.optBoolean("exact")||!id.equals(previous))break;
                }catch(Exception ignored){}
            }
            String selected=fallback;var source=other;boolean head=fromStart;
            JSONArray rest=new JSONArray();
            for(int r=chosen+1;r<Math.min(items.length(),5);r++)rest.put(items.optString(r));
            host.main.post(()->{
                if(request!=ticket||deck!=host.deck||!host.visible()||deck.output!=null)return;
                try{if(rest.length()>0)remaining=new JSONObject().put("ids",rest).put("exact",true);}catch(JSONException ignored){}
                if(source==null){pause();signal("");return;}
                if(clip!=null&&deck.player.getPlayWhenReady()){end(false);signal("");return;}
                if(clip==null){
                    saved=deck.current();revision=deck.rev;deadline=deck.sleepDisplay();
                    resume=deck.player.getPlayWhenReady()&&deck.player.getPlaybackState()!=Player.STATE_ENDED;
                    if(resume)deck.player.pause();
                    clip=new ExoPlayer.Builder(host).setAudioAttributes(AudioAttributes.DEFAULT,true)
                        .setHandleAudioBecomingNoisy(true).build();
                    clip.addListener(new Player.Listener(){
                        @Override public void onPlayerError(PlaybackException e){
                            if(clip==null)return;
                            JSONObject next=remaining;remaining=null;pause();active="";
                            if(next!=null&&open&&host.visible()&&!expired)preview(next);else signal("");
                        }
                        @Override public void onIsPlayingChanged(boolean playing){
                            if(playing&&clip!=null){
                                if(host.deck!=null)host.deck.refreshSleep();
                                ramp(clip,request,0,1,0,null);
                            }
                        }
                    });
                    clip.setRepeatMode(Player.REPEAT_MODE_ONE);
                }
                ExoPlayer p=clip;
                Runnable start=()->{
                    p.setVolume(0);
                    if(!active.equals(selected)){
                        active=selected;
                        p.setMediaSource(source,head?0:Math.max(0,Math.min(45000L,data.optJSONObject("offsets")==null?0:data.optJSONObject("offsets").optLong(selected,0))));
                        p.prepare();
                    }
                    signal(selected);p.play();
                    if(p.isPlaying())ramp(p,ticket,0,1,0,null);
                };
                if(p.isPlaying()&&!active.equals(selected))ramp(p,ticket,p.getVolume(),0,0,start);
                else start.run();
            });
        });
    }
    void signal(String id){host.event("replayTrack",id);}
    void ramp(ExoPlayer player,int ticket,float from,float target,int step,Runnable done){
        if(clip!=player||ticket!=request||host.deck==null)return;
        float to=target*host.deck.mix.level()*.008f;
        clipGain=from+(to-from)*step/10f;player.setVolume(clipGain*sleepGain);
        if(step<10)host.main.postDelayed(()->ramp(player,ticket,from,target,step+1,done),24);
        else if(done!=null)done.run();
    }
    void pause(){
        request++;remaining=null;
        if(clip!=null)clip.pause();
    }
    void end(boolean restore){
        open=false;expired=false;sleepGain=1;pause();
        if(clip==null)return;
        clip.release();clip=null;active="";
        Deck d=host.deck;
        if(restore&&resume&&d!=null&&revision==d.rev&&saved.equals(d.current())&&
            (deadline<=0||System.currentTimeMillis()<deadline)&&!d.player.getPlayWhenReady())d.play();
        resume=false;
    }
}
