package io.github.boxhibi.nyxbox;

import androidx.media3.common.MediaItem;
import androidx.media3.common.Player;
import org.json.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.*;

/** Extend the real player queue even when Android has suspended the WebView. */
final class Endless {
    private final Deck deck;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final LinkedHashSet<String> recent=new LinkedHashSet<>();
    private Future<?> pending;
    private int generation;
    private final Runnable check=this::fill;
    boolean enabled,flow,empty;
    private static final Pattern VIDEO=Pattern.compile("[?&]v=([a-zA-Z0-9_-]{11})(?:[&#]|$)");

    Endless(Deck deck){this.deck=deck;}
    void reset(boolean flow){
        cancel();recent.clear();this.flow=flow;
    }
    void cancel(){
        generation++;empty=false;
        deck.main.removeCallbacks(check);
        if(pending!=null)pending.cancel(true);
        pending=null;
    }
    void close(){cancel();worker.shutdownNow();}
    void schedule(){
        if(!enabled||worker.isShutdown())return;
        deck.main.removeCallbacks(check);
        deck.main.postDelayed(check,350);
    }
    boolean paused(){
        return flow||deck.liveRadio()||deck.radio.active||deck.endTrack||deck.player.getShuffleModeEnabled()
            ||deck.player.getRepeatMode()!=Player.REPEAT_MODE_OFF;
    }
    private boolean eligible(){
        Player p=deck.player;
        return enabled&&!paused()&&p.getPlayWhenReady()&&p.getMediaItemCount()>0
            &&p.getMediaItemCount()-p.getCurrentMediaItemIndex()<=4;
    }
    private boolean online(){
        return deck.connected()&&!FeaturePolicy.blocked("streaming")&&!"local".equals(deck.prefs.getString("voiceSource","yt"));
    }
    private void fill(){
        if(!eligible()||pending!=null||worker.isShutdown()||deck.player.getPlaybackState()==Player.STATE_ENDED)return;
        int ticket=++generation,version=deck.rev;
        boolean remote=online();
        List<MediaItem> snapshot=new ArrayList<>();
        for(int i=0;i<deck.player.getMediaItemCount();i++)snapshot.add(deck.player.getMediaItemAt(i));
        Set<String> avoid=new HashSet<>(recent);
        pending=worker.submit(()->{
            List<JSONObject> result=new ArrayList<>();
            try{
                for(MediaItem item:snapshot)avoid.add(item.mediaId);
                JSONObject seed=track(snapshot.get(snapshot.size()-1));
                for(int i=Math.max(0,snapshot.size()-80);i<snapshot.size();i++)avoid.add(key(track(snapshot.get(i))));
                Matcher match=VIDEO.matcher(seed.optString("id"));
                JSONArray station=new JSONArray();
                if(remote&&match.find()){
                    try{station=MusicFeed.radio(match.group(1));}catch(Exception|LinkageError ignored){}
                }
                if(Thread.currentThread().isInterrupted())return;
                JSONObject taste=ProfileStore.open(deck).taste();
                result.addAll(rank(seed,station,avoid,taste,true));
                if(result.size()<4)result.addAll(rank(seed,deck.vault.library(),avoid,taste,false));
            }catch(Exception ignored){}
            if(!Thread.currentThread().isInterrupted())deck.main.post(()->append(ticket,version,remote,result));
        });
    }
    private static JSONObject track(MediaItem item)throws Exception{
        return new JSONObject((String)item.localConfiguration.tag);
    }
    private void append(int ticket,int version,boolean remote,List<JSONObject> tracks){
        if(ticket!=generation||worker.isShutdown())return;
        pending=null;
        if(!eligible())return;
        if(version!=deck.rev||remote!=online()){schedule();return;}
        Player p=deck.player;
        int n=p.getMediaItemCount(),i=p.getCurrentMediaItemIndex();
        List<MediaItem> more=new ArrayList<>();
        for(JSONObject t:tracks){
            try{more.add(deck.item(t,false));}catch(Exception ignored){}
            if(more.size()==12)break;
        }
        empty=more.isEmpty();
        if(empty){deck.changed();return;}
        // Remember discarded songs across batches, without retaining their artwork.
        for(int k=Math.max(0,n-80);k<n;k++){
            MediaItem item=p.getMediaItemAt(k);
            recent.add(item.mediaId);
            try{recent.add(key(track(item)));}catch(Exception ignored){}
        }
        while(recent.size()>160)recent.remove(recent.iterator().next());
        boolean ended=p.getPlaybackState()==Player.STATE_ENDED;
        p.addMediaItems(more);
        if(ended)p.seekToDefaultPosition(n);
        if(i>24)p.removeMediaItems(0,i-24);
    }

    private static String normalize(String text){
        return java.text.Normalizer.normalize(text.toLowerCase(Locale.ROOT),java.text.Normalizer.Form.NFD)
            .replaceAll("\\p{M}+","").replaceAll("[^\\p{L}\\p{N}]+"," ").trim();
    }
    private static String artist(JSONObject t){
        return normalize(t.optString("artist").replaceFirst("(?i) - topic$","").split("(?i),| & | x | feat[.]? ",2)[0]);
    }
    private static String key(JSONObject t){
        return artist(t)+"|"+normalize(Titles.compact(t.optString("title"),t.optString("artist")));
    }
    private static final Pattern STYLE=Pattern.compile("\\b(salsa|bachata|merengue|vallenato|cumbia|reggaeton|dembow|bolero|tango|ranchera|corrido|phonk|jazz|metal|reggae|techno|house|dubstep|trap|rock|pop|rap|edm|blues|country|classical|folk|instrumental)\\b");
    private static String style(JSONObject t){
        Matcher m=STYLE.matcher(HibiWords.clean(t.optString("genre")+" "+t.optString("title")+" "+t.optString("album")));
        return m.find()?m.group():"";
    }
    private static Set<String> artists(JSONObject prefs,String name){
        Set<String> out=new HashSet<>();
        JSONArray data=prefs.optJSONArray(name);
        if(data!=null)for(int i=0;i<data.length();i++)out.add(normalize(data.optString(i)));
        return out;
    }
    static List<JSONObject> rank(JSONObject seed,JSONArray items,Set<String> avoid,JSONObject taste,boolean station){
        String base=artist(seed),genre=style(seed),mode=taste.optString("discovery","new");
        Set<String> preferred=artists(taste,"preferred"),known=artists(taste,"followed");
        known.addAll(preferred);
        JSONArray hidden=taste.optJSONArray("hiddenTracks"),history=taste.optJSONArray("history");
        if(hidden!=null)for(int i=0;i<hidden.length();i++)avoid.add(hidden.optString(i));
        Set<String> played=new HashSet<>();
        if(history!=null)for(int i=0;i<Math.min(50,history.length());i++){
            JSONObject t=history.optJSONObject(i);if(t==null)continue;
            known.add(artist(t));if(i<16)played.add(key(t));
        }
        JSONObject skips=taste.optJSONObject("skips"),finished=taste.optJSONObject("finished");
        avoid.add(key(seed));avoid.add(seed.optString("id"));
        class Pick {
            final JSONObject song;final String by;final double score;
            Pick(JSONObject t,String a,double s){song=t;by=a;score=s;}
        }
        List<Pick> choices=new ArrayList<>();
        for(int i=0;i<items.length();i++){
            JSONObject t=items.optJSONObject(i);
            if(t==null||!"song".equals(t.optString("kind"))||t.optString("title").isEmpty())continue;
            String id=t.optString("id");
            if(avoid.contains(id)||!(id.startsWith("content://")||Catalog.supported(id)))continue;
            if(taste.optBoolean("hideClips")&&t.optBoolean("clip"))continue;
            int skipped=skips==null?0:skips.optInt(id);
            if(skipped>=3)continue;
            String by=artist(t),tag=style(t);
            boolean same=!base.isEmpty()&&by.equals(base),match=!genre.isEmpty()&&genre.equals(tag);
            if(!same&&taste.optBoolean("artistMix")||!genre.isEmpty()&&!tag.isEmpty()&&!match)continue;
            String k=key(t);if(avoid.contains(k))continue;
            boolean familiar=known.contains(by);
            double score=(station?18/(1+i/9.0):0)+(match?5:0)+(same?2:0)+(preferred.contains(by)?2:0)
                +((familiar?"familiar":"new").equals(mode)?3:0)+(finished==null?0:Math.min(2,finished.optInt(id)))
                -(played.contains(k)?10:0)-5*skipped;
            choices.add(new Pick(t,by,score));
        }
        choices.sort((a,b)->Double.compare(b.score,a.score));
        List<JSONObject> out=new ArrayList<>();
        String last=base,previous="";
        while(!choices.isEmpty()&&out.size()<12){
            int best=0;
            for(int i=0;i<choices.size();i++){
                Pick p=choices.get(i);
                if(p.score<choices.get(0).score-5)break;
                if(!last.equals(p.by)&&!previous.equals(p.by)){best=i;break;}
            }
            Pick pick=choices.remove(best);
            String k=key(pick.song),id=pick.song.optString("id");
            if(avoid.contains(k)||avoid.contains(id))continue;
            avoid.add(k);avoid.add(id);out.add(pick.song);
            previous=last;last=pick.by;
        }
        return out;
    }
}
