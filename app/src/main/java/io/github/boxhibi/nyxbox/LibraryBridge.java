package io.github.boxhibi.nyxbox;

import android.os.Process;
import android.os.Bundle;
import androidx.media3.common.*;
import androidx.media3.session.*;
import androidx.media3.session.MediaSession.ControllerInfo;
import androidx.media3.session.MediaLibraryService.MediaLibrarySession;
import androidx.media3.session.MediaLibraryService.LibraryParams;
import com.google.common.collect.ImmutableList;
import com.google.common.util.concurrent.*;
import org.json.*;
import java.util.*;
import java.util.concurrent.*;

/** Browser requests run off the player thread. Never use caller-supplied stream URLs. */
final class LibraryBridge implements MediaLibrarySession.Callback {
    final Deck deck;
    final ListeningExecutorService workers=MoreExecutors.listeningDecorator(Executors.newFixedThreadPool(2));
    final android.util.LruCache<String,JSONObject> resolved=new android.util.LruCache<>(300);
    final android.util.LruCache<String,JSONArray> searches=new android.util.LruCache<>(8);
    static final String ROOT="nyx:root",LOCAL="nyx:local",OFFLINE="nyx:saved",FAV="nyx:favorites";
    LibraryBridge(Deck deck){this.deck=deck;}
    void close(){workers.shutdownNow();}
    private boolean allowed(ControllerInfo c){return c.getUid()==Process.myUid()||c.isTrusted();}
    @Override public void onPlayerInteractionFinished(MediaSession session,ControllerInfo controller,Player.Commands commands){
        // A framework STOP leaves ExoPlayer idle but can preserve playWhenReady.
        // Respect the stop and let the next explicit play prepare the same item.
        if(commands.contains(Player.COMMAND_STOP)&&!commands.contains(Player.COMMAND_PLAY_PAUSE)
            &&deck.player.getPlaybackState()==Player.STATE_IDLE&&deck.player.getPlayWhenReady()){
            deck.player.pause();
        }
    }
    static final SessionCommand HEART=new SessionCommand("nextbox.favorite",Bundle.EMPTY);
    static final SessionCommand REPEAT=new SessionCommand("nextbox.repeat",Bundle.EMPTY);
    private int lastHeart=-1,lastRepeat=-1;
    private Set<String> liked=new HashSet<>();
    private JSONObject pendingLikes=new JSONObject();
    private int serial;

    void loadFavorites(){
        liked=new HashSet<>(deck.prefs.getStringSet("favoriteIds",Collections.emptySet()));
        serial=deck.prefs.getInt("favoriteSerial",0);
        try{pendingLikes=new JSONObject(deck.prefs.getString("favoriteChanges","{}"));}catch(JSONException ignored){}
        if(!deck.prefs.contains("favoriteIds")){
            JSONArray list=favorites();
            for(int i=0;i<list.length();i++)liked.add(list.optJSONObject(i).optString("id"));
        }
    }
    void buttons(){
        String id=deck.current();
        boolean song=!deck.liveRadio()&&!id.isEmpty()&&!id.startsWith("live:");
        int heart=song?(liked.contains(id)?1:0):-1,repeat=song?deck.player.getRepeatMode():-1;
        if(heart==lastHeart&&repeat==lastRepeat)return;
        lastHeart=heart;lastRepeat=repeat;
        if(!song){deck.session.setMediaButtonPreferences(Collections.emptyList());return;}
        int icon=repeat==1?R.drawable.repeat_one:repeat==2?R.drawable.repeat_all:R.drawable.repeat_off;
        deck.session.setMediaButtonPreferences(ImmutableList.of(
            new CommandButton.Builder(heart==1?CommandButton.ICON_HEART_FILLED:CommandButton.ICON_HEART_UNFILLED)
                .setSlots(CommandButton.SLOT_OVERFLOW).setSessionCommand(HEART)
                .setDisplayName(heart==1?"Quitar de favoritos":"Añadir a favoritos").build(),
            new CommandButton.Builder(CommandButton.ICON_UNDEFINED).setCustomIconResId(icon).setSlots(CommandButton.SLOT_OVERFLOW).setSessionCommand(REPEAT)
                .setDisplayName(repeat==1?"Repetir todas":repeat==2?"Desactivar repetición":"Repetir una").build()));
    }
    // Retain desired states until the WebView confirms its Room transaction. A toggle
    // replayed after process death must never invert the favorite a second time.
    void replayFavorites(){
        if(pendingLikes.length()==0||!deck.showing())return;
        try{
            JSONArray changes=new JSONArray();
            for(Iterator<String> it=pendingLikes.keys();it.hasNext();)changes.put(pendingLikes.get(it.next()));
            deck.ui.event("favoriteChanges",new JSONObject().put("ticket",serial).put("changes",changes));
        }catch(JSONException ignored){}
    }
    void syncFavorites(JSONObject arg)throws JSONException{
        if(pendingLikes.length()>0&&arg.optInt("ticket")!=serial)return;
        JSONArray list=arg.getJSONArray("likes"),ids=arg.optJSONArray("ids");
        liked.clear();
        if(ids!=null){for(int i=0;i<ids.length();i++)liked.add(ids.getString(i));}
        else for(int i=0;i<list.length();i++)liked.add(list.getJSONObject(i).getString("id"));
        pendingLikes=new JSONObject();
        deck.prefs.edit().putStringSet("favoriteIds",new HashSet<>(liked)).putString("voiceLikes",list.toString())
            .remove("favoriteChanges").apply();
        buttons();
    }
    void toggleFavorite()throws Exception{
        JSONObject t=deck.at(deck.player.getCurrentMediaItemIndex());
        String id=t.getString("id");
        boolean add=!liked.contains(id);
        if(add)liked.add(id);else liked.remove(id);
        pendingLikes.put(id,new JSONObject().put("track",t).put("liked",add));
        JSONArray before=favorites(),after=new JSONArray();
        if(add)after.put(t);
        for(int i=0;i<before.length();i++){
            JSONObject old=before.optJSONObject(i);
            if(old!=null&&!id.equals(old.optString("id")))after.put(old);
        }
        deck.prefs.edit().putStringSet("favoriteIds",new HashSet<>(liked)).putString("voiceLikes",after.toString())
            .putInt("favoriteSerial",++serial).putString("favoriteChanges",pendingLikes.toString()).apply();
        buttons();replayFavorites();
    }
    @Override public ListenableFuture<SessionResult> onCustomCommand(MediaSession s,ControllerInfo c,SessionCommand cmd,Bundle args){
        if(!allowed(c))return Futures.immediateFuture(new SessionResult(SessionError.ERROR_PERMISSION_DENIED));
        try{
            if(deck.liveRadio()||deck.current().isEmpty())return Futures.immediateFuture(new SessionResult(SessionError.ERROR_INVALID_STATE));
            if(HEART.equals(cmd))toggleFavorite();
            else if(REPEAT.equals(cmd))deck.command("repeat",new JSONObject());
            else return MediaLibrarySession.Callback.super.onCustomCommand(s,c,cmd,args);
            return Futures.immediateFuture(new SessionResult(SessionResult.RESULT_SUCCESS));
        }catch(Exception e){return Futures.immediateFuture(new SessionResult(SessionError.ERROR_UNKNOWN));}
    }
    @Override public MediaSession.ConnectionResult onConnect(MediaSession s,ControllerInfo c){
        var extra=MediaSession.ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS.buildUpon();
        if(allowed(c))extra.add(HEART).add(REPEAT);
        if(c.getUid()==Process.myUid())return new MediaSession.ConnectionResult.AcceptedResultBuilder(s)
            .setAvailableSessionCommands(extra.build()).build();
        var commands=MediaSession.ConnectionResult.DEFAULT_PLAYER_COMMANDS.buildUpon()
            .remove(Player.COMMAND_SET_VIDEO_SURFACE).remove(Player.COMMAND_SET_DEVICE_VOLUME)
            .remove(Player.COMMAND_ADJUST_DEVICE_VOLUME).remove(Player.COMMAND_SET_VOLUME);
        if(!allowed(c))commands.remove(Player.COMMAND_SET_MEDIA_ITEM).remove(Player.COMMAND_CHANGE_MEDIA_ITEMS);
        return new MediaSession.ConnectionResult.AcceptedResultBuilder(s)
            .setAvailableSessionCommands(extra.build()).setAvailablePlayerCommands(commands.build()).build();
    }
    private MediaItem folder(String id,String name){
        return new MediaItem.Builder().setMediaId(id).setMediaMetadata(new MediaMetadata.Builder()
            .setTitle(name).setIsBrowsable(true).setIsPlayable(false).setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_MIXED).build()).build();
    }
    private ImmutableList<MediaItem> folders(){
        return ImmutableList.of(folder(LOCAL,"En el teléfono"),folder(OFFLINE,"Descargas"),folder(FAV,"Favoritos"));
    }
    private static <T> ListenableFuture<LibraryResult<T>> denied(){
        return Futures.immediateFuture(LibraryResult.ofError(SessionError.ERROR_PERMISSION_DENIED));
    }
    @Override public ListenableFuture<LibraryResult<MediaItem>> onGetLibraryRoot(MediaLibrarySession s,ControllerInfo c,LibraryParams p){
        return allowed(c)?Futures.immediateFuture(LibraryResult.ofItem(folder(ROOT,"Nextbox"),p)):denied();
    }
    private JSONArray favorites(){
        try{return new JSONArray(deck.prefs.getString("voiceLikes","[]"));}catch(Exception e){return new JSONArray();}
    }
    private MediaItem remember(JSONObject song)throws Exception{
        MediaItem item=deck.item(song,false);
        resolved.put(item.mediaId,song);
        return item;
    }
    private JSONObject known(String id){
        JSONArray lib=deck.vault.library();
        for(int i=0;i<lib.length();i++){
            JSONObject item=lib.optJSONObject(i);
            if(item!=null&&id.equals(item.optString("id")))return item;
        }
        JSONObject cached=resolved.get(id);
        if(cached==null&&Catalog.supported(id)){
            var fav=favorites();
            for(int i=0;i<fav.length();i++){
                JSONObject song=fav.optJSONObject(i);
                if(song!=null&&id.equals(song.optString("id")))return song;
            }
        }
        return cached!=null&&Catalog.supported(id)?cached:null;
    }
    @Override public ListenableFuture<LibraryResult<MediaItem>> onGetItem(MediaLibrarySession s,ControllerInfo c,String id){
        if(!allowed(c))return denied();
        return workers.submit(()->{
            if(ROOT.equals(id))return LibraryResult.ofItem(folder(ROOT,"Nextbox"),null);
            for(var item:folders())if(item.mediaId.equals(id))return LibraryResult.ofItem(item,null);
            JSONObject found=known(id);
            if(found==null)return LibraryResult.ofError(SessionError.ERROR_BAD_VALUE);
            return LibraryResult.ofItem(remember(found),null);
        });
    }
    private LibraryResult<ImmutableList<MediaItem>> page(List<MediaItem> all,int page,int size,LibraryParams p){
        if(page<0||size<1)return LibraryResult.ofError(SessionError.ERROR_BAD_VALUE);
        int from=(int)Math.min(all.size(),(long)page*size);
        int until=(int)Math.min(all.size(),(long)from+size);
        return LibraryResult.ofItemList(all.subList(from,until),p);
    }
    private List<MediaItem> tracks(JSONArray data,String group)throws Exception{
        List<MediaItem> out=new ArrayList<>();
        for(int i=0;i<data.length();i++){
            JSONObject t=data.optJSONObject(i);if(t==null)continue;
            String id=t.optString("id");
            if(!Catalog.supported(id)&&!id.startsWith("content://"))continue;
            if(LOCAL.equals(group)&&t.optBoolean("downloaded")||OFFLINE.equals(group)&&!t.optBoolean("downloaded"))continue;
            if(FAV.equals(group)&&id.startsWith("content://")&&!deck.vault.registered(id))continue;
            out.add(remember(t));
        }
        return out;
    }
    @Override public ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> onGetChildren(MediaLibrarySession s,ControllerInfo c,String parent,int index,int size,LibraryParams p){
        if(!allowed(c))return denied();
        return workers.submit(()->{
            if(ROOT.equals(parent))return page(folders(),index,size,p);
            if(!LOCAL.equals(parent)&&!OFFLINE.equals(parent)&&!FAV.equals(parent))return LibraryResult.ofError(SessionError.ERROR_BAD_VALUE);
            if(!FAV.equals(parent))return page(tracks(deck.vault.library(),parent),index,size,p);
            if(index<0||size<1)return LibraryResult.ofError(SessionError.ERROR_BAD_VALUE);
            var all=favorites();
            int from=(int)Math.min((long)index*size,all.length());
            int end=(int)Math.min((long)from+size,all.length());
            var part=new JSONArray();
            for(int i=from;i<end;i++)part.put(all.opt(i));
            return LibraryResult.ofItemList(ImmutableList.copyOf(tracks(part,FAV)),p);
        });
    }
    JSONArray find(String query)throws Exception{
        String raw=query.trim();
        if(raw.length()>180||HibiWords.negative(raw))return new JSONArray();
        String q=HibiWords.literal(raw);
        if(q.matches("(?:mis |my )?(?:favoritos|favoritas|favorites|favourites|canciones favoritas|favorite songs)"))return favorites();
        if(raw.isEmpty()||q.equals("musica")||q.equals("music"))return deck.vault.library();
        if(q.isEmpty())return new JSONArray();
        String source=deck.prefs.getString("voiceSource","yt");
        boolean artist=HibiWords.artistRequest(raw)||HibiVoice.knownArtist(q);
        JSONArray local=Hibi.choices(q,artist,"",deck.vault.library());
        if(local.length()>0||source.equals("local"))return local;
        JSONArray fav=Hibi.choices(q,artist,"",favorites());
        if(fav.length()>0)return fav;
        try{return Hibi.choices(q,artist,"",Catalog.search(q,source,"song"));}
        catch(Exception|LinkageError e){return new JSONArray();}
    }
    @Override public ListenableFuture<LibraryResult<Void>> onSearch(MediaLibrarySession s,ControllerInfo c,String query,LibraryParams p){
        if(!allowed(c))return denied();
        return workers.submit(()->{
            JSONArray results=find(query);
            searches.put(query,results);
            deck.main.post(()->{if(!workers.isShutdown())s.notifySearchResultChanged(c,query,results.length(),p);});
            return LibraryResult.ofVoid();
        });
    }
    @Override public ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> onGetSearchResult(MediaLibrarySession s,ControllerInfo c,String query,int index,int size,LibraryParams p){
        if(!allowed(c))return denied();
        return workers.submit(()->{
            JSONArray hits=searches.get(query);
            return page(tracks(hits!=null?hits:find(query),""),index,size,p);
        });
    }
    @Override public ListenableFuture<List<MediaItem>> onAddMediaItems(MediaSession s,ControllerInfo c,List<MediaItem> requests){
        if(!allowed(c)||requests.size()>200)return Futures.immediateFailedFuture(new IllegalArgumentException());
        return workers.submit(()->{
            List<MediaItem> out=new ArrayList<>();
            for(MediaItem item:requests){
                String q=item.requestMetadata.searchQuery;
                if(q!=null){
                    JSONArray hits=find(q);
                    out.addAll(tracks(hits,FAV));
                }else{
                    JSONObject track=known(item.mediaId);
                    if(track!=null)out.add(remember(track));
                }
            }
            if(out.isEmpty())throw new IllegalArgumentException("Sin coincidencias");
            return out;
        });
    }
}
