package io.github.boxhibi.nyxbox;

import android.app.PendingIntent;
import android.content.*;
import android.media.audiofx.*;
import android.net.Uri;
import android.os.*;

import androidx.media3.common.*;
import androidx.media3.datasource.*;
import android.net.ConnectivityManager;
import androidx.media3.database.StandaloneDatabaseProvider;
import androidx.media3.datasource.cache.*;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy;
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy;

import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;



import androidx.media3.session.*;
import java.io.IOException;

import java.util.*;
import java.util.concurrent.*;
import org.json.*;

/** MediaSession owns playback. Leaving the Activity never destroys the queue. */
public final class Deck extends MediaLibraryService implements Player.Listener {
    final FeaturePolicy availability=new FeaturePolicy();
    final HibiRadio radio=new HibiRadio(this);
    boolean videoOpen(){return !visualId.isEmpty();}
    final Handler main=new Handler(Looper.getMainLooper());
    final ExecutorService downloads=Executors.newSingleThreadExecutor();
    // Coalesce bursts and discard stale snapshots after edits or service destruction.
    final ExecutorService libraryIO=Executors.newSingleThreadExecutor();
    int libraryRevision;
    final Runnable publishLibrary=this::loadLibrary;
    private void loadLibrary(){
        int stamp=libraryRevision;
        libraryIO.execute(()->{
            JSONArray tracks;
            try{tracks=vault.library();}catch(RuntimeException e){
                main.post(()->notifyUi("No se pudo abrir el registro de descargas"));return;
            }
            main.post(()->{if(stamp==libraryRevision&&ui!=null&&!libraryIO.isShutdown())ui.event("library",tracks);});
        });
    }
    void refreshLibrary(){
        if(libraryIO.isShutdown())return;
        libraryRevision++;
        main.removeCallbacks(publishLibrary);
        main.postDelayed(publishLibrary,80);
    }
    void forgetTrack(String id){
        if(downloadQueue.containsKey(id)){notifyUi("Cancela la descarga primero");return;}
        libraryIO.execute(()->{
            try{
                if(!vault.forget(id))main.post(()->notifyUi("No se pudo quitar el archivo completo. Revisa el almacenamiento."));
            }catch(RuntimeException e){main.post(()->notifyUi("No se pudo actualizar la biblioteca"));}
            main.post(this::refreshLibrary);
        });
    }
    // Batch deletion acts on the current private download registry only.
    private final Set<String> removing=new HashSet<>();
    void forgetDownloads(JSONArray ids){
        Set<String> requested=new LinkedHashSet<>();
        for(int i=0;i<ids.length();i++){
            String id=ids.optString(i,"");
            if(id.startsWith("https://")&&!downloadQueue.containsKey(id)&&removing.add(id))requested.add(id);
        }
        if(requested.isEmpty()){notifyUi("No hay descargas disponibles para borrar");return;}
        libraryIO.execute(()->{
            int removed=0;
            for(String id:requested)try{
                if(vault.registered(id)&&vault.audio(id).isFile()&&vault.forget(id))removed++;
            }catch(RuntimeException ignored){/* Report a partial batch, still process the rest. */}
            final int count=removed;
            main.post(()->{
                removing.removeAll(requested);
                refreshLibrary();
                notifyUi(count==requested.size()?(count==1?"Descarga eliminada":"Descargas eliminadas · "+count):
                    "Se eliminaron "+count+" de "+requested.size()+". Comprueba el almacenamiento.");
            });
        });
    }
    boolean fixingCovers;
    void upgradeCovers(){
        if(fixingCovers){notifyUi("Ya se están revisando las portadas");return;}
        ConnectivityManager cm=getSystemService(ConnectivityManager.class);
        if(!connected()||cm==null||cm.isActiveNetworkMetered()){notifyUi("Conéctate a una red sin límite de datos");return;}
        fixingCovers=true;notifyUi("Revisando portadas descargadas…");
        downloads.execute(()->{
            int count=0;
            try{
                JSONArray library=vault.library();
                for(int n=0;n<library.length()&&!Thread.currentThread().isInterrupted();n++){
                    if(cm.isActiveNetworkMetered()||cm.getActiveNetwork()==null)break;
                    JSONObject track=library.optJSONObject(n);
                    if(track==null||!track.optBoolean("downloaded"))continue;
                    java.io.File file=vault.art(track.optString("id"));
                    long before=file.lastModified();vault.keepCover(track);
                    if(file.lastModified()!=before)count++;
                }
            }finally{
                int total=count;
                main.post(()->{fixingCovers=false;notifyUi("Portadas mejoradas · "+total);refreshLibrary();});
            }
        });
    }
    final Set<String> coversInFlight=ConcurrentHashMap.newKeySet();
    void repairCover(JSONObject song){
        String id=song.optString("id");
        if(!id.startsWith("https://")||!vault.audio(id).isFile()||vault.art(id).exists()||!coversInFlight.add(id))return;
        // Apply the download preference to optional artwork, too.
        downloads.execute(()->{
            try{if(downloadWait().isEmpty())vault.keepCover(song);}
            finally{coversInFlight.remove(id);}
            if(vault.art(id).isFile())main.post(()->{
                refreshLibrary();
            });
        });
    }
    final Set<String> pending=ConcurrentHashMap.newKeySet();
    final class Link extends Binder { Deck get(){return Deck.this;} }
    final Link link=new Link();
    interface Listener {
        void event(String event,Object data);
        default boolean visible(){return true;}
        default void previewSleep(float gain,boolean expired){}
        default boolean previewPlaying(){return false;}
    }
    boolean showing(){return ui!=null&&ui.visible();}
    Listener ui;
    PcPlayback output;
    ExoPlayer player;
    MediaLibrarySession session;
    final Endless endless=new Endless(this);
    private MediaItem undoTrack;
    private int undoIndex;
    private List<String> undoOrder;
    private boolean undoShuffle;
    int undoTicket;
    private long undoUntil;
    final LibraryBridge browser=new LibraryBridge(this);
    Vault vault;
    Mixer mix;
    Crossfade crossfade;
    final DiscordPresence activityShare=new DiscordPresence(this);
    final FloatControls bubble=new FloatControls(this);
    final VerseWidget.Sync verses=new VerseWidget.Sync(this);
    SharedPreferences prefs;
    Equalizer eq;
    BassBoost bass;
    Virtualizer surround;
    int effectSession=-1;
    private long sleepDeadline;
    private boolean softenSleep=true;
    private long sleepRemaining(){return Math.max(0,sleepDeadline-SystemClock.elapsedRealtime());}
    long sleepDisplay(){return endTrack?-1:sleepDeadline==0?0:System.currentTimeMillis()+sleepRemaining();}
    boolean endTrack;
    volatile boolean low;
    String error="";
    volatile int videoHeight=720;
    ExoPlayer screen;
    private String visualId="",visualTrack="";
    boolean alternate,videoReady,loopClip;
    long visualOffset;
    final Meter meter=new Meter();
    boolean hiddenVideo;
    private boolean waitingClip;
    private final Runnable videoTimeout=()->{
        waitingClip=false;
        if(visualId.isEmpty()||hiddenVideo||screen.getPlaybackState()!=Player.STATE_BUFFERING)return;
        if(!alternate)loadVisual(true);
        else{visualFailed();}
    };
    private void visualFailed(){
        String id=visualTrack,url=visualId;
        boolean related=showing()&&!hiddenVideo&&!exploring&&output==null&&connected()
            &&!url.startsWith("content:")&&!FeaturePolicy.blocked("video")&&!FeaturePolicy.blocked("streaming");
        toggleVideo(false);
        if(related)try{
            ui.event("videoMiss",new JSONObject().put("track",id).put("url",url));return;
        }catch(JSONException ignored){}
        notifyUi("Vídeo no disponible. La canción sigue sonando.");
    }
    private void watchBuffer(){
        boolean pending=!visualId.isEmpty()&&!hiddenVideo&&screen.getPlaybackState()==Player.STATE_BUFFERING;
        if(pending==waitingClip)return;
        waitingClip=pending;
        main.removeCallbacks(videoTimeout);
        if(pending)main.postDelayed(videoTimeout,16000);
    }
    private void resetClipTimer(){waitingClip=false;main.removeCallbacks(videoTimeout);}
    private String clipKey(){
        return "clipSync:"+visualTrack.length()+":"+visualTrack+visualId;
    }
    private long storedShift(){
        long value=prefs.getLong(clipKey(),prefs.getLong("sync:"+visualId,0));
        return Math.max(-60000,Math.min(60000,value));
    }
    private void adjustVideo(JSONObject arg){
        if(visualId.isEmpty()||!current().equals(visualTrack)
            ||arg.has("track")&&!visualTrack.equals(arg.optString("track")))return;
        visualOffset=arg.optBoolean("reset")?0:Math.max(-60000,Math.min(60000,visualOffset+arg.optInt("i")));
        prefs.edit().putLong(clipKey(),visualOffset).apply();
        // A deliberate 100 ms correction must bypass the drift tolerance.
        long desired=Math.max(0,player.getCurrentPosition()+visualOffset);
        long duration=screen.getDuration();
        screen.seekTo(duration>0?Math.min(duration-1,desired):desired);
        syncScreen.run();changed();
    }
    void backgroundVideo(boolean hidden){
        hiddenVideo=hidden;
        watchBuffer();
        if(!visualId.isEmpty())syncScreen.run();
    }
    final Runnable syncScreen=new Runnable(){
        @Override public void run(){
            main.removeCallbacks(this);
            if(visualId.isEmpty())return;
            if(hiddenVideo){screen.pause();return;}
            if(loopClip){
                // The silent video owns its 8 s loop. Audio and lyric time always use the full track.
                screen.setPlayWhenReady(player.isPlaying());
                return;
            }
            long desired=Math.max(0,player.getCurrentPosition()+visualOffset);
            boolean inside=screen.getDuration()<=0||desired<screen.getDuration();
            if(inside&&screen.getPlaybackState()!=Player.STATE_BUFFERING&&Math.abs(screen.getCurrentPosition()-desired)>320)
                screen.seekTo(desired);
            screen.setPlayWhenReady(inside&&player.isPlaying()&&player.getCurrentPosition()+visualOffset>=0);
            if(!screen.getPlaybackParameters().equals(player.getPlaybackParameters()))
                screen.setPlaybackParameters(player.getPlaybackParameters());
            if(player.isPlaying())main.postDelayed(this,350);
        }
    };
    int rev=1;
    int failures,generation;
    boolean recovering;
    final ExecutorService prefetch=Executors.newSingleThreadExecutor();
    volatile CacheWriter writer;
    volatile int warmGeneration;
    Future<?> warmer;
    CacheDataSource.Factory network;
    DataSource.Factory playbackSources;
    static SimpleCache mediaCache;
    static final SongCache.Limit limit=new SongCache.Limit();
    SongCache disk;
    static synchronized SimpleCache cache(Context context){
        if(mediaCache==null){
            Context app=context.getApplicationContext();
            mediaCache=new SimpleCache(new java.io.File(app.getCacheDir(),"audio"),
                limit,new StandaloneDatabaseProvider(app));
        }
        return mediaCache;
    }
    final NetworkPolicy monitor=new NetworkPolicy();
    final android.util.LruCache<String,Boolean> openedQuality=new android.util.LruCache<>(10);
    volatile boolean automatic=true,mobileWarm;
    // Session-only counters. Never record titles, addresses or Bluetooth identifiers.
    private int underruns,focusInterruptions,rebuffers;
    private long lastUnderrun;
    private boolean reachedReady;
    @Override public void onPlaybackSuppressionReasonChanged(int reason){
        if(reason==Player.PLAYBACK_SUPPRESSION_REASON_TRANSIENT_AUDIO_FOCUS_LOSS)focusInterruptions++;
    }
    int warmCount=3,stalls,retries;
    boolean privateListening;
    private boolean loaded,queueTouched;
    private List<String> savedQueue=Collections.emptyList();
    private int[] savedOrder=new int[0];
    private int[] shuffleOrder(){
        Timeline tl=player.getCurrentTimeline();
        if(!player.getShuffleModeEnabled()||tl.isEmpty())return new int[0];
        int[] order=new int[tl.getWindowCount()];
        int w=tl.getFirstWindowIndex(true);
        for(int k=0;k<order.length;k++){
            if(w==C.INDEX_UNSET)return new int[0];
            order[k]=w;
            w=tl.getNextWindowIndex(w,Player.REPEAT_MODE_OFF,true);
        }
        return order;
    }
    private boolean queueDirty,failedQueueWrite;
    private int resumeIndex;
    private long resumePosition;
    private int cursorIndex=-1;
    private long cursorPosition=-1;
    private final Runnable retryQueue=this::commitQueue;
    private void commitQueue(){
        if(!loaded||!queueDirty)return;
        main.removeCallbacks(retryQueue);
        final int revision=queueWrites.incrementAndGet();
        final List<String> data=savedQueue;
        final int[] order=savedOrder;
        final int index=resumeIndex;
        final long position=resumePosition;
        PlaybackStore.worker.execute(()->{
            if(revision!=queueWrites.get())return;
            try{
                PlaybackStore.open(this).saveQueue(data,order,index,position);
                main.post(()->{
                    if(revision!=queueWrites.get()||libraryIO.isShutdown())return;
                    queueDirty=false;failedQueueWrite=false;
                    cursorIndex=index;cursorPosition=position;
                    checkpoint();
                });
            }catch(RuntimeException error){
                main.post(()->{
                    if(revision!=queueWrites.get()||libraryIO.isShutdown())return;
                    if(!failedQueueWrite)notifyUi("No se pudo guardar la cola. Se volverá a intentar.");
                    failedQueueWrite=true;
                    main.postDelayed(retryQueue,10000);
                });
            }
        });
    }
    private void checkpoint(){
        if(!loaded||queueDirty||restoringOrder||savedQueue.isEmpty()||
            (cursorIndex==resumeIndex&&cursorPosition==resumePosition))return;
        final int revision=queueWrites.get(),index=resumeIndex;
        final long position=resumePosition;
        cursorIndex=index;cursorPosition=position;
        PlaybackStore.worker.execute(()->{
            if(revision!=queueWrites.get())return;
            try{PlaybackStore.open(this).saveCursor(index,position);}
            catch(RuntimeException e){main.post(()->{
                if(revision==queueWrites.get()&&!libraryIO.isShutdown()){
                    cursorIndex=-1;main.postDelayed(this::checkpoint,10000);
                }
            });}
        });
    }
    private boolean restoringOrder;
    private void restoreQueue(JSONArray tracks,int[] order)throws Exception{
        // setMediaItems selects a provisional random order. Never persist that
        // intermediate timeline while the saved permutation is being applied.
        restoringOrder=true;
        try{
            set(tracks,resumeIndex,resumePosition,false);
            if(player.getShuffleModeEnabled()&&order.length>0&&order.length==player.getMediaItemCount()){
                player.setShuffleOrder(new androidx.media3.exoplayer.source.ShuffleOrder.DefaultShuffleOrder(order,System.nanoTime()));
            }
        }finally{restoringOrder=false;}
        saveQueue();
    }
    private final java.util.concurrent.atomic.AtomicInteger queueWrites=new java.util.concurrent.atomic.AtomicInteger();
    private final java.util.concurrent.atomic.AtomicInteger taskWrites=new java.util.concurrent.atomic.AtomicInteger();
    private void persist(String name,List<String> data,java.util.concurrent.atomic.AtomicInteger revisions){
        int revision=revisions.incrementAndGet();
        int[] order="queue".equals(name)?savedOrder:new int[0];
        PlaybackStore.worker.execute(()->{
            if(revision!=revisions.get())return;
            try{PlaybackStore.open(this).replace(name,data,order);}
            catch(RuntimeException e){main.post(()->notifyUi("No se pudo guardar la cola. Comprueba el espacio."));}
        });
    }
    private void saveQueue(){
        if(restoringOrder)return;
        List<String> data=new ArrayList<>();
        for(int n=0;n<player.getMediaItemCount();n++){
            MediaItem item=player.getMediaItemAt(n);
            if(item.localConfiguration==null||!(item.localConfiguration.tag instanceof String json))return;
            data.add(json);
        }
        int[] order=shuffleOrder();
        if(savedQueue.equals(data)&&Arrays.equals(savedOrder,order))return;
        savedQueue=data;savedOrder=order;queueTouched=true;
        queueDirty=true;
        commitQueue();
    }
    private boolean editingDownloads;
    void saveDownloads(){
        if(!loaded||editingDownloads)return;
        List<String> list=new ArrayList<>();
        for(JSONObject task:downloadQueue.values())list.add(task.toString());
        persist("downloads",list,taskWrites);
    }
    private void restoreMedia(){
        PlaybackStore.worker.execute(()->{
            try{
                var db=PlaybackStore.open(this);
                JSONArray list=db.read("queue"),tasks=db.read("downloads");
                int[] order=db.readOrder(list.length());
                List<PlaybackStore.Row> cursors=db.rows().list("queueCursor");
                int index=cursors.isEmpty()?prefs.getInt("idx",0):cursors.get(0).ordinal;
                long position=cursors.isEmpty()?prefs.getLong("ms",0):Long.parseLong(cursors.get(0).body);
                Map<String,Long> partials=new HashMap<>();
                for(int n=0;n<tasks.length();n++){
                    String id=tasks.getJSONObject(n).getString("id");
                    long bytes=vault.partialSize(id);
                    if(bytes>0)partials.put(id,bytes);
                }
                main.post(()->{
                    if(libraryIO.isShutdown())return;
                    try{
                        if(!queueTouched){
                            List<String> raw=new ArrayList<>();
                            for(int n=0;n<list.length();n++)raw.add(list.getJSONObject(n).toString());
                            savedQueue=raw;savedOrder=order;
                            resumeIndex=index;resumePosition=position;
                            if(!cursors.isEmpty()&&player.getShuffleModeEnabled()!=(order.length>0)&&!world)
                                player.setShuffleModeEnabled(order.length>0);
                            if(!world&&list.length()>0&&player.getMediaItemCount()==0){
                                restoreQueue(list,order);
                            }
                        }
                        for(int n=0;n<tasks.length();n++){
                            JSONObject track=tasks.optJSONObject(n);
                            if(track==null||!track.has("id"))continue;
                            String id=track.getString("id");
                            if(downloadQueue.putIfAbsent(id,track)==null&&partials.containsKey(id))
                                downloadBytes.put(id,partials.get(id));
                        }
                        loaded=true;
                        if(queueTouched)commitQueue();
                        if(!downloadQueue.isEmpty())restartEligible();
                        drainControls();replayPending();refreshLibrary();scheduleWarm();
                    }catch(Exception e){restoreError("No se pudo recuperar toda la cola");}
                });
            }catch(Exception e){main.post(()->restoreError("Almacenamiento no disponible. No se sobrescribió la cola."));}
        });
    }
    final Map<String,Future<?>> downloadTasks=new HashMap<>();
    final Map<String,JSONObject> downloadQueue=new LinkedHashMap<>();
    private final Map<String,Long> downloadBytes=new HashMap<>();
    final Map<String,String> waitingDownloads=new LinkedHashMap<>();
    private volatile boolean unmeteredDownloads;
    private String downloadWait(){
        ConnectivityManager cm=getSystemService(ConnectivityManager.class);
        if(cm==null||!connected())return "offline";
        return NetworkPolicy.downloadWait(true,cm.isActiveNetworkMetered(),unmeteredDownloads,
            cm.getRestrictBackgroundStatus()==ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED);
    }
    private void checkDownloadNetwork(){
        String reason=downloadWait();
        if(!reason.isEmpty())throw new Vault.Waiting(reason);
    }
    private void restartEligible(){
        if(!loaded||editingDownloads||downloads.isShutdown()||FeaturePolicy.blocked("downloads"))return;
        editingDownloads=true;
        try{
            for(JSONObject item:new ArrayList<>(downloadQueue.values())){
                String id=item.optString("id");
                if(item.optBoolean("_held")||item.has("_failed")||pending.contains(id))continue;
                try{download(item);}catch(Exception e){notifyUi("No se pudo reanudar una descarga");}
            }
        }finally{editingDownloads=false;saveDownloads();}
    }
    private final Runnable recheckDownloads=this::checkWaitingDownloads;
    void checkWaitingDownloads(){
        main.removeCallbacks(recheckDownloads);
        if(waitingDownloads.isEmpty()||downloads.isShutdown())return;
        reconcileDownloads(downloadWait());
    }
    void reconcileDownloads(String reason){
        if(reason.isEmpty()&&!FeaturePolicy.blocked("downloads")){
            restartEligible();
            return;
        }
        for(var entry:waitingDownloads.entrySet()){
            JSONObject song=downloadQueue.get(entry.getKey());
            if(song==null||reason.isEmpty()||reason.equals(entry.getValue()))continue;
            entry.setValue(reason);
            transferEvent(song,0,-1,"waiting",reason);
        }
        // Network callbacks are primary. Fall back if registration was unavailable.
        if(!hasNetworkCallback)main.postDelayed(recheckDownloads,30000);
    }
    volatile long cautiousUntil;
    androidx.media3.exoplayer.upstream.DefaultBandwidthMeter bandwidth;
    boolean economy(){
        ConnectivityManager cm=getSystemService(ConnectivityManager.class);
        var caps=cm==null?null:cm.getNetworkCapabilities(cm.getActiveNetwork());
        return NetworkPolicy.economy(low,automatic,bandwidth.getBitrateEstimate(),
            caps==null?0:caps.getLinkDownstreamBandwidthKbps(),SystemClock.elapsedRealtime()<cautiousUntil);
    }
    // A progressive reader can reopen ranges of the same file. Keep its encoding
    // stable, but never lend the resolved URL to another playback of the song.
    private volatile int sourceEpoch;
    final class AudioReader {
        private String track;
        private Catalog.Source source;
        private int epoch;
        Catalog.Source resolve(String id)throws Exception{
            int snapshot=sourceEpoch;
            if(snapshot==epoch&&id.equals(track)&&source!=null)return source;
            boolean eco=economy();
            Catalog.Source selected=disk.complete(id);
            if(selected==null)selected=Catalog.resolve(id,eco,false);
            disk.remember(id,selected.key);
            openedQuality.put(id,eco);
            track=id;
            source=selected;
            epoch=snapshot;
            return selected;
        }
    }
    final Runnable watchdog=new Runnable(){
        @Override public void run(){
            int state=player.getPlaybackState();
            boolean eligible=player.getPlayWhenReady()&&!recovering&&current().startsWith("https://")
                &&player.getPlaybackSuppressionReason()==Player.PLAYBACK_SUPPRESSION_REASON_NONE
                &&(state==Player.STATE_BUFFERING||state==Player.STATE_READY);
            if(monitor.stalled(SystemClock.elapsedRealtime(),eligible,state==Player.STATE_BUFFERING,
                    player.getCurrentPosition(),player.getBufferedPosition())&&!vault.audio(current()).isFile()){
                recoverSource(true);
            }
            main.removeCallbacks(this);
            if(!waitingNetwork&&!world&&player.getPlayWhenReady()&&player.getPlaybackState()!=Player.STATE_ENDED)main.postDelayed(this,2000);
        }
    };
    boolean allowWarm(ConnectivityManager cm){
        if(cm==null)return false;
        boolean metered=cm.isActiveNetworkMetered();
        return NetworkPolicy.mayPreload(connected(),low,metered,mobileWarm,
            metered&&cm.getRestrictBackgroundStatus()==ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED);
    }
    // Recheck after resolving a stream. A Wi-Fi request must not fill a whole track on mobile.
    private boolean sameWarmNetwork(ConnectivityManager cm,android.net.Network route,int ticket,boolean metered){
        return ticket==warmGeneration&&route!=null&&route.equals(cm.getActiveNetwork())&&
            metered==cm.isActiveNetworkMetered()&&allowWarm(cm);
    }
    List<String> upcoming(){
        List<String> result=new ArrayList<>();
        Timeline timeline=player.getCurrentTimeline();
        int at=player.getCurrentMediaItemIndex();
        if(timeline.isEmpty()||at<0||at>=timeline.getWindowCount())return result;
        for(int n=0;n<warmCount;n++){
            at=timeline.getNextWindowIndex(at,player.getRepeatMode(),player.getShuffleModeEnabled());
            if(at==C.INDEX_UNSET||at==player.getCurrentMediaItemIndex())break;
            String id=player.getMediaItemAt(at).mediaId;
            if(!result.contains(id))result.add(id);
        }
        return result;
    }
    final Runnable warmNext=this::preload;
    private int warmFailures;
    private void retryWarm(int ticket,boolean incomplete){
        if(ticket!=warmGeneration||prefetch.isShutdown()||!player.isPlaying())return;
        warmFailures=incomplete?warmFailures+1:0;
        long delay=NetworkPolicy.warmRetry(warmFailures);
        if(delay>0)main.postDelayed(warmNext,delay);
    }
    private void preload(){
        if(FeaturePolicy.blocked("streaming"))return;
        ConnectivityManager cm=getSystemService(ConnectivityManager.class);
        if(!player.isPlaying()||!allowWarm(cm)||endTrack||player.getRepeatMode()==Player.REPEAT_MODE_ONE)return;
        List<String> ids=upcoming();
        if(ids.isEmpty())return;
        long duration=player.getDuration(),ahead=player.getTotalBufferedDuration();
        long remaining=duration>0?duration-player.getCurrentPosition():Long.MAX_VALUE;
        android.net.Network route=cm.getActiveNetwork();
        if(route==null)return;
        boolean metered=cm.isActiveNetworkMetered(),eco=economy();
        int bytes=NetworkPolicy.warmBytes(metered,eco,ahead,remaining,bandwidth.getBitrateEstimate());
        if(bytes==0){if(remaining>1500)main.postDelayed(warmNext,2000);return;}
        boolean extended=!metered&&(remaining<=ahead+600||ahead>=45000&&!eco);
        int ticket=warmGeneration;
        warmer=prefetch.submit(()->{
            if(getCacheDir().getUsableSpace()<64L*1024*1024)return;
            boolean incomplete=false;
            // Seed each selected track before filling longer recordings.
            for(int pass=0;pass<(extended?2:1);pass++)for(String id:ids){
                if(!sameWarmNetwork(cm,route,ticket,metered)||getCacheDir().getUsableSpace()<64L*1024*1024)return;
                if(!id.startsWith("https://")||vault.audio(id).isFile()||disk.complete(id)!=null)continue;
                try{
                    Catalog.Source src=Catalog.resolve(id,eco,false);
                    if(!sameWarmNetwork(cm,route,ticket,metered))return;
                    disk.remember(id,src.key);
                    long n=pass==0?bytes:Math.min(32*SongCache.MB,limit.max/10);
                    long len=disk.length(id,src.key);
                    if(len>0)n=Math.min(n,len);
                    if(mediaCache.isCached(src.key,0,n))continue;
                    DataSpec spec=new DataSpec.Builder().setUri(src.url).setKey(src.key).setLength(n).build();
                    long[] lastCheck={0};
                    CacheWriter task=new CacheWriter(network.createDataSource(),spec,null,
                        (total,cached,increment)->{
                            long now=SystemClock.elapsedRealtime();
                            if(ticket==warmGeneration&&now-lastCheck[0]<1000)return;
                            lastCheck[0]=now;
                            if(!sameWarmNetwork(cm,route,ticket,metered)){
                                CacheWriter w=writer;if(w!=null)w.cancel();
                            }
                        });
                    writer=task;
                    if(sameWarmNetwork(cm,route,ticket,metered))task.cache();else return;
                }catch(Exception|LinkageError ignored){incomplete=true;}
                finally{writer=null;}
            }
            if(ticket==warmGeneration&&(incomplete||!extended&&!metered)){
                final boolean failed=incomplete;
                main.post(()->retryWarm(ticket,failed));
            }
        });
    }
    void cancelWarm(){
        main.removeCallbacks(warmNext);warmGeneration++;warmFailures=0;
        CacheWriter task=writer;if(task!=null)task.cancel();
        if(warmer!=null)warmer.cancel(false);
    }
    void scheduleWarm(){
        cancelWarm();
        if(world)return;
        disk.window(current(),upcoming());
        prefetch.execute(()->disk.trim(false));
        if(!low&&player.isPlaying())main.postDelayed(warmNext,900);
    }
    private boolean seenNetwork,hasNetworkCallback,watchingDataSaver;
    private boolean meteredRoute=true,dataRestricted;
    private void updateDataPolicy(){
        ConnectivityManager cm=getSystemService(ConnectivityManager.class);
        meteredRoute=cm==null||cm.isActiveNetworkMetered();
        dataRestricted=cm!=null&&cm.getRestrictBackgroundStatus()==ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED;
    }
    private final Runnable routeChanged=()->{
        if(libraryIO.isShutdown())return;
        updateDataPolicy();
        cancelWarm();
        if(meteredRoute)crossfade.metered();
        checkWaitingDownloads();
    };
    private final BroadcastReceiver dataSaver=new BroadcastReceiver(){
        @Override public void onReceive(Context context,Intent intent){
            if(libraryIO.isShutdown()||!ConnectivityManager.ACTION_RESTRICT_BACKGROUND_CHANGED.equals(intent.getAction()))return;
            updateDataPolicy();crossfade.metered();checkWaitingDownloads();scheduleWarm();changed();
        }
    };
    private int offlineChecks;
    private final Runnable networkGone=()->{
        if(!connected()&&!libraryIO.isShutdown())routeChanged.run();
    };
    private final Runnable refreshConnection=this::refreshOnNetwork;
    private void refreshOnNetwork(){
        if(libraryIO.isShutdown()||!connected())return;
        offlineChecks=0;endless.schedule();
        if(world&&player.getPlayWhenReady()&&!player.isPlaying()){
            liveWaiting=false;liveFailures=0;
            main.removeCallbacks(reconnectLive);main.post(reconnectLive);return;
        }
        boolean handoff=seenNetwork;
        seenNetwork=true;
        if(waitingNetwork){main.removeCallbacks(reconnect);main.post(reconnect);}
        else if(handoff&&!world&&!recovering&&player.getPlayWhenReady()&&player.getPlaybackState()==Player.STATE_BUFFERING){
            int ticket=generation;
            long position=player.getCurrentPosition(),end=player.getBufferedPosition();
            String id=current();
            main.postDelayed(()->{
                if(ticket==generation&&!world&&!recovering&&player.getPlayWhenReady()
                  &&player.getPlaybackState()==Player.STATE_BUFFERING&&player.getPlaybackSuppressionReason()==Player.PLAYBACK_SUPPRESSION_REASON_NONE
                  &&current().equals(id)&&id.startsWith("https://")&&!vault.audio(id).isFile()
                  &&player.getCurrentPosition()==position&&player.getBufferedPosition()<=end&&connected())recoverSource(true);
            },2300);
        }
        else if(player.isPlaying())scheduleWarm();
    }
    private final ConnectivityManager.NetworkCallback connection=new ConnectivityManager.NetworkCallback(){
        private android.net.Network last;
        private boolean free;
        @Override public void onLost(android.net.Network n){
            if(n.equals(last)){last=null;main.post(networkGone);}
        }
        @Override public void onCapabilitiesChanged(android.net.Network n,android.net.NetworkCapabilities c){
            if(!c.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED)){onLost(n);return;}
            boolean unmetered=c.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
            if(n.equals(last)&&free==unmetered)return;
            last=n;free=unmetered;main.post(routeChanged);main.removeCallbacks(refreshConnection);main.postDelayed(refreshConnection,450);
        }
    };
    private boolean automaticAdvance,skipUnavailable;
    // Only an automatic advance may skip an unavailable song. A manual pick waits.
    private boolean nextAvailableOffline(){
        if(!skipUnavailable||!automaticAdvance||endTrack||world||radio.active||
            player.getRepeatMode()==Player.REPEAT_MODE_ONE)return false;
        Timeline timeline=player.getCurrentTimeline();
        int from=player.getCurrentMediaItemIndex(),index=from;
        for(int n=1;n<timeline.getWindowCount();n++){
            index=timeline.getNextWindowIndex(index,player.getRepeatMode(),player.getShuffleModeEnabled());
            if(index==C.INDEX_UNSET||index==from)break;
            String id=player.getMediaItemAt(index).mediaId;
            if(id.startsWith("content://")||vault.audio(id).isFile()||disk.cachedStart(id)<0){
                cancelRecovery();error="";
                player.seekToDefaultPosition(index);
                if(player.getPlaybackState()==Player.STATE_IDLE)player.prepare();
                player.play();return true;
            }
        }
        return false;
    }
    private boolean waitingNetwork;
    boolean connected(){
        ConnectivityManager cm=getSystemService(ConnectivityManager.class);
        var caps=cm==null?null:cm.getNetworkCapabilities(cm.getActiveNetwork());
        return caps!=null&&caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }
    final Runnable reconnect=new Runnable(){
        @Override public void run(){
            if(!waitingNetwork||!player.getPlayWhenReady())return;
            if(!connected()){main.postDelayed(this,NetworkPolicy.offlineDelay(offlineChecks++,hasNetworkCallback));return;}
            waitingNetwork=false;recovering=false;failures=0;
            recoverSource(true);
        }
    };
    void cancelRecovery(){waitingNetwork=false;offlineChecks=0;main.removeCallbacks(reconnect);monitor.reset();generation++;recovering=false;failures=0;}
    final Runnable stable=()->{if(player.isPlaying()){failures=0;liveFailures=0;}};
    @Override public void onIsPlayingChanged(boolean playing){
        // onEvents is batched until the next Looper iteration. Queue elapsed time
        // here so an immediate Replay read after pause is ordered after the write.
        trackListening(!playing);
        if(sleepDeadline!=0)refreshSleep();
        main.removeCallbacks(stable);
        main.removeCallbacks(savePoint);
        if(playing)main.postDelayed(savePoint,5000);
        if(playing){liveWaiting=false;main.postDelayed(stable,20000);main.removeCallbacks(reconnectLive);main.removeCallbacks(tuneTimeout);}
    }
    @Override public void onPlayWhenReadyChanged(boolean play,int reason){
        if(play&&output!=null){player.pause();return;}
        if(!play&&reason==Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS)focusInterruptions++;
        if(!play){cancelRecovery();liveWaiting=false;main.removeCallbacks(tuneTimeout);main.removeCallbacks(reconnectLive);}
        else if(world&&!player.isPlaying())armLiveTimeout();
        main.removeCallbacks(watchdog);if(play)main.postDelayed(watchdog,2000);
    }
    // Monotonic time keeps a clock or time-zone adjustment from moving the deadline.
    // The temporary gain applies to both decks and Hibi without changing the user's levels.
    void armSleep(long duration,boolean finishSong){
        main.removeCallbacks(sleep);
        sleepDeadline=duration>0?SystemClock.elapsedRealtime()+duration:0;
        endTrack=finishSong&&!world;endless.schedule();
        mix.sleep(1);
        crossfade.schedule();
        scheduleWarm();
        refreshSleep();
    }
    final Runnable sleep=this::refreshSleep;
    void refreshSleep(){
        main.removeCallbacks(sleep);
        if(sleepDeadline==0){mix.sleep(1);if(ui!=null)ui.previewSleep(1,false);return;}
        long left=sleepRemaining();
        if(left==0){
            sleepDeadline=0;
            if(ui!=null)ui.previewSleep(0,true);
            player.pause();
            mix.sleep(1);
            changed();
            return;
        }
        boolean fade=softenSleep&&(player.isPlaying()||ui!=null&&ui.previewPlaying());
        float gain=fade?Math.min(1f,left/20000f):1f;
        mix.sleep(gain);
        if(ui!=null)ui.previewSleep(gain,false);
        long delay=fade?(left>20000?left-20000:Math.min(200,left)):left;
        main.postDelayed(sleep,delay);
    }
    final Runnable savePoint=new Runnable(){
        public void run(){
            if(player.isPlaying()){
                save(false);
                trackListening(false);
                main.postDelayed(this,5000);
            }
        }
    };
    @Override public void onCreate(){
        super.onCreate();
        bubble.migrate();
        availability.attach(this);
        vault=new Vault(this); prefs=getSharedPreferences("session",0);
        disk=new SongCache(this,cache(this),limit);
        bandwidth=androidx.media3.exoplayer.upstream.DefaultBandwidthMeter.getSingletonInstance(this);
        automatic=prefs.getBoolean("automatic",true);mobileWarm=prefs.getBoolean("mobileWarm",false);
        low=prefs.getBoolean("low",false);videoHeight=prefs.getInt("height",720);
        DefaultHttpDataSource.Factory http=new DefaultHttpDataSource.Factory().setUserAgent(Catalog.UA)
            .setConnectTimeoutMs(6500).setReadTimeoutMs(10000);
        network=new CacheDataSource.Factory().setCache(cache(this)).setUpstreamDataSourceFactory(http)
            .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR);
        var upstream=new DefaultDataSource.Factory(this,network);
        DataSource.Factory sources=()->{
            AudioReader reader=new AudioReader();
            return new ResolvingDataSource.Factory(upstream,spec->{
                if(!"nyx".equals(spec.uri.getScheme())) return spec;
                String id=spec.uri.getQueryParameter("id");
                boolean split="video".equals(spec.uri.getHost());
                boolean visual=split||"mux".equals(spec.uri.getHost());
                try {
                    Uri local=visual?null:vault.local(id);
                    if(local!=null) return spec.withUri(local);
                    if(visual && FeaturePolicy.blocked("video"))throw new IOException("Vídeos en pausa");
                    if(!visual && FeaturePolicy.blocked("streaming")){
                        Catalog.Source cached=disk.complete(id);
                        if(cached==null)throw new IOException("Streaming en pausa");
                        return spec.buildUpon().setUri(Uri.parse(cached.url)).setKey(cached.key).build();
                    }
                    Catalog.Source s=visual?Catalog.resolve(id,low,true,split,low?360:videoHeight):reader.resolve(id);
                    return spec.buildUpon().setUri(Uri.parse(s.url)).setKey(s.key).build();
                } catch(Exception | LinkageError ex){throw new IOException("No se pudo abrir el audio",ex);}
            }).createDataSource();
        };
        playbackSources=sources;
        // Recovery below owns the retry budget. Avoid stacking long waits in both layers.
        var policy=new DefaultLoadErrorHandlingPolicy(0){
            @Override public long getRetryDelayMsFor(LoadErrorHandlingPolicy.LoadErrorInfo info){return C.TIME_UNSET;}
        };
        var load=new DefaultLoadControl.Builder().setBufferDurationsMs(25000,125000,3400,5700).setPrioritizeTimeOverSizeThresholds(true).build();
        var renderers=new androidx.media3.exoplayer.DefaultRenderersFactory(this){
            @Override protected androidx.media3.exoplayer.audio.AudioSink buildAudioSink(Context c,boolean floating,boolean params){
                // Leave extra PCM headroom for scheduling jitter. Network buffering is independent.
                var size=new androidx.media3.exoplayer.audio.DefaultAudioTrackBufferSizeProvider.Builder()
                    .setMinPcmBufferDurationUs(400_000).build();
                return new androidx.media3.exoplayer.audio.DefaultAudioSink.Builder(c)
                    .setAudioTrackBufferSizeProvider(size)
                    .setAudioProcessors(new androidx.media3.common.audio.AudioProcessor[]{
                        new androidx.media3.exoplayer.audio.TeeAudioProcessor(meter)}).build();
            }
        };
        var notices=new DefaultMediaNotificationProvider.Builder(this).build();
        notices.setSmallIcon(R.drawable.cat_notice);setMediaNotificationProvider(notices);
        screen=new ExoPlayer.Builder(this).setMediaSourceFactory(new DefaultMediaSourceFactory(sources).setLoadErrorHandlingPolicy(policy)).build();
        screen.setVolume(0);
        screen.setTrackSelectionParameters(screen.getTrackSelectionParameters().buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_AUDIO,true).build());
        screen.addListener(new Player.Listener(){
            @Override public void onRenderedFirstFrame(){if(!visualId.isEmpty()){videoReady=true;changed();}}
            @Override public void onPlaybackStateChanged(int next){
                watchBuffer();
                if(next==Player.STATE_READY&&!visualId.isEmpty())syncScreen.run();
            }
            @Override public void onVideoSizeChanged(VideoSize size){
                if(size.height>0){aspect=size.width*size.pixelWidthHeightRatio/size.height;changed();}
            }
            @Override public void onPlayerError(PlaybackException e){
                if(visualId.isEmpty())return;
                if(!alternate){loadVisual(true);return;}
                visualFailed();
            }
        });
        player=new ExoPlayer.Builder(this,renderers).setLoadControl(load).setBandwidthMeter(bandwidth)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(sources).setLoadErrorHandlingPolicy(policy))
            .setAudioAttributes(AudioAttributes.DEFAULT,true).setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_LOCAL).build();
        player.addAnalyticsListener(new androidx.media3.exoplayer.analytics.AnalyticsListener(){
            @Override public void onAudioUnderrun(EventTime time,int bytes,long bufferMs,long sinceFeedMs){
                underruns++;lastUnderrun=SystemClock.elapsedRealtime();
            }
        });
        mix=new Mixer(this);
        softenSleep=prefs.getBoolean("softenSleep",true);
        crossfade=new Crossfade(this,sources);
        player.setSkipSilenceEnabled(prefs.getBoolean("skipSilence",false));
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        session=new MediaLibrarySession.Builder(this,player,browser).setSessionActivity(open).build();
        addSession(session);
        browser.loadFavorites();
        endless.enabled=prefs.getBoolean("endless",false);
        try{
            player.setRepeatMode(prefs.getInt("repeat",0));
            player.setShuffleModeEnabled(prefs.getBoolean("shuffle",false));
            player.setPlaybackSpeed(prefs.getFloat("speed",1));
        }catch(Exception ignored){}
        warmCount=Math.max(0,Math.min(5,prefs.getInt("warmCount",3)));
        privateListening=prefs.getBoolean("privateListening",false);
        unmeteredDownloads=prefs.getBoolean("unmeteredDownloads",false);
        skipUnavailable=prefs.getBoolean("skipUnavailable",true);
        player.addListener(this);
        restoreMedia();browser.buttons();
        updateDataPolicy();
        try{
            var filter=new IntentFilter(ConnectivityManager.ACTION_RESTRICT_BACKGROUND_CHANGED);
            if(Build.VERSION.SDK_INT>=33)registerReceiver(dataSaver,filter,Context.RECEIVER_NOT_EXPORTED);
            else registerReceiver(dataSaver,filter);
            watchingDataSaver=true;
        }catch(RuntimeException ignored){}
        try{getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(connection);hasNetworkCallback=true;}catch(RuntimeException ignored){}
        onAudioSessionIdChanged(player.getAudioSessionId());

    }
    @Override public IBinder onBind(Intent intent) {
        return "nyx.local".equals(intent.getAction())?link:super.onBind(intent);
    }
    @Override public MediaLibrarySession onGetSession(MediaSession.ControllerInfo controller){return session;}
    static synchronized String widgetKey(Context c){
        var config=c.getSharedPreferences("widget",0);
        String key=config.getString("key",null);
        if(key==null){key=UUID.randomUUID().toString();config.edit().putString("key",key).apply();}
        return key;
    }
    private final ArrayDeque<String> pendingControls=new ArrayDeque<>();
    private int controlStartId;
    private boolean restoreFailed;
    private void drainControls(){
        if(pendingControls.isEmpty())return;
        while(!pendingControls.isEmpty()){
            String cmd=pendingControls.removeFirst();
            if(loaded&&player.getMediaItemCount()>0)try{command(cmd,new JSONObject());}
            catch(Exception ignored){notifyUi("No se pudo ejecutar el control");}
        }
        if(!player.getPlayWhenReady())stopSelf(controlStartId);
    }
    private void restoreError(String message){
        restoreFailed=true;notifyUi(message);drainControls();
    }
    @Override public int onStartCommand(Intent i,int flags,int startId){
        if(i!=null && "nyx.control".equals(i.getAction())){
            if(!widgetKey(this).equals(i.getStringExtra("key")))return START_NOT_STICKY;
            if(!loaded){
                String cmd=i.getStringExtra("cmd");
                if(!restoreFailed&&cmd!=null&&pendingControls.size()<16){
                    pendingControls.addLast(cmd);controlStartId=startId;
                }else if(!player.getPlayWhenReady())stopSelf(startId);
                return START_NOT_STICKY;
            }
            try{command(i.getStringExtra("cmd"),new JSONObject());}catch(Exception ignored){}
            if(!player.getPlayWhenReady()) stopSelf(startId);
            return START_NOT_STICKY;
        }
        return super.onStartCommand(i,flags,startId);
    }
    MediaItem item(JSONObject song, boolean asVideo) throws Exception {
        song=Titles.clean(song);
        String id=song.getString("id");
        Uri address=new Uri.Builder().scheme("nyx").authority(asVideo?"video":"audio").appendQueryParameter("id",id).build();
        MediaMetadata.Builder meta=new MediaMetadata.Builder().setTitle(song.getString("title")).setArtist(song.optString("artist"))
            .setAlbumTitle(song.optString("album","Nextbox")).setIsPlayable(true);
        String art=song.optString("cover");
        if(art.startsWith("https://")) meta.setArtworkUri(Uri.parse(art));
        if(vault.art(id).isFile()) meta.setArtworkUri(Uri.fromFile(vault.art(id)));
        return new MediaItem.Builder().setUri(address).setMediaId(id).setTag(song.toString()).setMediaMetadata(meta.build()).build();
    }
    void set(JSONArray list,int idx,long pos,boolean play) throws Exception {
        set(list,idx,pos,play,false);
    }
    void set(JSONArray list,int idx,long pos,boolean play,boolean visual) throws Exception {
        List<MediaItem> tracks=new ArrayList<>();
        int adjusted=idx;
        for(int i=0;i<list.length();i++){
            JSONObject song=list.getJSONObject(i);
            if(song.optString("id").startsWith("demo:")){
                if(i<idx)adjusted--;else if(i==idx)pos=0;
                continue;
            }
            tracks.add(item(song,false));
        }
        idx=adjusted;
        if(list.length()!=tracks.size()){
            resumeIndex=Math.max(0,idx);resumePosition=pos;
        }
        if(tracks.isEmpty()) return;
        leaveExplore();
        flowQueue=null;endless.reset(false);undoTrack=null;
        if(world)endWorldPlayback();
        if(radio.active)radio.stop();
        error="";cancelRecovery();
        openedQuality.evictAll();
        player.setMediaItems(tracks,Math.max(0,Math.min(idx,tracks.size()-1)),pos);
        if(play){player.prepare(); player.play();}
        toggleVideo(visual);
    }
    JSONObject at(int i) throws Exception {
        return new JSONObject((String)player.getMediaItemAt(i).localConfiguration.tag);
    }
    JSONArray queue(){
        JSONArray a=new JSONArray();
        try{for(int i=0;i<player.getMediaItemCount();i++)a.put(at(i));}catch(Exception ignored){}
        return a;
    }
    String current(){return player.getCurrentMediaItem()==null?"":player.getCurrentMediaItem().mediaId;}
    // Share the session, bypass the music cache. Snapshot is also safe on process death.
    private boolean world;
    boolean liveRadio(){return world;}
    private int station;
    private String stationKey="";
    private boolean skipBefore;
    private int liveFailures;
    private boolean liveWaiting;
    private final Runnable reconnectLive=()->{
        if(world&&player.getPlayWhenReady()&&!player.isPlaying()){
            if(liveWaiting&&!connected()){scheduleLiveWait();return;}
            liveWaiting=false;
            player.seekToDefaultPosition();player.prepare();player.play();
            armLiveTimeout();
        }
    };
    private void scheduleLiveWait(){
        main.removeCallbacks(reconnectLive);liveWaiting=true;
        main.postDelayed(reconnectLive,NetworkPolicy.offlineDelay(offlineChecks++,hasNetworkCallback));
    }
    private final Runnable tuneTimeout=this::retryLive;
    void armLiveTimeout(){main.removeCallbacks(tuneTimeout);main.postDelayed(tuneTimeout,18000);}
    void retryLive(){
        main.removeCallbacks(tuneTimeout);main.removeCallbacks(reconnectLive);
        if(!world||player.isPlaying()||!player.getPlayWhenReady())return;
        if(!connected()){
            player.stop();scheduleLiveWait();changed();return;
        }
        if(liveFailures>=3){player.pause();player.stop();error="Sin señal";changed();return;}
        player.stop();main.postDelayed(reconnectLive,1200L<<liveFailures++);changed();
    }
    // Explore uses the normal player. Suspend queue modes only while paging.
    private boolean exploring,previousShuffle;
    private int previousRepeat;
    void leaveExplore(){
        if(!exploring)return;
        exploring=false;
        player.setShuffleModeEnabled(previousShuffle);
        player.setRepeatMode(previousRepeat);
        endless.flow=false;
    }
    void beginWorldPlayback(){
        leaveExplore();
        if(!world){
            if(radio.active)radio.stop();
            trackListening(true);resetClock();
            toggleVideo(false);save(true);skipBefore=player.getSkipSilenceEnabled();world=true;endTrack=false;crossfade.cancel();
        }
        cancelRecovery();cancelWarm();player.stop();error="";
        player.setShuffleModeEnabled(false);player.setRepeatMode(Player.REPEAT_MODE_OFF);
        player.setPlaybackSpeed(1f);player.setSkipSilenceEnabled(false);
    }
    void tuneWorld(JSONObject a)throws Exception{
        if(FeaturePolicy.blocked("radio")){notifyUi("Radio en pausa");return;}
        android.net.Uri stream=android.net.Uri.parse(a.getString("url"));
        if(!"https".equals(stream.getScheme())||stream.getHost()==null||stream.getUserInfo()!=null)return;
        beginWorldPlayback();
        main.removeCallbacks(reconnectLive);liveWaiting=false;liveFailures=0;station=a.getInt("station");stationKey=stream.toString().substring(8);
        String key="live:"+station;
        JSONObject tag=new JSONObject().put("id",key).put("kind","broadcast").put("title",a.getString("name")).put("artist",a.optString("place"));
        MediaItem live=new MediaItem.Builder().setUri(stream).setMediaId(key).setTag(tag.toString())
            .setMediaMetadata(new MediaMetadata.Builder().setTitle(a.getString("name")).setArtist(a.optString("place")).build()).build();
        var http=new DefaultHttpDataSource.Factory().setUserAgent("Nextbox Radio/2.0").setConnectTimeoutMs(9000).setReadTimeoutMs(12000);
        player.setMediaSource(new DefaultMediaSourceFactory(http).createMediaSource(live));
        player.prepare();player.play();
        main.removeCallbacks(tuneTimeout);main.postDelayed(tuneTimeout,18000);
    }
    private void endWorldPlayback(){
        main.removeCallbacks(reconnectLive);main.removeCallbacks(tuneTimeout);
        liveWaiting=false;
        // Keep a nonempty timeline until the replacement is ready. Clearing it
        // tears down the notification and a delayed System UI STOP can hit the next song.
        player.pause();player.stop();
        player.setRepeatMode(prefs.getInt("repeat",0));player.setShuffleModeEnabled(prefs.getBoolean("shuffle",false));
        player.setPlaybackSpeed(prefs.getFloat("speed",1));player.setSkipSilenceEnabled(skipBefore);
        world=false;error="";
    }
    void leaveWorld()throws Exception{
        if(!world)return;
        JSONArray songs=new JSONArray();
        for(String json:savedQueue)songs.put(new JSONObject(json));
        endWorldPlayback();
        if(songs.length()>0)restoreQueue(songs,savedOrder);
        else player.clearMediaItems();
        rev++;if(showing())ui.event("state",state(-1));changed();
    }
    void save(boolean list){
        if(world)return;
        if(restoringOrder||!loaded&&player.getMediaItemCount()==0&&!queueTouched)return;
        resumeIndex=player.getCurrentMediaItemIndex();resumePosition=player.getCurrentPosition();
        var edit=prefs.edit()
            .putBoolean("shuffle",exploring?previousShuffle:player.getShuffleModeEnabled()).putInt("repeat",exploring?previousRepeat:player.getRepeatMode())
            .putFloat("speed",player.getPlaybackParameters().speed).putBoolean("low",low).putBoolean("automatic",automatic).putBoolean("mobileWarm",mobileWarm);
        if(list)saveQueue();
        if(queueDirty&&libraryIO.isShutdown())commitQueue();
        else checkpoint();
        edit.apply();
    }
    final ListenClock clock=new ListenClock();
    private String listeningId="",listeningTag="";
    private int historyEpoch,statsRequest;
    private boolean readingSignals,signalsAgain;
    private void resetClock(){clock.reset();listeningId="";listeningTag="";}
    void trackListening(boolean flush){
        if(clearingStats||privateListening||world){resetClock();return;}
        MediaItem item=player.getCurrentMediaItem();
        if(item==null||item.localConfiguration==null||!(item.localConfiguration.tag instanceof String tag)
            ||item.mediaId.startsWith("live:")){resetClock();return;}
        if(!listeningId.equals(item.mediaId)){
            resetClock();listeningId=item.mediaId;listeningTag=tag;
        }
        sampleListening(player.getCurrentPosition(),player.getDuration(),player.isPlaying(),flush,false);
    }
    private void sampleListening(long pos,long duration,boolean playing,boolean flush,boolean skip){
        if(listeningId.isEmpty()||privateListening)return;
        int events=clock.sample(SystemClock.elapsedRealtime(),pos,duration,playing,
            player.getPlaybackParameters().speed,flush,skip);
        long seconds=clock.takeSeconds(flush);
        if(seconds>0)ListeningStore.count(getApplicationContext(),listeningId,listeningTag,System.currentTimeMillis(),seconds);
        if(events==0)return;
        try{
            var evt=new JSONObject().put("id",listeningId);
            if((events&ListenClock.START)!=0)evt.put("track",new JSONObject(listeningTag));
            if((events&ListenClock.BOOKMARK)!=0)evt.put("ms",clock.bookmark());
            if((events&ListenClock.FINISHED)!=0)evt.put("finished",true);
            if((events&ListenClock.SKIP)!=0)evt.put("skip",true);
            String payload=evt.toString();
            PlaybackStore.worker.execute(()->{
                try{
                    PlaybackStore.open(this).signal(payload);
                    main.post(this::requestSignals);
                }catch(Exception ignored){main.post(()->notifyUi("No se pudo guardar esta escucha"));}
            });
        }catch(JSONException ignored){}
    }
    @Override public void onPositionDiscontinuity(Player.PositionInfo old,Player.PositionInfo next,int reason){
        if(reason==Player.DISCONTINUITY_REASON_SEEK)automaticAdvance=false;
        if(privateListening||old.mediaItem==null||!old.mediaItem.mediaId.equals(listeningId))return;
        boolean moved=next.mediaItem==null||old.mediaItemIndex!=next.mediaItemIndex||
            !listeningId.equals(next.mediaItem.mediaId)||reason==Player.DISCONTINUITY_REASON_AUTO_TRANSITION;
        sampleListening(old.positionMs,clock.duration,false,true,moved&&reason==Player.DISCONTINUITY_REASON_SEEK);
        if(moved)resetClock();
        else clock.anchor(SystemClock.elapsedRealtime(),next.positionMs,player.isPlaying(),player.getPlaybackParameters().speed);
    }
    void requestSignals(){
        if(!showing()||privateListening||clearingStats||libraryIO.isShutdown())return;
        if(readingSignals){signalsAgain=true;return;}
        int epoch=historyEpoch;
        readingSignals=true;
        PlaybackStore.worker.execute(()->{
            JSONArray rows;
            try{rows=PlaybackStore.open(this).signals();}catch(Exception ignored){rows=new JSONArray();}
            final JSONArray batch=rows;
            main.post(()->{
                readingSignals=false;
                if(epoch==historyEpoch&&showing()&&!privateListening&&batch.length()>0)ui.event("listening",batch);
                if(signalsAgain){signalsAgain=false;requestSignals();}
            });
        });
    }
    void acknowledge(int through){
        if(through<=0)return;
        PlaybackStore.worker.execute(()->{
            try{
                var rows=PlaybackStore.open(this).rows();
                if(through<=rows.serial())rows.acknowledge(through);
            }catch(RuntimeException ignored){/* Unconfirmed events are safe to redeliver. */}
        });
    }
    private void setPrivate(boolean enabled){
        if(privateListening==enabled)return;
        if(enabled)trackListening(true);
        historyEpoch++;resetClock();privateListening=enabled;activityShare.sync();
        prefs.edit().putBoolean("privateListening",enabled).apply();
        if(!enabled){trackListening(false);requestSignals();}
    }
    private boolean clearingStats;
    private void reportCleared(String operation,boolean ok){
        if(ui!=null)try{
            ui.event("historyCleared",new JSONObject().put("ok",ok).put("operation",operation));
        }catch(JSONException ignored){}
    }
    private void clearActivity(String operation){
        if(clearingStats)return;
        if(!operation.isEmpty()&&operation.equals(prefs.getString("lastClear",""))){
            reportCleared(operation,true);return;
        }
        clearingStats=true;
        disk.replayTop(null);
        historyEpoch++;statsRequest++;resetClock();
        PlaybackStore.worker.execute(()->{
            try{PlaybackStore.open(this).rows().clear("signals");}
            catch(Exception problem){
                main.post(()->{clearingStats=false;reportCleared(operation,false);});
                return;
            }
            ListeningStore.read(getApplicationContext(),true,result->{
                boolean ok=result!=null&&(operation.isEmpty()||prefs.edit().putString("lastClear",operation).commit());
                main.post(()->{
                    clearingStats=false;
                    if(ok&&ui!=null)ui.event("stats",result);
                    reportCleared(operation,ok);
                    if(ok){trackListening(false);requestSignals();}
                });
            });
        });
    }
    void requestStats(boolean clear){
        if(clear){clearActivity("");return;}
        if(clearingStats)return;
        trackListening(true);
        int ticket=++statsRequest;
        ListeningStore.read(getApplicationContext(),clear,result->main.post(()->{
            if(ticket!=statsRequest||ui==null)return;
            if(result==null)notifyUi("No se pudieron actualizar las estadísticas");
            else ui.event("stats",result);
        }));
    }
    JSONObject state(int seen) throws Exception {
        if(world)return new JSONObject().put("sleep",sleepDisplay()).put("softenSleep",softenSleep).put("offlineWait",liveWaiting).put("live",true).put("station",station).put("stationKey",stationKey).put("rev",rev)
            .put("playing",player.isPlaying()).put("waiting",player.getPlayWhenReady()&&!player.isPlaying()&&error.isEmpty()).put("error",error);
        JSONObject o=new JSONObject().put("exploring",exploring).put("endless",endless.enabled).put("endlessPaused",endless.paused())
            .put("endlessEmpty",endless.empty).put("nativeListening",true).put("flowRunning",flowQueue!=null&&flowQueue.equals(queueIds())).put("cacheMB",disk.limit()).put("keepPast",disk.past).put("cacheBytes",disk.used()).put("mix",mix.state()).put("onAir",radio.onAir()).put("hibiCaption",radio.caption).put("bubble",bubble.enabled()).put("rev",rev).put("idx",player.getCurrentMediaItemIndex())
            .put("ms",player.getCurrentPosition()).put("dur",Math.max(0,player.getDuration()))
            .put("playing",player.isPlaying()).put("waiting",recovering || player.getPlaybackState()==Player.STATE_BUFFERING)
            .put("play",player.getPlayWhenReady() && player.getPlaybackState()!=Player.STATE_ENDED)
            .put("shuffle",player.getShuffleModeEnabled()).put("repeat",player.getRepeatMode())
            .put("speed",player.getPlaybackParameters().speed).put("low",low).put("automatic",automatic).put("mobileWarm",mobileWarm).put("sleep",sleepDisplay()).put("softenSleep",softenSleep)
            .put("error",error).put("video",!visualId.isEmpty()).put("videoReady",videoReady).put("loopClip",loopClip).put("aspect",aspect).put("videoOffset",visualOffset).put("tint",art.tint).put("height",videoHeight)
            .put("skipSilence",player.getSkipSilenceEnabled());
        var f=player.getAudioFormat();
        if(f!=null) o.put("format",String.valueOf(f.sampleMimeType).replace("audio/","").toUpperCase(Locale.ROOT))
            .put("rate",f.bitrate).put("hz",f.sampleRate);
        o.put("underruns",underruns).put("focusInterruptions",focusInterruptions).put("rebuffers",rebuffers)
            .put("lastUnderrunSec",lastUnderrun==0?-1:(SystemClock.elapsedRealtime()-lastUnderrun)/1000);
        o.put("skipUnavailable",skipUnavailable).put("unmeteredDownloads",unmeteredDownloads).put("metered",meteredRoute).put("dataRestricted",dataRestricted).put("offlineWait",waitingNetwork).put("bufferMs",player.getTotalBufferedDuration()).put("bufferEnd",Math.max(0,player.getBufferedPosition())).put("warmCount",warmCount).put("stalls",stalls).put("retries",retries).put("pending",pending.size());
        if(output!=null)return output.project(o,seen<0);
        if(seen!=rev){
            o.put("queue",queue());
            JSONArray order=new JSONArray();
            for(int index:shuffleOrder())order.put(index);
            o.put("order",order);
        }
        return o;
    }
    final CoverStore art=new CoverStore();
    void changed(){
        art.update(this);
        if(showing()) try{ui.event("state",state(rev));}catch(Exception ignored){}
        NowWidget.refresh(this,player);bubble.refresh();verses.refresh();
    }
    private List<String> flowQueue;
    private List<String> queueIds(){
        List<String> ids=new ArrayList<>();
        for(int k=0;k<player.getMediaItemCount();k++)ids.add(player.getMediaItemAt(k).mediaId);
        return ids;
    }
    private void stopFlow(){
        flowQueue=null;endless.reset(false);endless.schedule();
    }
    void continueBackgroundFlow(){
        if(flowQueue==null)return;
        if(world||radio.active||player.getShuffleModeEnabled()||player.getRepeatMode()!=Player.REPEAT_MODE_OFF||!flowQueue.equals(queueIds())){
            stopFlow();return;
        }
        int i=player.getCurrentMediaItemIndex(),n=flowQueue.size();
        if(i<0||n<4||n-i>3)return;
        List<MediaItem> next=new ArrayList<>();
        Set<String> excluded=new HashSet<>(flowQueue.subList(Math.max(0,i-2),n));
        for(int k=0;k<i&&next.size()<18;k++){
            MediaItem track=player.getMediaItemAt(k);
            if(excluded.add(track.mediaId))next.add(track);
        }
        if(next.isEmpty())return;
        Collections.shuffle(next);
        player.addMediaItems(next);
        if(i>5)player.removeMediaItems(0,i-5);
        flowQueue=queueIds();
    }
    @Override public void onEvents(Player p,Player.Events events){
        if(events.containsAny(Player.EVENT_MEDIA_ITEM_TRANSITION,Player.EVENT_IS_PLAYING_CHANGED,Player.EVENT_POSITION_DISCONTINUITY,
                Player.EVENT_MEDIA_METADATA_CHANGED,Player.EVENT_PLAYBACK_PARAMETERS_CHANGED,Player.EVENT_PLAYBACK_STATE_CHANGED))activityShare.sync();
        if(flowQueue!=null&&events.contains(Player.EVENT_TIMELINE_CHANGED)&&!flowQueue.equals(queueIds()))stopFlow();
        if(events.containsAny(Player.EVENT_MEDIA_ITEM_TRANSITION,Player.EVENT_TIMELINE_CHANGED,
                Player.EVENT_REPEAT_MODE_CHANGED,Player.EVENT_SHUFFLE_MODE_ENABLED_CHANGED,
                Player.EVENT_PLAY_WHEN_READY_CHANGED,Player.EVENT_IS_PLAYING_CHANGED)){
            browser.buttons();endless.schedule();
        }
        if(flowQueue!=null&&events.containsAny(Player.EVENT_MEDIA_ITEM_TRANSITION,Player.EVENT_IS_PLAYING_CHANGED)){
            main.post(()->{if(!showing()&&player.isPlaying())continueBackgroundFlow();});
        }
        if(!events.contains(Player.EVENT_IS_PLAYING_CHANGED)&&events.containsAny(Player.EVENT_MEDIA_ITEM_TRANSITION,
                Player.EVENT_POSITION_DISCONTINUITY,Player.EVENT_PLAYBACK_PARAMETERS_CHANGED,Player.EVENT_PLAYBACK_STATE_CHANGED))
            trackListening(!player.isPlaying());
        if(!visualId.isEmpty()&&events.containsAny(Player.EVENT_IS_PLAYING_CHANGED,Player.EVENT_POSITION_DISCONTINUITY,Player.EVENT_PLAYBACK_PARAMETERS_CHANGED))syncScreen.run();
        if(events.containsAny(Player.EVENT_IS_PLAYING_CHANGED,Player.EVENT_MEDIA_ITEM_TRANSITION,
                Player.EVENT_SHUFFLE_MODE_ENABLED_CHANGED,Player.EVENT_REPEAT_MODE_CHANGED,Player.EVENT_TIMELINE_CHANGED))scheduleWarm();
        if(events.containsAny(Player.EVENT_TIMELINE_CHANGED,Player.EVENT_SHUFFLE_MODE_ENABLED_CHANGED)){
            rev++;
            if(showing())try{ui.event("state",state(-1));}catch(Exception ignored){}
        }
        if(events.containsAny(Player.EVENT_MEDIA_ITEM_TRANSITION,Player.EVENT_IS_PLAYING_CHANGED,Player.EVENT_TIMELINE_CHANGED,
                Player.EVENT_PLAYBACK_STATE_CHANGED,Player.EVENT_PLAY_WHEN_READY_CHANGED,Player.EVENT_SHUFFLE_MODE_ENABLED_CHANGED,
                Player.EVENT_REPEAT_MODE_CHANGED,Player.EVENT_PLAYBACK_PARAMETERS_CHANGED)){
            save(events.containsAny(Player.EVENT_TIMELINE_CHANGED,Player.EVENT_SHUFFLE_MODE_ENABLED_CHANGED));changed();
        }
    }
    @Override public void onMediaItemTransition(MediaItem i,int reason){
        automaticAdvance=reason==Player.MEDIA_ITEM_TRANSITION_REASON_AUTO;
        reachedReady=player.getPlaybackState()==Player.STATE_READY;
        if(i!=null&&!world)try{repairCover(at(player.getCurrentMediaItemIndex()));}catch(Exception ignored){}
        if(!visualTrack.isEmpty()&&!current().equals(visualTrack)){
            boolean follow=loopClip&&!hiddenVideo&&!exploring&&!world&&output==null;
            toggleVideo(false);
            if(follow&&Catalog.supported(current())&&current().contains("youtube.com/watch")){
                loopClip=true;watch(current());
            }
        }
        cancelRecovery();
        error="";
        if(endTrack && (reason==Player.MEDIA_ITEM_TRANSITION_REASON_AUTO || reason==Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT)){
            endTrack=false;player.pause();
        }
    }
    @Override public void onPlaybackStateChanged(int state){
        if(state==Player.STATE_READY)reachedReady=true;
        if(state==Player.STATE_BUFFERING&&reachedReady&&player.getPlayWhenReady()){
            rebuffers++;reachedReady=false;
        }
        main.removeCallbacks(watchdog);
        if(player.getPlayWhenReady()&&state!=Player.STATE_ENDED)main.postDelayed(watchdog,2000);
        if(state==Player.STATE_ENDED)endTrack=false;
        if(world&&state==Player.STATE_BUFFERING&&player.getPlayWhenReady())armLiveTimeout();
        if(world&&state==Player.STATE_ENDED)main.post(this::retryLive);
        if(state==Player.STATE_READY){main.removeCallbacks(tuneTimeout);error="";recovering=false;}
    }
    @Override public void onPlayerError(PlaybackException e){
        if(world){retryLive();return;}
        recoverSource(false);
    }
    void recoverSource(boolean stalled){
        if(stalled)stalls++;
        String id=current();
        if(recovering)return;
        if(FeaturePolicy.blocked("streaming") && id.startsWith("https://") && !vault.audio(id).isFile()){
            cancelRecovery();player.pause();error="Streaming en pausa. Puedes escuchar tus descargas.";notifyUi(error);changed();return;
        }
        if(id.startsWith("https://")&&player.getPlayWhenReady()&&!connected()&&!vault.audio(id).isFile()){
            if(nextAvailableOffline())return;
            waitingNetwork=recovering=true;
            monitor.reset();
            if(stalled)player.stop();
            main.removeCallbacks(reconnect);
            main.postDelayed(reconnect,NetworkPolicy.offlineDelay(offlineChecks++,hasNetworkCallback));
            if(connected())main.post(reconnect);
            changed();return;
        }
        if(id.startsWith("https://") && player.getPlayWhenReady() && failures<3 && !vault.audio(id).isFile()){
            retries++;int attempt=++failures;
            Boolean used=openedQuality.remove(id);
            boolean previousEco=used!=null?used:economy();
            if(stalled||attempt>1)cautiousUntil=SystemClock.elapsedRealtime()+120000;
            Catalog.recover(id,previousEco,attempt);
            sourceEpoch++;
            long pos=Math.max(0,player.getCurrentPosition());
            int ticket=++generation;
            recovering=true;
            monitor.reset();
            if(stalled)player.stop();
            main.postDelayed(()->{
                if(ticket!=generation || !current().equals(id) || !player.getPlayWhenReady())return;
                recovering=false;
                player.seekTo(NetworkPolicy.resumePoint(pos,stalled));
                player.prepare();
            },attempt==1?350:1100);
            changed();return;
        }
        cancelRecovery();Catalog.invalidate(id);openedQuality.remove(id);
        error=id.startsWith("content://")?"No se pudo leer el archivo local. Vuelve a vincularlo.":
            vault.audio(id).isFile()?"No se pudo leer la descarga. Vuelve a descargar la canción.":
            "No pudimos continuar. Comprueba tu conexión y vuelve a intentar.";
        player.pause();notifyUi(error);changed();
    }
    void notifyUi(String msg){if(ui!=null)ui.event("toast",msg);}
    float aspect=16f/9;
    private void prepareVisual(Uri uri){
        var item=new MediaItem.Builder().setUri(uri);
        if(loopClip)item.setClippingConfiguration(new MediaItem.ClippingConfiguration.Builder()
            .setStartPositionMs(0).setEndPositionMs(8000).build());
        screen.setRepeatMode(loopClip?Player.REPEAT_MODE_ONE:Player.REPEAT_MODE_OFF);
        screen.setMediaItem(item.build(),loopClip?0:Math.max(0,player.getCurrentPosition()+visualOffset));
        screen.prepare();watchBuffer();syncScreen.run();changed();
    }
    void toggleVideo(boolean yes){
        if(yes){watch(current());return;}
        main.removeCallbacks(syncScreen);
        loopClip=false;resetClipTimer();visualTrack=visualId="";visualOffset=0;videoReady=false;crossfade.schedule();
        screen.stop();screen.clearMediaItems();changed();
    }
    void watchLocal(Uri uri){
        if(output!=null)return;
        if(visualId.isEmpty())loopClip=true;
        if(current().isEmpty()||uri==null||!"content".equals(uri.getScheme()))return;
        resetClipTimer();radio.silence();
        visualId=uri.toString();visualTrack=current();crossfade.cancel();visualOffset=storedShift();
        alternate=true;videoReady=false;aspect=16f/9;
        prepareVisual(uri);
    }
    void watch(String url){
        if(FeaturePolicy.blocked("video")){notifyUi("Vídeos en línea en pausa");return;}
        if(current().isEmpty()||!Catalog.supported(url))return;
        radio.silence();
        visualId=url;visualTrack=current();crossfade.cancel();visualOffset=storedShift();
        loadVisual(false);
    }
    private void loadVisual(boolean mux){
        resetClipTimer();alternate=mux;videoReady=false;aspect=16f/9;
        Uri uri=new Uri.Builder().scheme("nyx").authority(mux?"mux":"video").appendQueryParameter("id",visualId).build();
        prepareVisual(uri);
    }
    void play(){
        cancelRecovery();liveWaiting=false;error="";
        if(player.getPlaybackState()==Player.STATE_ENDED)player.seekToDefaultPosition(0);
        if(player.getPlaybackState()==Player.STATE_IDLE)player.prepare();
        player.play();
    }
    int usageRevision;
    void requestUsage(){
        if(libraryIO.isShutdown())return;
        int ticket=++usageRevision;
        libraryIO.execute(()->{
            try{
                JSONObject report=StorageReport.read(this);
                main.post(()->{
                    if(ui==null||ticket!=usageRevision||libraryIO.isShutdown())return;
                    try{ui.event("storageInfo",report.put("queued",downloadQueue.values().stream().filter(t->!t.has("_failed")).count()));}catch(Exception ignored){}
                });
            }catch(Exception e){main.post(()->{if(ticket==usageRevision&&ui!=null)ui.event("storageInfo",new JSONObject());});}
        });
    }
    void cleanPartials(){
        if(!loaded||downloadQueue.values().stream().anyMatch(t->!t.has("_failed"))||fixingCovers||!coversInFlight.isEmpty()){
            notifyUi("Espera a que terminen las descargas y portadas, o cancela las pendientes.");
            requestUsage();return;
        }
        // Serialized with audio and cover writers. New transfers join the queue after the cleanup.
        downloads.execute(()->{
            long freed=StorageReport.clean(vault.root);
            main.post(()->{
                if(libraryIO.isShutdown())return;
                for(JSONObject task:downloadQueue.values())if(task.has("_failed")){
                    String id=task.optString("id");
                    downloadBytes.remove(id);
                    transferEvent(task,vault.partialSize(id),-1,"failed",task.optString("_failed"));
                }
                notifyUi(freed>0?"Se eliminaron los fragmentos incompletos":"No se eliminó ningún archivo");
                requestUsage();
            });
        });
    }
    // Preserve the displayed order when inserting in a shuffled timeline. Media3's
    // default insertion chooses a random slot even for an explicit "play next".
    private void enqueue(MediaItem item,boolean next){
        int n=player.getMediaItemCount(),current=player.getCurrentMediaItemIndex();
        int insert=next&&n>0?current+1:n;
        if(!player.getShuffleModeEnabled()||n==0){player.addMediaItem(insert,item);return;}
        Timeline tl=player.getCurrentTimeline();
        int[] order=new int[n+1];
        int at=tl.getFirstWindowIndex(true),slot=0;
        for(int k=0;k<n;k++){
            if(at==C.INDEX_UNSET)throw new IllegalStateException("Cola incompleta");
            order[slot++]=at>=insert?at+1:at;
            if(next&&at==current)order[slot++]=insert;
            at=tl.getNextWindowIndex(at,Player.REPEAT_MODE_OFF,true);
        }
        if(!next)order[slot++]=insert;
        if(slot!=order.length)throw new IllegalStateException("Orden de reproducción incompleto");
        player.addMediaItem(insert,item);
        player.setShuffleOrder(new androidx.media3.exoplayer.source.ShuffleOrder.DefaultShuffleOrder(order,System.nanoTime()));
    }
    void command(String cmd,JSONObject arg) throws Exception {
        if(output!=null&&output.route(cmd,arg))return;
        if(world&&Arrays.asList("enqueue","remove","move","clear","skip","clip","video","shuffle","repeat","seek").contains(cmd))leaveWorld();
        if(exploring&&Arrays.asList("endFlow","clear","shuffle","repeat","enqueue","move","remove","live","hibiRadio").contains(cmd))leaveExplore();
        if((flowQueue!=null||endless.flow)&&Arrays.asList("clear","shuffle","repeat","enqueue","move","remove","live","hibiRadio","endFlow").contains(cmd))stopFlow();
        int i=player.getCurrentMediaItemIndex(),n=player.getMediaItemCount(),j=arg.optInt("i");
        switch(cmd){
            case "replayTop" -> disk.replayTop(privateListening?null:arg.optJSONArray("ids"));
            case "privateListening" -> setPrivate(arg.optBoolean("enabled"));
            case "ackListening" -> acknowledge(j);
            case "clearStats" -> clearActivity(arg.optString("operation"));
            case "warmCount" -> {warmCount=Math.max(0,Math.min(5,j));prefs.edit().putInt("warmCount",warmCount).apply();crossfade.metered();scheduleWarm();}
            case "skipSpeech" -> radio.silence();
            case "verseMode" -> verses.mode();
            case "start" -> {
                boolean clip=arg.optBoolean("video")&&arg.optBoolean("loop");
                set(arg.getJSONArray("queue"),j,Math.max(0,arg.optLong("resume")),true,arg.optBoolean("video")&&!clip);
                if(clip){loopClip=true;toggleVideo(true);}
                if(arg.optBoolean("explore")){
                    previousShuffle=player.getShuffleModeEnabled();
                    previousRepeat=player.getRepeatMode();
                    exploring=true;
                    player.setShuffleModeEnabled(false);
                    player.setRepeatMode(Player.REPEAT_MODE_OFF);
                }
                if(arg.optBoolean("continuous"))flowQueue=queueIds();
                endless.flow=arg.optBoolean("flow")||flowQueue!=null;
                endless.schedule();
            }
            case "endFlow" -> {
                if(arg.has("keepVideo")&&!arg.optBoolean("keepVideo")&&videoOpen())toggleVideo(false);
                flowQueue=null;endless.flow=false;endless.schedule();
            }
            case "exploreVideo" -> {
                if(!exploring||world||!current().equals(arg.optString("track")))return;
                boolean enabled=arg.optBoolean("enabled");
                if(enabled==videoOpen())return;
                if(enabled&&(FeaturePolicy.blocked("streaming")||FeaturePolicy.blocked("video")))return;
                if(enabled&&arg.optBoolean("auto")&&(low||meteredRoute||dataRestricted||hiddenVideo||!player.isPlaying()))return;
                toggleVideo(enabled);
            }
            case "endless" -> {
                endless.cancel();endless.enabled=arg.optBoolean("enabled");
                prefs.edit().putBoolean("endless",endless.enabled).apply();
                endless.schedule();
            }
            case "toggle" -> {if(player.getPlayWhenReady() && player.getPlaybackState()!=Player.STATE_ENDED)player.pause();else play();}
            case "next" -> {if(player.hasNextMediaItem())player.seekToNextMediaItem();else if(n>0)player.seekToDefaultPosition(0);play();}
            case "prev" -> {if(player.getCurrentPosition()>3500 || !player.hasPreviousMediaItem())player.seekTo(0);else player.seekToPreviousMediaItem();play();}
            case "seek" -> player.seekTo(Math.max(0,arg.getLong("ms")));
            case "skip" -> {
                if(arg.has("exploreId")){
                    if(!exploring)return;
                    String target=arg.getString("exploreId");
                    // A window may have shifted while the finger was down.
                    if(j<0||j>=n||!target.equals(player.getMediaItemAt(j).mediaId)){
                        for(j=0;j<n&&!target.equals(player.getMediaItemAt(j).mediaId);j++){}
                    }
                }
                if(j>=0 && j<n){player.seekToDefaultPosition(j);play();}
            }
            case "flowMore" -> {
                JSONArray old=arg.getJSONArray("expected"),tail=arg.getJSONArray("tracks");
                if(world||radio.active||i!=j||i<0||n-i>3||n!=old.length()||tail.length()>24||
                    player.getShuffleModeEnabled()||player.getRepeatMode()!=Player.REPEAT_MODE_OFF)return;
                for(int k=0;k<n;k++)if(!old.getString(k).equals(player.getMediaItemAt(k).mediaId))return;
                List<MediaItem> more=new ArrayList<>();
                for(int k=0;k<tail.length();k++)more.add(item(tail.getJSONObject(k),false));
                if(!more.isEmpty()){
                    player.addMediaItems(more);
                    if(i>5)player.removeMediaItems(0,i-5);
                    if(flowQueue!=null)flowQueue=queueIds();
                }
            }
            case "relatedTail" -> {
                JSONArray old=arg.getJSONArray("expected"),tail=arg.getJSONArray("tracks");
                if(world||radio.active||i!=0||old.length()!=n||n==0)return;
                for(int k=0;k<n;k++)if(!old.getString(k).equals(player.getMediaItemAt(k).mediaId))return;
                List<MediaItem> items=new ArrayList<>();
                for(int k=0;k<tail.length();k++)items.add(item(tail.getJSONObject(k),false));
                if(!items.isEmpty()){
                    player.replaceMediaItems(1,n,items);
                    // Keep the seed first so the random order cannot end on the seed.
                    if(player.getShuffleModeEnabled()){
                        int[] order=shuffleOrder();
                        for(int k=1;k<order.length;k++){
                            if(order[k]!=0)continue;
                            order[k]=order[0];order[0]=0;
                            player.setShuffleOrder(new androidx.media3.exoplayer.source.ShuffleOrder.DefaultShuffleOrder(order,System.nanoTime()));
                            break;
                        }
                    }
                }
            }
            case "enqueue" -> enqueue(item(arg.getJSONObject("song"),false),arg.optBoolean("next"));
            case "remove" -> {
                if(j<0||j>=n)return;
                undoTrack=player.getMediaItemAt(j);undoIndex=j;
                player.removeMediaItem(j);
                undoOrder=queueIds();undoShuffle=player.getShuffleModeEnabled();undoUntil=SystemClock.elapsedRealtime()+6500;
                undoTicket++;
                if(showing())ui.event("removed",new JSONObject().put("ticket",undoTicket));
            }
            case "undoRemove" -> {
                if(undoTrack==null||undoTicket!=arg.optInt("ticket")||undoShuffle!=player.getShuffleModeEnabled()||!queueIds().equals(undoOrder)||
                    world||SystemClock.elapsedRealtime()>undoUntil){notifyUi("La cola ya cambió");return;}
                player.addMediaItem(Math.min(undoIndex,n),undoTrack);
                undoTrack=null;
            }
            case "move" -> {int k=arg.getInt("to");if(j>=0 && j<n && k>=0 && k<n)player.moveMediaItem(j,k);}
            case "clear" -> {endless.cancel();endless.enabled=false;prefs.edit().putBoolean("endless",false).apply();if(radio.active){radio.stop();n=player.getMediaItemCount();}if(n>0){player.removeMediaItems(i+1,n);player.removeMediaItems(0,i);}}
            case "shuffle" -> player.setShuffleModeEnabled(!player.getShuffleModeEnabled());
            case "repeat" -> player.setRepeatMode((player.getRepeatMode()+1)%3);
            case "video" -> {
                if(visualId.isEmpty())loopClip=arg.optBoolean("loop",false);
                toggleVideo(visualId.isEmpty());
            }
            case "loopClip" -> {
                if(!videoOpen()||loopClip==arg.optBoolean("enabled"))return;
                loopClip=arg.optBoolean("enabled");
                if(visualId.startsWith("content:"))watchLocal(Uri.parse(visualId));else loadVisual(alternate);
            }
            case "clip" -> {if(current().equals(arg.optString("track"))){
                loopClip=arg.optBoolean("loop",true);watch(arg.getString("url"));
            }}
            case "offsetVideo" -> {if(!loopClip)adjustVideo(arg);return;}
            case "height" -> {
                videoHeight=j==360||j==1080?j:720;
                prefs.edit().putInt("height",videoHeight).apply();
                if(!visualId.isEmpty()&&!visualId.startsWith("content:"))loadVisual(false);
            }
            case "silence" -> {
                player.setSkipSilenceEnabled(!player.getSkipSilenceEnabled());
                prefs.edit().putBoolean("skipSilence",player.getSkipSilenceEnabled()).apply();
            }
            case "speed" -> player.setPlaybackSpeed((float)Math.min(2,Math.max(.5,arg.getDouble("value"))));
            case "voiceIndex" -> {
                String source=arg.optString("src");
                if(source.matches("yt|sc|bc|local")&&arg.optJSONArray("likes")!=null){
                    prefs.edit().putString("voiceSource",source).apply();
                    browser.syncFavorites(arg);
                }
            }
            case "cacheSettings" -> {
                disk.configure(arg.optInt("past",disk.past),arg.optInt("size",disk.limit()));
                scheduleWarm();changed();
            }
            case "storageInfo" -> {requestUsage();return;}
            case "discardPartials" -> {cleanPartials();return;}
            case "clearCache" -> {
                cancelWarm();
                boolean protect=!world&&player.getPlaybackState()!=Player.STATE_IDLE&&player.getPlaybackState()!=Player.STATE_ENDED;
                prefetch.execute(()->{
                    disk.trim(true,protect);
                    main.post(()->{if(!prefetch.isShutdown()){notifyUi(disk.used()>0?"Se conservó la canción actual":"Caché de reproducción vaciada");changed();requestUsage();}});
                });
            }
            case "mix" -> mix.update(arg);
            case "low" -> {low=!low;scheduleWarm();save(false);}
            case "quality" -> {
                String mode=arg.optString("mode","auto");
                low=mode.equals("low");crossfade.schedule();automatic=mode.equals("auto");scheduleWarm();save(false);
            }
            case "mobileWarm" -> {mobileWarm=!mobileWarm;crossfade.schedule();scheduleWarm();}
            case "sleep" -> {
                if(arg.has("soften")){
                    softenSleep=arg.optBoolean("soften",true);
                    prefs.edit().putBoolean("softenSleep",softenSleep).apply();
                }
                if(arg.has("extend")){
                    if(sleepRemaining()>0)armSleep(Math.min(180*60000L,sleepRemaining()+300000L),false);
                }else if(arg.has("delayMs"))armSleep(Math.max(1000L,Math.min(25*3600000L,arg.getLong("delayMs"))),false);
                else if(arg.has("i"))armSleep(Math.min(180,Math.max(0,j))*60000L,j<0);
                else refreshSleep();
            }
            case "eq","eqPreview" -> {
                if(cmd.equals("eq"))prefs.edit().putString("fx",arg.toString()).apply();
                applyEffects(arg);
                if(cmd.equals("eq"))reportEffects();
                // A knob movement should neither rewrite the queue position nor refresh widgets.
                return;
            }
            case "effects" -> {reportEffects();return;}
            case "warmReport" -> {
                boolean forQueue=arg.optBoolean("queue");
                List<String> ids=forQueue?disk.indexedTracks():upcoming();
                int generation=warmGeneration;
                // Snapshot separately from the serial prefetch worker, even if it is waiting on a slow stream.
                libraryIO.execute(()->{
                    JSONArray report=new JSONArray();
                    for(String id:ids){
                        if(generation!=warmGeneration)return;
                        try{
                            boolean local=id.startsWith("content://")&&vault.registered(id);
                            boolean saved=vault.audio(id).isFile();
                            long bytes=local||saved?-1:disk.cachedStart(id);
                            long length=local||saved?-1:disk.knownLength(id);
                            String kind=local?"local":saved?"download":bytes<0?"cached":bytes>0?"partial":"none";
                            report.put(new JSONObject().put("id",id).put("bytes",bytes).put("kind",kind).put("total",length));
                        }catch(Exception ignored){}
                    }
                    main.post(()->{if(showing()&&generation==warmGeneration)ui.event(forQueue?"queueReport":"warmReport",report);});
                });
                // A read-only cache poll must not persist the player or refresh its widgets.
                return;
            }
            case "repairArt" -> upgradeCovers();
            case "skipUnavailable" -> {
                skipUnavailable=arg.optBoolean("enabled");
                prefs.edit().putBoolean("skipUnavailable",skipUnavailable).apply();
                if(skipUnavailable&&waitingNetwork)nextAvailableOffline();
            }
            case "downloadPolicy" -> {
                unmeteredDownloads=arg.optBoolean("unmetered");
                prefs.edit().putBoolean("unmeteredDownloads",unmeteredDownloads).apply();
                checkWaitingDownloads();
            }
            case "downloadBatch","pauseDownloads","resumeDownloads" -> {
                if(!cmd.equals("pauseDownloads")&&FeaturePolicy.blocked("downloads")){notifyUi("Descargas en pausa");return;}
                editingDownloads=true;
                try{
                    if(cmd.equals("downloadBatch")){
                        JSONArray songs=arg.getJSONArray("songs");
                        for(int index=0;index<songs.length();index++){
                            JSONObject track=songs.optJSONObject(index);
                            if(track==null)continue;
                            String id=track.optString("id");
                            JSONObject previous=downloadQueue.get(id);
                            if(!id.startsWith("https://")||removing.contains(id)||vault.audio(id).isFile()
                                ||(previous!=null&&!previous.has("_failed")))continue;
                            track.remove("_held");track.remove("_failed");
                            download(track);
                        }
                    }else{
                        boolean pause=cmd.equals("pauseDownloads");
                        for(JSONObject task:new ArrayList<>(downloadQueue.values())){
                            if(task.has("_failed")||task.optBoolean("_held")==pause)continue;
                            command(pause?"pauseDownload":"resumeDownload",task);
                        }
                    }
                }finally{editingDownloads=false;saveDownloads();}
            }
            case "pauseDownload","cancelDownload" -> {
                String id=arg.getString("id");
                JSONObject queued=downloadQueue.get(id);
                if(queued==null)return;
                var job=downloadTasks.remove(id);
                if(job!=null&&!job.cancel(true))return; // Completion is already on the main queue.
                pending.remove(id);waitingDownloads.remove(id);
                if(cmd.equals("pauseDownload")){
                    JSONObject held=new JSONObject(queued.toString()).put("_held",true);
                    downloadQueue.put(id,held);
                    transferEvent(held,0,-1,"paused");
                }else{
                    downloadQueue.remove(id);
                    downloads.execute(()->vault.discardPartial(id));
                    transferEvent(queued,0,-1,"cancelled");
                }
                saveDownloads();
            }
            case "resumeDownload" -> {
                String id=arg.getString("id");
                JSONObject held=downloadQueue.get(id);
                if(held==null||!held.optBoolean("_held"))return;
                if(FeaturePolicy.blocked("downloads")){notifyUi("Descargas en pausa");return;}
                JSONObject song=new JSONObject(held.toString());song.remove("_held");
                download(song);
            }
            case "download" -> {
                JSONObject next=arg.getJSONObject("song");
                JSONObject queued=downloadQueue.get(next.optString("id"));
                if(queued!=null&&queued.optBoolean("_held")){notifyUi("Descarga pausada. Reanúdala desde Biblioteca.");return;}
                next.remove("_held");next.remove("_failed");download(next);
            }
        }
        if(!editingDownloads){save(false);changed();}
    }
    // Promote a complete entry without resolving a new URL. Missing spans can only fall back to normal download.
    boolean cachedDownload(JSONObject song)throws Exception{
        String id=song.getString("id");
        if(!Catalog.supported(id)||vault.audio(id).isFile())return false;
        Catalog.Source src=disk.complete(id);
        if(src==null)return false;
        long len=disk.length(id,src.key);
        if(len<=0||len>AudioTransfer.CAP)return false;
        AudioTransfer.requireSpace(vault.root.getUsableSpace(),len);
        java.io.File tmp=java.io.File.createTempFile("cached-",".tmp",vault.root);
        var local=new CacheDataSource.Factory().setCache(mediaCache).createDataSource();
        try{
            try(var out=new java.io.FileOutputStream(tmp)){
                local.open(new DataSpec.Builder().setUri(src.url).setKey(src.key).setLength(len).build());
                byte[] buf=new byte[65536];
                while(len>0){
                    if(Thread.currentThread().isInterrupted())throw new java.io.InterruptedIOException();
                    int n=local.read(buf,0,(int)Math.min(len,buf.length));
                    if(n<=0)return false;
                    out.write(buf,0,n);len-=n;
                }
            }catch(IOException e){
                if(Thread.currentThread().isInterrupted())throw e;
                return false;
            }finally{local.close();}
            if(Thread.currentThread().isInterrupted())throw new java.io.InterruptedIOException();
            if(!Vault.playable(tmp))return false;
            vault.saveDownload(song,tmp);vault.discardPartial(id);return true;
        }finally{tmp.delete();}
    }
    void replayPending(){
        for(JSONObject song:downloadQueue.values()){
            String wait=waitingDownloads.get(song.optString("id"));
            String state=song.has("_failed")?"failed":song.optBoolean("_held")?"paused":wait!=null?"waiting":"queued";
            transferEvent(song,0,-1,state,wait!=null?wait:song.optString("_failed",""));
        }
    }
    void transferEvent(JSONObject song,long bytes,long total,String status){transferEvent(song,bytes,total,status,"");}
    void transferEvent(JSONObject song,long bytes,long total,String status,String problem){
        String id=song.optString("id");
        if(status.equals("done")||status.equals("cancelled"))downloadBytes.remove(id);
        else if(bytes>0)downloadBytes.put(id,bytes);
        else bytes=downloadBytes.getOrDefault(id,0L);
        if(ui==null)return;
        try{ui.event("transfer",new JSONObject().put("song",song).put("bytes",bytes).put("total",total)
            .put("status",status).put("restored",song.has("_failed")).put("problem",problem).put("left",pending.size()));}catch(Exception ignored){}
    }
    void applyAvailability(){
        if(FeaturePolicy.blocked("radio")&&world){
            try{leaveWorld();}catch(Exception ignored){player.pause();player.stop();}
        }
        if(FeaturePolicy.blocked("video")&&videoOpen()&&!visualId.startsWith("content:"))toggleVideo(false);
        if(FeaturePolicy.blocked("streaming")){
            cancelWarm();crossfade.cancel();
            String id=current();
            if(!world&&id.startsWith("https://")&&!vault.audio(id).isFile()&&disk.complete(id)==null){
                cancelRecovery();player.pause();player.stop();
                error="Streaming en pausa. Puedes escuchar tus descargas.";changed();
            }
        }else{
            if(error.startsWith("Streaming en pausa")){error="";changed();}
            scheduleWarm();
        }
        if(FeaturePolicy.blocked("downloads")){
            for(String id:new ArrayList<>(downloadTasks.keySet())){
                try{command("pauseDownload",new JSONObject().put("id",id));}catch(Exception ignored){}
            }
        }else if(!downloadQueue.isEmpty()){
            if(waitingDownloads.isEmpty())restartEligible();else checkWaitingDownloads();
        }
    }
    void download(JSONObject song) throws Exception {
        if(FeaturePolicy.blocked("downloads")){
            if(!downloadQueue.containsKey(song.optString("id"))){transferEvent(song,0,-1,"failed");notifyUi("Descargas en pausa");}
            return;
        }
        String id=song.getString("id");
        if(removing.contains(id)){notifyUi("Eliminando la descarga anterior");return;}
        if(!pending.add(id)){notifyUi("Esta canción ya está en la cola");return;}
        waitingDownloads.remove(id);
        JSONObject entry=new JSONObject(song.toString());
        downloadQueue.put(id,entry);saveDownloads();
        transferEvent(song,0,-1,"queued");
        downloadTasks.put(id,downloads.submit(()->{
            boolean ok;String reason="";
            main.post(()->{if(downloadQueue.get(id)==entry)transferEvent(song,0,-1,"active");});
            try{
                if(!cachedDownload(song))vault.download(song,low,(bytes,total)->main.post(()->{
                    if(downloadQueue.get(id)==entry)transferEvent(song,bytes,total,total==-2?"retry":"active");
                }),this::checkDownloadNetwork);
                ok=true;
            }catch(Exception|LinkageError e){
                ok=false;
                if(e instanceof AudioTransfer.LowSpace||vault.root.getUsableSpace()<AudioTransfer.RESERVE)reason="space";
                else if(e instanceof Vault.Waiting wait)reason=wait.reason;
                else reason=downloadWait();
            }
            final long partial=ok?0:vault.partialSize(id);
            final String problem=reason;
            final boolean saved=ok;
            main.post(()->{
                if(downloads.isShutdown())return;
                if(downloadQueue.get(id)!=entry){
                    if(saved){
                        JSONObject held=downloadQueue.get(id);
                        if(held!=null&&held.optBoolean("_held")){
                            downloadQueue.remove(id);saveDownloads();transferEvent(song,song.optLong("bytes"),-1,"done");
                        }
                        refreshLibrary();
                    }
                    return;
                }
                downloadTasks.remove(id);pending.remove(id);
                if(!saved&&!problem.isEmpty()&&!"space".equals(problem)){
                    // Unflagged Room rows retry on the next launch. Manual pauses and failures stay separate.
                    waitingDownloads.put(id,problem);
                    transferEvent(entry,partial,-1,"waiting",problem);
                    main.removeCallbacks(recheckDownloads);
                    main.postDelayed(recheckDownloads,650);
                    return;
                }
                if(saved)downloadQueue.remove(id);
                else try{entry.put("_failed",problem.isEmpty()?"network":problem);}catch(JSONException ignored){}
                saveDownloads();
                transferEvent(song,saved?song.optLong("bytes"):partial,-1,saved?"done":"failed",problem);
                if(saved){repairCover(song);refreshLibrary();}
            });
        }));
    }
    @Override public void onAudioSessionIdChanged(int id){
        if(id==effectSession)return;
        releaseFx();effectSession=id;
        if(id<=0)return;
        try{eq=new Equalizer(0,id);}catch(Exception ignored){}
        try{bass=new BassBoost(0,id);}catch(Exception ignored){}
        try{surround=new Virtualizer(0,id);}catch(Exception ignored){}
        applyEffects();
    }
    private static final int[] CENTERS={60,230,910,3600,14000};
    private static final int[] DETAIL={31,62,125,250,500,1000,2000,4000,8000,16000};
    static short bandLevel(JSONArray bands,int hz,short min,short max){
        // Interpolate gain in logarithmic frequency space for 3, 5, 10 or more device bands.
        int[] centers=bands.length()==10?DETAIL:CENTERS;
        int hi=1;
        while(hi<centers.length-1&&hz>centers[hi])hi++;
        int lo=hi-1;
        double fraction=Math.log(Math.max(1,hz)/(double)centers[lo])/Math.log(centers[hi]/(double)centers[lo]);
        double gain=bands.optInt(lo)+(bands.optInt(hi)-bands.optInt(lo))*Math.max(0,Math.min(1,fraction));
        return (short)Math.max(min,Math.min(max,Math.round(gain*100)));
    }
    private void reportEffects(){
        if(!showing())return;
        try{
            int count=0;
            if(eq!=null)try{count=eq.getNumberOfBands();}catch(RuntimeException ignored){}
            ui.event("effects",new JSONObject().put("bands",count).put("session",effectSession>0)
                .put("bass",bass!=null).put("space",surround!=null));
        }catch(Exception ignored){}
    }
    void applyEffects(){
        try{applyEffects(new JSONObject(prefs.getString("fx","{}")));}
        catch(JSONException ignored){}
        reportEffects();
    }
    void applyEffects(JSONObject fx){
        boolean enabled=fx.optBoolean("on");
        JSONArray bands=fx.optJSONArray("bands");
        int peak=0;
        if(enabled&&bands!=null)for(int i=0;i<Math.min(10,bands.length());i++)peak=Math.max(peak,bands.optInt(i));
        if(mix!=null)mix.headroom(Math.min(12,peak));
        if(eq!=null)try{
            if(enabled&&bands!=null&&(bands.length()==5||bands.length()==10)){
                short[] limit=eq.getBandLevelRange();
                int count=eq.getNumberOfBands();
                for(short i=0;i<count;i++){
                    int fallback=CENTERS[Math.round(4f*i/Math.max(1,count-1))];
                    int hz=0;
                    try{hz=eq.getCenterFreq(i)/1000;}catch(RuntimeException ignored){}
                    eq.setBandLevel(i,bandLevel(bands,hz>0?hz:fallback,limit[0],limit[1]));
                }
            }
            eq.setEnabled(enabled&&bands!=null);
        }catch(RuntimeException ignored){}
        // The output might support just one effect. Keep failures independent.
        if(bass!=null)try{
            int value=Math.max(0,Math.min(1000,fx.optInt("bass")));
            if(enabled&&value>0&&bass.getStrengthSupported())bass.setStrength((short)value);
            bass.setEnabled(enabled&&value>0);
        }catch(RuntimeException ignored){}
        if(surround!=null)try{
            int value=Math.max(0,Math.min(1000,fx.optInt("space")));
            if(enabled&&value>0&&surround.getStrengthSupported())surround.setStrength((short)value);
            surround.setEnabled(enabled&&value>0);
        }catch(RuntimeException ignored){}
    }
    void releaseFx(){
        for(AudioEffect effect:new AudioEffect[]{eq,bass,surround})if(effect!=null)effect.release();
        eq=null;bass=null;surround=null;
    }
    @Override public void onDestroy(){
        trackListening(true);
        endless.close();availability.detach();
        if(watchingDataSaver)unregisterReceiver(dataSaver);
        
        main.removeCallbacks(reconnectLive);main.removeCallbacks(tuneTimeout);
        try{getSystemService(ConnectivityManager.class).unregisterNetworkCallback(connection);}catch(RuntimeException ignored){}
        resetClipTimer();crossfade.release();radio.release();cancelRecovery();warmGeneration++;
        CacheWriter task=writer;if(task!=null)task.cancel();prefetch.shutdownNow();
        libraryRevision++;libraryIO.shutdownNow();
        main.removeCallbacksAndMessages(null);downloads.shutdownNow();save(true);
        activityShare.clear();browser.close();bubble.close();verses.stop();art.stop();screen.release();releaseFx();meter.close();player.removeListener(this);session.release();player.release();super.onDestroy();
    }
}
