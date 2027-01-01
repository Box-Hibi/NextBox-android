package io.github.boxhibi.nyxbox;

import android.content.SharedPreferences;
import androidx.media3.common.C;
import androidx.media3.datasource.cache.*;
import java.util.*;
import org.json.*;

/** Keep the actual play history and queued recordings, not a count of cache fragments. */
final class SongCache {
    static final long MB=1024L*1024;
    static final class Limit implements CacheEvictor {
        private final TreeSet<CacheSpan> spans=new TreeSet<>((a,b)->{
            int c=Long.compare(a.lastTouchTimestamp,b.lastTouchTimestamp);
            return c==0?a.compareTo(b):c;
        });
        private long used;
        volatile long max=512*MB;
        @Override public boolean requiresCacheSpanTouches(){return true;}
        @Override public void onCacheInitialized(){}
        @Override public void onStartFile(Cache c,String key,long position,long length){
            if(length!=C.LENGTH_UNSET)trim(c,Math.min(length,5*MB));
        }
        @Override public void onSpanRemoved(Cache c,CacheSpan s){if(spans.remove(s))used-=s.length;}
        @Override public void onSpanAdded(Cache c,CacheSpan s){if(spans.add(s))used+=s.length;trim(c,0);}
        @Override public void onSpanTouched(Cache c,CacheSpan old,CacheSpan fresh){onSpanRemoved(c,old);onSpanAdded(c,fresh);}
        void trim(Cache c,long pending){
            while(used+pending>max&&!spans.isEmpty()){
                CacheSpan first=spans.first();
                c.removeSpan(first);
                if(spans.remove(first))used-=first.length;
            }
        }
    }
    private final SimpleCache cache;
    private final Limit budget;
    private final SharedPreferences index;
    private final ArrayDeque<String> history=new ArrayDeque<>();
    private final Map<String,String> keys=new HashMap<>();
    private volatile Set<String> keep=Collections.emptySet();
    private String playing="";
    // Retain existing spans for the five most listened-to tracks within the normal LRU budget.
    // No new audio is requested by this preference.
    private final Set<String> replay=new HashSet<>();
    synchronized void replayTop(JSONArray top){
        replay.clear();
        for(int i=0;top!=null&&i<top.length()&&replay.size()<5;i++){
            String id=top.optString(i);
            if(id.startsWith("https://")&&id.length()<=1500)replay.add(id);
        }
        index.edit().putStringSet("replay",new HashSet<>(replay)).apply();
    }
    synchronized Catalog.Source preview(String id){
        String key=keys.get(id);
        if(key==null||cachedStart(id)<256*1024)return null;
        return new Catalog.Source("https://nextbox.invalid/cached","cache",0,key);
    }
    private boolean dropAfterPlayback;
    volatile int past;
    SongCache(Deck deck,SimpleCache disk,Limit budget){
        cache=disk;this.budget=budget;
        index=deck.getSharedPreferences("window",0);
        replay.addAll(index.getStringSet("replay",Collections.emptySet()));
        past=index.getInt("past",5);
        budget.max=(long)index.getInt("size",512)*MB;
        try{
            JSONObject saved=new JSONObject(index.getString("keys","{}"));
            for(Iterator<String> i=saved.keys();i.hasNext();){String id=i.next();keys.put(id,saved.getString(id));}
            JSONArray before=new JSONArray(index.getString("previous","[]"));
            for(int i=0;i<before.length();i++)history.add(before.getString(i));
            playing=index.getString("current","");
        }catch(Exception ignored){}
    }
    void configure(int previous,int size){
        past=Math.max(0,Math.min(25,previous));
        int cap=Math.max(64,Math.min(5120,size));
        budget.max=cap*MB;
        index.edit().putInt("past",past).putInt("size",cap).apply();
    }
    synchronized void window(String current,List<String> upcoming){
        int previousCount=history.size();
        if(!playing.equals(current)){
            if(!playing.isEmpty()&&!dropAfterPlayback){
                history.remove(playing);history.addFirst(playing);
            }
            dropAfterPlayback=false;
        }
        boolean moved=!playing.equals(current);
        playing=current;history.remove(current);
        while(history.size()>past)history.removeLast();
        Set<String> next=new HashSet<>(history);next.add(current);next.addAll(upcoming);
        if(!moved&&previousCount==history.size()&&next.equals(keep))return;
        keep=next;
        index.edit().putString("previous",new JSONArray(history).toString()).putString("current",playing).apply();
    }
    synchronized void remember(String id,String key){
        if(key.equals(keys.put(id,key)))return;
        index.edit().putString("keys",new JSONObject(keys).toString()).apply();
    }
    long length(String id,String key){
        long n=ContentMetadata.getContentLength(cache.getContentMetadata(key));
        if(n<=0&&key.startsWith(id+"|")){
            try{n=Long.parseLong(key.substring(key.lastIndexOf('|')+1));}catch(NumberFormatException ignored){}
        }
        return n;
    }
    // A queue can contain thousands of items. Only inspect the bounded cache index.
    synchronized List<String> indexedTracks(){return new ArrayList<>(keys.keySet());}
    synchronized long knownLength(String id){
        String key=keys.get(id);
        return key==null?-1:length(id,key);
    }
    synchronized long cachedStart(String id){
        String key=keys.get(id);
        if(key==null)return 0;
        long n=length(id,key);
        long bytes=Math.max(0,cache.getCachedLength(key,0,n>0?n:Long.MAX_VALUE));
        return n>0&&bytes>=n?-1:bytes;
    }
    synchronized Catalog.Source complete(String id){
        String key=keys.get(id);
        if(key==null)return null;
        long len=length(id,key);
        // A partial recording still needs the provider. Do not keep an expired stream URL.
        if(len<=0||!cache.isCached(key,0,len))return null;
        if(ContentMetadata.getContentLength(cache.getContentMetadata(key))!=len){
            // ExoPlayer must see EOF at this exact byte, including on an offline replay.
            try{cache.applyContentMetadataMutations(key,ContentMetadataMutations.setContentLength(new ContentMetadataMutations(),len));}
            catch(Cache.CacheException e){return null;}
        }
        return new Catalog.Source("https://nextbox.invalid/cached","cache",0,key);
    }
    void trim(boolean clear){trim(clear,false);}
    void trim(boolean clear,boolean protect){
        Set<String> unused=new HashSet<>(cache.getKeys());
        synchronized(this){
            if(clear){
                // Never tear the current offline recording out from under the reader.
                dropAfterPlayback=protect;
                if(protect)keys.keySet().retainAll(Collections.singleton(playing));else keys.clear();
                history.clear();index.edit().remove("previous").apply();
            }
            HashSet<String> retained=new HashSet<>(keep);
            if(!clear)retained.addAll(replay);else replayTop(null);
            boolean changed=clear||keys.keySet().retainAll(retained);
            unused.removeAll(keys.values());
            if(changed)index.edit().putString("keys",new JSONObject(keys).toString()).apply();
        }
        for(String key:unused){
            synchronized(this){
                if(!keys.containsValue(key))cache.removeResource(key);
            }
        }
        synchronized(cache){budget.trim(cache,0);}
    }
    long used(){return cache.getCacheSpace();}
    int limit(){return (int)(budget.max/MB);}
}
