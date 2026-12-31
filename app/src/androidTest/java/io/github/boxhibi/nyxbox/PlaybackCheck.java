package io.github.boxhibi.nyxbox;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.*;
import android.net.Uri;
import android.os.*;
import java.io.File;
import java.util.Arrays;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import org.json.*;

/** Device-only recovery check. Run on a disposable emulator with an empty queue. */
public final class PlaybackCheck extends Instrumentation implements ServiceConnection {
    private final CountDownLatch bound=new CountDownLatch(1);
    private Deck deck;
    private static final String ID="https://www.youtube.com/watch?v=NyxTestFile";
    private boolean live,dj,storage;
    @Override public void onCreate(Bundle args){
        super.onCreate(args);
        storage=args!=null&&"true".equals(args.getString("storage"));
        dj=args!=null&&"true".equals(args.getString("dj"));
        live=args!=null && "true".equals(args.getString("live"));
        start();
    }
    @Override public void onServiceConnected(ComponentName name,IBinder binder){
        deck=((Deck.Link)binder).get();bound.countDown();
    }
    @Override public void onServiceDisconnected(ComponentName name){}
    private <T> T ui(Callable<T> task) throws Exception {
        FutureTask<T> future=new FutureTask<>(task);
        runOnMainSync(future);return future.get();
    }
    private void until(Callable<Boolean> check,String reason) throws Exception {
        long deadline=SystemClock.elapsedRealtime()+12000;
        while(!ui(check)){
            if(SystemClock.elapsedRealtime()>deadline)throw new AssertionError(reason+ui(()->deck==null?"":" · "+deck.state(deck.rev)+" · state="+deck.player.getPlaybackState()+" suppression="+deck.player.getPlaybackSuppressionReason()+" service="+deck.isPlaybackOngoing()+" · "+deck.player.getPlayerError()));
            Thread.sleep(35);
        }
    }
    private static final String SECOND="https://www.youtube.com/watch?v=NyxTestFil2";
    // Silence is test data only. There is no sample audio in the application.
    private static File silence(Context app)throws Exception{
        File result=new File(app.getCacheDir(),"fixture.wav");
        int bytes=12*32000;
        var wav=java.nio.ByteBuffer.allocate(bytes+44).order(java.nio.ByteOrder.LITTLE_ENDIAN);
        wav.put("RIFF".getBytes()).putInt(bytes+36).put("WAVEfmt ".getBytes()).putInt(16)
            .putShort((short)1).putShort((short)1).putInt(16000).putInt(32000).putShort((short)2)
            .putShort((short)16).put("data".getBytes()).putInt(bytes);
        java.nio.file.Files.write(result.toPath(),wav.array());return result;
    }
    static final class Segment extends java.net.HttpURLConnection {
        final int start,end;final byte[] all;final boolean truncated;
        Segment(int start,byte[] all,boolean truncated)throws java.io.IOException{
            super(new java.net.URL("https://test.invalid/audio"));
            this.start=start;this.all=all;this.end=Math.min(start+200000,all.length);this.truncated=truncated;
        }
        public void connect(){} public boolean usingProxy(){return false;} public void disconnect(){}
        @Override public int getResponseCode(){return 206;}
        @Override public String getContentType(){return "audio/wav";}
        @Override public String getHeaderField(String name){
            return name.equals("Content-Range")?"bytes "+start+"-"+(end-1)+"/"+all.length:null;
        }
        @Override public java.io.InputStream getInputStream(){
            if(start!=0 && !("bytes="+start+"-").equals(getRequestProperty("Range")))
                throw new AssertionError("Falta intervalo");
            return new java.io.ByteArrayInputStream(all,start,end-start-(truncated?1:0));
        }
    }
    void checkDownloads(File audio)throws Exception{
        final byte[] all=java.nio.file.Files.readAllBytes(audio.toPath());
        File tmp=new File(audio.getParentFile(),"test-download.part");
        String id="https://www.youtube.com/watch?v=TestOffline";
        AtomicInteger part=new AtomicInteger();
        try{
            try{
                Vault.transfer(id,tmp,url->new Segment(0,all,true),(n,total)->{});
                throw new AssertionError("Se aceptó una descarga incompleta");
            }catch(java.io.IOException expected){}
            long n=Vault.transfer(id,tmp,url->new Segment(part.getAndIncrement()*200000,all,false),(written,total)->{
                if(written>total)throw new AssertionError("Progreso inválido");
            });
            if(n!=all.length||part.get()!=2||!Arrays.equals(java.nio.file.Files.readAllBytes(tmp.toPath()),all))
                throw new AssertionError("Descarga corrupta");
            JSONObject song=new JSONObject().put("id",id).put("title","Prueba").put("kind","song");
            deck.vault.saveDownload(song,tmp);
            var cover=android.graphics.Bitmap.createBitmap(1200,1200,android.graphics.Bitmap.Config.ARGB_8888);
            cover.eraseColor(0xff8f2c77);
            try(var out=new java.io.FileOutputStream(tmp)){cover.compress(android.graphics.Bitmap.CompressFormat.JPEG,95,out);}
            cover.recycle();
            if(!deck.vault.storeCover(id,tmp)||!deck.vault.library().toString().contains("localCover"))
                throw new AssertionError("No se guardó la portada");
            var bounds=new android.graphics.BitmapFactory.Options();bounds.inJustDecodeBounds=true;
            android.graphics.BitmapFactory.decodeFile(deck.vault.art(id).getAbsolutePath(),bounds);
            if(bounds.outWidth!=1200)throw new AssertionError("Resolución de la portada");
            if(deck.vault.local(id)==null||!song.getBoolean("downloaded")||!deck.vault.registered(id))
                throw new AssertionError("Falta en Descargas");
            ui(()->{deck.set(new JSONArray().put(song),0,0,true);return null;});
            until(()->deck.player.isPlaying()&&deck.current().equals(id)&&deck.player.getCurrentPosition()>=350,"No se pudo abrir la descarga");
            // Exercise the real queue handoff without making a live network request.
            ui(()->{
                deck.player.pause();
                var empty=new AtomicBoolean();
                var timelineCheck=new androidx.media3.common.Player.Listener(){
                    @Override public void onTimelineChanged(androidx.media3.common.Timeline timeline,int reason){
                        if(timeline.isEmpty())empty.set(true);
                    }
                };
                deck.player.addListener(timelineCheck);
                long position=deck.player.getCurrentPosition();
                try{
                    deck.beginWorldPlayback();
                    deck.player.setMediaItem(new androidx.media3.common.MediaItem.Builder()
                        .setMediaId("live:0").setUri(Uri.fromFile(audio)).build());
                    deck.leaveWorld();
                    if(empty.get()||!deck.current().equals(id)||deck.player.getPlayWhenReady()
                        ||Math.abs(deck.player.getCurrentPosition()-position)>200)
                        throw new AssertionError("La cola o la posición se perdió al salir de Radio");
                }finally{deck.player.removeListener(timelineCheck);}
                return null;
            });
        }finally{tmp.delete();deck.vault.forget(id);}
    }
    private static void checkFeed()throws Exception{
        JSONObject p=new JSONObject("{\"playlistItemData\":{\"videoId\":\"NyxTestFile\"},\"flexColumns\":[{\"musicResponsiveListItemFlexColumnRenderer\":{\"text\":{\"runs\":[{\"text\":\"Song\"}]}}},{\"musicResponsiveListItemFlexColumnRenderer\":{\"text\":{\"runs\":[{\"text\":\"Name\"}]}}}]}");
        JSONObject clip=new JSONObject("{\"title\":{\"runs\":[{\"text\":\"Clip\"}]},\"navigationEndpoint\":{\"watchEndpoint\":{\"videoId\":\"NyxTestFil2\",\"watchEndpointMusicSupportedConfigs\":{\"watchEndpointMusicConfig\":{\"musicVideoType\":\"MUSIC_VIDEO_TYPE_OMV\"}}}}}");
        JSONArray cards=new JSONArray().put(new JSONObject().put("musicResponsiveListItemRenderer",p))
            .put(new JSONObject().put("musicTwoRowItemRenderer",clip)).put(new JSONObject().put("musicTwoRowItemRenderer",clip));
        JSONArray groups=MusicFeed.shelves(new JSONObject().put("contents",new JSONObject().put("musicCarouselShelfRenderer",new JSONObject().put("contents",cards))));
        JSONArray result=groups.getJSONObject(0).getJSONArray("items");
        if(result.length()!=2||!result.getJSONObject(1).getBoolean("clip")||
            !result.getJSONObject(0).getString("artist").equals("Name"))throw new AssertionError("Error en las secciones");
    }
    private void checkStorage(Context app)throws Exception{
        if(!app.getPackageName().endsWith(".preview.nextbox"))throw new AssertionError("Solo en emulador de pruebas");
        JSONObject example=new JSONObject().put("kind","song").put("id",SECOND).put("title","Prueba");
        JSONArray favorites=new JSONArray().put(example);
        JSONObject backupRoot=new JSONObject().put("format","nyxbox-1").put("data",new JSONObject()
            .put("likes",favorites).put("lists",new JSONArray().put(new JSONObject().put("name","Mix").put("tracks",favorites)))
            .put("name","Perfil externo").put("history",favorites)).put("listening",new JSONObject().put("2026-11",new JSONObject()));
        String untouched=backupRoot.toString();
        JSONObject summary=MainActivity.previewBackup(backupRoot);
        if(summary.getInt("months")!=1||summary.getInt("likes")!=1||summary.getInt("songs")!=1
                ||summary.getInt("lists")!=1||!backupRoot.toString().equals(untouched))throw new AssertionError("Vista previa de copia");
        MainActivity.selectLibrary(backupRoot);
        if(backupRoot.has("listening")||backupRoot.getJSONObject("data").length()!=2||backupRoot.getJSONObject("data").has("name"))
            throw new AssertionError("Importación selectiva");
        try{
            MainActivity.previewBackup(new JSONObject().put("format","nyxbox-1").put("data",new JSONObject()
                .put("lists",new JSONArray().put(1)).put("likes",favorites)));
            throw new AssertionError("Se aceptó una copia incorrecta");
        }catch(org.json.JSONException expected){}
        android.util.Log.i("NextboxTest","Backup preview, validation and library-only restore OK");
        ProfileStore store=ProfileStore.open(app);
        long rev=new JSONObject(store.snapshot()).getLong("version");
        String text="a".repeat(63999)+"🎧"+"ñ".repeat(1150000);
        JSONObject patch=new JSONObject().put("lyrics",text).put("name",JSONObject.quote("Nox"));
        if(store.update(rev,patch.toString())!=rev+1)throw new AssertionError("Escritura");
        if(store.update(rev,"{}")!=-1)throw new AssertionError("Revisión obsoleta");
        try{
            store.update(rev+1,new JSONObject().put("name","stale").put("@revision","4").toString());
            throw new AssertionError("Transacción inválida");
        }catch(RuntimeException expected){}
        JSONObject saved=new JSONObject(store.snapshot()).getJSONObject("values");
        if(!text.equals(saved.getString("lyrics"))||!JSONObject.quote("Nox").equals(saved.getString("name")))throw new AssertionError("Perfil dañado");
        if(store.update(rev+1,new JSONObject().put("lyrics",JSONObject.NULL).toString())!=rev+2||
            new JSONObject(store.snapshot()).getJSONObject("values").has("lyrics"))throw new AssertionError("Sección obsoleta");
        var rows=new JSONObject().put("2026-01",new JSONObject().put(ID,new JSONObject().put("id",ID).put("seconds",437).put("title","Prueba")));
        for(int i=0;i<2;i++){
            var done=new CompletableFuture<Boolean>();
            ListeningStore.merge(app,rows,done::complete);
            if(!done.get(10,TimeUnit.SECONDS))throw new AssertionError("Error de importación");
        }
        if(ListeningStore.backup(app).getJSONObject("2026-01").getJSONObject(ID).getLong("seconds")!=437)
            throw new AssertionError("Replay duplicado");
        File dir=new File(app.getCacheDir(),"partials-test");dir.mkdirs();
        File tmp=new File(dir,Vault.key(ID)+".part"),audio=new File(dir,Vault.key(ID)+".audio"),other=new File(dir,"other.part");
        for(File file:new File[]{tmp,audio,other})java.nio.file.Files.write(file.toPath(),new byte[200]);
        if(StorageReport.clean(dir)!=200||tmp.exists()||!audio.isFile()||!other.isFile())throw new AssertionError("Limpieza insegura");
        audio.delete();other.delete();dir.delete();
        var oldSession=app.getSharedPreferences("session",0);
        JSONObject existing=new JSONObject().put("id",ID).put("kind","song").put("title","Anterior");
        JSONObject failed=new JSONObject(existing.toString()).put("_failed","space");
        JSONObject held=new JSONObject(existing.toString()).put("id",SECOND).put("_held",true);
        oldSession.edit().putString("queue",new JSONArray().put(existing).put(existing).toString())
            .putString("downloads",new JSONArray().put(failed).put(held).toString()).putInt("idx",1).commit();
        app.getSharedPreferences("vault",0).edit().putString(ID,existing.toString()).commit();
        var signalStore=PlaybackStore.open(app);
        for(int songIndex=0;songIndex<10;songIndex++){
            String key26="content://history/"+songIndex;
            signalStore.signal(new JSONObject().put("id",key26).put("track",existing).toString());
            for(int n=1;n<=12;n++)signalStore.signal(new JSONObject().put("id",key26).put("ms",n*15000).toString());
            signalStore.signal(new JSONObject().put("id",key26).put("finished",true).toString());
        }
        JSONArray savedEvents=signalStore.signals();
        int starts=0;
        for(int e=0;e<savedEvents.length();e++)if(savedEvents.getJSONObject(e).has("track"))starts++;
        if(starts!=10||savedEvents.length()!=30)throw new AssertionError("Se perdieron inicios al agrupar posiciones");
        signalStore.rows().acknowledge(signalStore.rows().serial());
        // Request audio focus with a visible Activity, as when the listener taps a download.
        var screen=(MainActivity)startActivitySync(new Intent(app,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        long launchLimit=SystemClock.elapsedRealtime()+35000;
        while(!ui(()->screen.visible&&screen.ready&&screen.deck!=null&&screen.web!=null)){
            if(SystemClock.elapsedRealtime()>launchLimit){
                var info=new CompletableFuture<String>();
                ui(()->{
                    if(screen.web==null)info.complete("web=null");
                    else screen.web.evaluateJavascript("[document.readyState,typeof receive,typeof Nyx,typeof profileStore,typeof nextboxProfile,document.body.childElementCount,document.body.innerText.slice(0,70)]",info::complete);
                    return null;
                });
                throw new AssertionError("visible="+ui(()->screen.visible)+" ready="+ui(()->screen.ready)+" focus="+ui(screen::hasWindowFocus)+" dom="+info.get(4,TimeUnit.SECONDS));
            }
            Thread.sleep(120);
        }
        android.util.Log.i("NextboxTest","Foreground "+ui(()->screen.visible)+" focus "+ui(screen::hasWindowFocus));
        var roundTrip=new CompletableFuture<String>();
        ui(()->{
            screen.web.evaluateJavascript("(()=>{if(db.name!=='Nox')return 'load';db.name='Prueba';return save()&&JSON.parse(JSON.parse(Nyx.readProfile()).values.name)===db.name})()",roundTrip::complete);
            return null;
        });
        String status=roundTrip.get(10,TimeUnit.SECONDS);
        if(!"true".equals(status))throw new AssertionError("WebView y base de datos: "+status);
        deck=ui(()->screen.deck);
        until(()->deck.downloadQueue.size()==2,"Descargas restauradas");
        var media=PlaybackStore.open(app);
        if(!ui(()->deck.player.getMediaItemCount()==2&&deck.player.getCurrentMediaItemIndex()==1&&deck.pending.isEmpty()
            &&deck.downloadQueue.get(SECOND).optBoolean("_held")&&deck.downloadQueue.get(ID).optString("_failed").equals("space"))
            ||media.read("queue").length()!=2||!deck.vault.registered(ID)||oldSession.contains("queue")||oldSession.contains("downloads"))
            throw new AssertionError("Migración de canciones o pausas");
        ui(()->{deck.command("cancelDownload",failed);deck.command("cancelDownload",held);return null;});
        PlaybackStore.worker.submit(()->{}).get(8,TimeUnit.SECONDS);
        if(media.read("downloads").length()!=0)throw new AssertionError("Cancelación no persistida");
        deck.vault.forget(ID);
        var clip=new android.media.MediaPlayer();
        try{
            HibiClips.attach(app,clip,"air/es-start-0.wav");
            clip.prepare();
            if(clip.getDuration()<400)throw new AssertionError("Locución dañada");
        }finally{clip.release();}
        File fixture=silence(app);
        checkDownloads(fixture);
        String source="https://www.youtube.com/watch?v=TestOffline";
        byte[] data=java.nio.file.Files.readAllBytes(fixture.toPath());
        String key=source+"|140|fixture|1|"+data.length;
        deck.prefetch.submit(()->{}).get(8,TimeUnit.SECONDS);
        deck.disk.window(source,java.util.Collections.emptyList());
        deck.disk.remember(source,key);
        if(!deck.disk.indexedTracks().contains(source))throw new AssertionError("Falta la entrada en la caché");
        var span=Deck.mediaCache.startReadWrite(key,0,data.length);
        try{
            var dest=Deck.mediaCache.startFile(key,0,data.length);
            java.nio.file.Files.write(dest.toPath(),data);
            Deck.mediaCache.commitFile(dest,data.length);
        }finally{Deck.mediaCache.releaseHoleSpan(span);}
        var cached=new JSONObject().put("id",source).put("title","Offline").put("kind","song");
        if(!deck.cachedDownload(cached)||!Arrays.equals(data,java.nio.file.Files.readAllBytes(deck.vault.audio(source).toPath())))
            throw new AssertionError("No se conservó el audio de la caché");
        String otherId="https://www.youtube.com/watch?v=Q0000000001";
        java.nio.file.Files.write(deck.vault.audio(otherId).toPath(),data);
        media.putTrack(otherId,new JSONObject(cached.toString()).put("id",otherId).toString());
        // The migration fixture was removed above. Keep an independent, unselected download.
        String keepId="https://www.youtube.com/watch?v=Q0000000002";
        java.nio.file.Files.write(deck.vault.audio(keepId).toPath(),data);
        media.putTrack(keepId,new JSONObject(cached.toString()).put("id",keepId).toString());
        ui(()->{deck.forgetDownloads(new JSONArray().put(otherId).put(source).put(otherId).put("content://ignored"));return null;});
        deck.libraryIO.submit(()->{}).get(8,TimeUnit.SECONDS);
        if(deck.vault.audio(source).exists()||deck.vault.audio(otherId).exists()
            ||deck.vault.registered(source)||deck.vault.registered(otherId)||!deck.vault.registered(keepId)
            ||!Arrays.equals(data,java.nio.file.Files.readAllBytes(deck.vault.audio(keepId).toPath())))
            throw new AssertionError("Borrado selectivo de descargas");
        deck.vault.forget(keepId);
        android.util.Log.i("NextboxTest","Batch delete OK, unselected audio and metadata intact");
        Deck.mediaCache.removeResource(key);
        if(StorageReport.read(deck).getLong("free")<1)throw new AssertionError("Espacio no disponible");
        // Cache promotion has already been checked. A remote transfer must guard the first lookup.
        var suspended=new JSONObject().put("id",ID).put("kind","song").put("title","Pausa");
        var partial=new File(deck.vault.root,Vault.key(ID)+".part");
        java.nio.file.Files.write(partial.toPath(),new byte[4096]);
        try{
            deck.vault.download(suspended,false,(bytes,total)->{},()->{throw new Vault.Waiting("metered");});
            throw new AssertionError("Se intentó descargar en una red bloqueada");
        }catch(Vault.Waiting expected){
            if(!expected.reason.equals("metered")||deck.vault.partialSize(ID)!=4096)
                throw new AssertionError("Se perdió el fragmento");
        }
        var gate=new CountDownLatch(1);
        deck.downloads.submit(()->{try{gate.await(10,TimeUnit.SECONDS);}catch(InterruptedException ignored){}});
        try{
            ui(()->{
                JSONObject track=new JSONObject().put("id",ID).put("title","Demo").put("kind","song");
                deck.download(track);
                deck.command("pauseDownload",track);
                if(!deck.downloadQueue.get(ID).optBoolean("_held")||deck.pending.contains(ID))throw new AssertionError("Pausa");
                deck.command("resumeDownload",track);
                if(!deck.pending.contains(ID)||deck.downloadQueue.get(ID).optBoolean("_held"))throw new AssertionError("Reanudar");
                deck.command("cancelDownload",track);
                if(deck.downloadQueue.containsKey(ID))throw new AssertionError("Cancelar");
                var secondSong=new JSONObject(track.toString()).put("id",SECOND);
                deck.command("downloadPolicy",new JSONObject().put("unmetered",true));
                if(!deck.state(deck.rev).getBoolean("unmeteredDownloads")||!oldSession.getBoolean("unmeteredDownloads",false))
                    throw new AssertionError("No se guardó la preferencia de red");
                deck.command("downloadBatch",new JSONObject().put("songs",new JSONArray().put(track).put(track).put(secondSong)));
                if(deck.pending.size()!=2||deck.downloadQueue.size()!=2)throw new AssertionError("Descarga duplicada");
                deck.command("pauseDownloads",new JSONObject());
                if(!deck.pending.isEmpty()||deck.downloadQueue.values().stream().anyMatch(t->!t.optBoolean("_held")))
                    throw new AssertionError("Pausar todas");
                deck.command("resumeDownloads",new JSONObject());
                if(deck.pending.size()!=2)throw new AssertionError("Reanudar todas");
                deck.command("pauseDownload",secondSong);
                // Simulate a worker deferred by network policy while all real network work is gated.
                deck.downloadTasks.remove(ID).cancel(true);deck.pending.remove(ID);
                deck.waitingDownloads.put(ID,"offline");
                deck.reconcileDownloads("metered");
                if(!"metered".equals(deck.waitingDownloads.get(ID))||!deck.pending.isEmpty())throw new AssertionError("Red de uso medido");
                deck.reconcileDownloads("");
                if(!deck.pending.contains(ID)||!deck.waitingDownloads.isEmpty()||deck.pending.contains(SECOND)
                    ||!deck.downloadQueue.get(SECOND).optBoolean("_held"))throw new AssertionError("Se ignoró la pausa manual");
                deck.command("cancelDownload",track);deck.command("cancelDownload",secondSong);
                deck.command("downloadPolicy",new JSONObject().put("unmetered",false));
                return null;
            });
        }finally{gate.countDown();}
        deck.downloads.submit(()->{}).get(8,TimeUnit.SECONDS);
        PlaybackStore.worker.submit(()->{}).get(8,TimeUnit.SECONDS);
        if(partial.exists()||media.read("downloads").length()!=0)throw new AssertionError("Quedaron descargas canceladas");
        // Use a local fixture on a disposable emulator. The activity actually goes into the background.
        JSONObject trackForClock=new JSONObject().put("id",SECOND).put("kind","song").put("title","Segundo plano");
        File localTest=new File(app.getCacheDir(),"listen-fixture.wav");
        java.nio.file.Files.copy(fixture.toPath(),localTest.toPath(),java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        deck.vault.saveDownload(trackForClock,localTest);
        var trace=new androidx.media3.common.Player.Listener(){
            @Override public void onPlaybackStateChanged(int value){
                String info="State "+value+" ms="+deck.player.getCurrentPosition()+" foreground="+deck.isPlaybackOngoing();
                if(value==androidx.media3.common.Player.STATE_IDLE)
                    android.util.Log.i("NextboxTest",info,new Throwable("Idle transition"));
                else android.util.Log.i("NextboxTest",info);
            }
            @Override public void onPlayWhenReadyChanged(boolean value,int reason){
                android.util.Log.i("NextboxTest","Play="+value+" reason="+reason);
            }
            @Override public void onPlaybackSuppressionReasonChanged(int reason){
                android.util.Log.i("NextboxTest","Suppression="+reason);
            }
        };
        try{
            ui(()->{
                deck.player.addListener(trace);
                deck.command("clearStats",new JSONObject());
                deck.command("privateListening",new JSONObject().put("enabled",true));
                deck.set(new JSONArray().put(trackForClock),0,0,true);
                return null;
            });
            until(()->deck.player.isPlaying()&&deck.player.getCurrentPosition()>=1600,"Sin reproducción privada");
            ui(()->{
                System.loadLibrary("discord_partner_sdk");
                System.loadLibrary("nextbox_presence");
                var controls=new FloatControls(deck);
                var panel=controls.floating;
                panel.bar=new android.widget.LinearLayout(deck);
                panel.bar.setOrientation(android.widget.LinearLayout.VERTICAL);
                panel.params=new android.view.WindowManager.LayoutParams();
                for(boolean wide:new boolean[]{false,true}){
                    panel.landscape=wide;
                    panel.width=controls.dp(wide?740:320);panel.height=controls.dp(wide?285:720);
                    panel.expanded=true;panel.volOpen=true;panel.layout(false);
                    panel.params.x=20000;panel.params.y=20000;panel.fit();
                    if(panel.params.x+panel.params.width>panel.width||panel.params.y+panel.params.height>panel.height)
                        throw new AssertionError("Ventana fuera de los límites");
                    int level=deck.mix.level();
                    panel.volume.setProgress(27);
                    if(deck.mix.level()!=level)throw new AssertionError("Volumen modificado por refresco");
                    panel.cover.performClick();
                    if(panel.expanded||panel.params.width!=controls.dp(58))throw new AssertionError("Burbuja");
                }
                var island=controls.island;
                island.bar=new android.widget.LinearLayout(deck);
                island.bar.setOrientation(android.widget.LinearLayout.VERTICAL);
                island.params=new android.view.WindowManager.LayoutParams();
                island.width=controls.dp(358);island.height=controls.dp(760);
                island.cx=island.width/2;island.cy=controls.dp(20);island.top=controls.dp(40);
                // Safe default for a crowded status bar. Verify the touch target without a cutout.
                island.layout(false);
                if(island.params.y<island.top||island.params.height<controls.dp(44))
                    throw new AssertionError("La isla segura invade los iconos de Android");
                if(!island.bar.performClick()||!island.expanded||island.params.y<island.top)
                    throw new AssertionError("Toque de la isla bajo las notificaciones");
                island.collapse();
                // Opt into camera alignment with a real cutout width. Auto mode falls back
                // below the bar if the camera cannot be located.
                controls.prefs().edit().putBoolean("island.below",false).apply();
                island.layout(false);
                if(island.params.y<island.top)throw new AssertionError("Isla sin recorte detectado");
                island.lens=controls.dp(20);
                island.layout(false);
                if(Math.abs(island.params.x+island.params.width/2-island.cx)>1||island.params.y>island.cy)
                    throw new AssertionError("La isla no coincide con la cámara");
                if(island.params.width>controls.dp(86)||island.params.height+island.params.y<island.top+controls.dp(22))
                    throw new AssertionError("La zona táctil no sale de la barra de estado");
                if(!island.bar.performLongClick()||!island.expanded)throw new AssertionError("Pulsación larga de la isla");
                island.collapse();
                if(!island.bar.performClick())throw new AssertionError("Toque de la isla");
                if(!island.expanded||panel.expanded||island.params.y<island.top)
                    throw new AssertionError("Los controles invaden la cámara");
                island.open("queue");
                if(island.list.getCount()!=1)throw new AssertionError("Cola flotante");
                island.collapse();controls.prefs().edit().remove("island.below").apply();controls.close();
                var songRows=new JSONArray().put(new JSONObject().put("id","track").put("title","No me olvides").put("artist","José"))
                    .put(new JSONObject().put("id","list").put("kind","list").put("title","No me olvides"));
                var hits=new JSONArray();var seenIds=new java.util.HashSet<String>();
                FloatControls.appendSongs(hits,seenIds,songRows,FloatControls.words("JOSE no").split(" "));
                FloatControls.appendSongs(hits,seenIds,songRows,null);
                if(hits.length()!=1||!"track".equals(hits.getJSONObject(0).getString("id")))throw new AssertionError("Búsqueda flotante");
                if(!DiscordPresence.artwork("file:///sdcard/cover.jpg","local").isEmpty()||
                    !DiscordPresence.artwork("https://i.ytimg.com.invalid/c.jpg","local").isEmpty()||
                    !DiscordPresence.artwork("https://i.ytimg.com/c.jpg?private=1","local").equals("https://i.ytimg.com/c.jpg"))
                    throw new AssertionError("Portada privada o inválida");
                return null;
            });
            ui(()->{
                screen.replayAudio.preview(new JSONObject().put("ids",new JSONArray().put(SECOND)));
                return null;
            });
            until(()->screen.replayAudio.clip!=null&&screen.replayAudio.clip.isPlaying()
                &&screen.replayAudio.clip.getCurrentPosition()>200&&!deck.player.getPlayWhenReady(),"Sin muestra local de Replay");
            ui(()->{
                long pos=deck.player.getCurrentPosition();
                screen.replayAudio.end(true);
                if(!SECOND.equals(deck.current())||deck.player.getMediaItemCount()!=1||
                    Math.abs(deck.player.getCurrentPosition()-pos)>300)throw new AssertionError("Cola de Replay modificada");
                return null;
            });
            until(()->deck.player.isPlaying(),"Replay no devolvió el audio");
            var transport=ui(()->new android.media.session.MediaController(app,deck.session.getPlatformToken()).getTransportControls());
            var system=new android.media.session.MediaController(app,deck.session.getPlatformToken());
            until(()->system.getPlaybackState()!=null&&system.getPlaybackState().getCustomActions().stream()
                .map(x->x.getAction()).collect(java.util.stream.Collectors.toList())
                .containsAll(Arrays.asList("nextbox.favorite","nextbox.repeat")),"Faltan controles de Android");
            transport.sendCustomAction("nextbox.favorite",Bundle.EMPTY);
            until(()->oldSession.getStringSet("favoriteIds",java.util.Collections.emptySet()).contains(SECOND)
                &&!oldSession.contains("favoriteChanges"),"Favorito sin confirmar");
            if(!new JSONObject(store.snapshot()).getJSONObject("values").getString("likes").contains("NyxTestFil2"))
                throw new AssertionError("Favorito ausente en el perfil");
            transport.sendCustomAction("nextbox.favorite",Bundle.EMPTY);
            until(()->!oldSession.getStringSet("favoriteIds",java.util.Collections.emptySet()).contains(SECOND)
                &&!oldSession.contains("favoriteChanges"),"No se quitó el favorito");
            for(int mode:new int[]{1,2,0}){
                transport.sendCustomAction("nextbox.repeat",Bundle.EMPTY);
                until(()->deck.player.getRepeatMode()==mode,"Repetir "+mode);
            }
            android.util.Log.i("NextboxTest","Notification favorite, Room and repeat OK");
            transport.stop();
            until(()->deck.player.getPlaybackState()==androidx.media3.common.Player.STATE_IDLE&&!deck.player.getPlayWhenReady(),
                "Una orden de detener dejó el botón de pausa activo");
            long stoppedAt=ui(()->deck.player.getCurrentPosition());
            ui(()->{deck.command("toggle",new JSONObject());return null;});
            until(()->deck.player.isPlaying()&&deck.player.getCurrentPosition()>=stoppedAt+550,"Se necesitó más de un toque para reanudar");
            android.util.Log.i("NextboxTest","Framework STOP and one-tap resume from "+stoppedAt+" ms");
            ui(()->{deck.player.pause();return null;});
            PlaybackStore.worker.submit(()->{}).get(8,TimeUnit.SECONDS);
            if(media.signals().length()!=0||ListeningStore.backup(app).length()!=0)throw new AssertionError("Se registró una escucha privada");
            ui(()->{
                deck.command("privateListening",new JSONObject().put("enabled",false));
                deck.player.seekTo(0);deck.play();return null;
            });
            until(()->deck.player.isPlaying(),"No se reanudó la canción");
            if(!ui(()->screen.moveTaskToBack(true)))throw new AssertionError("No pasó a segundo plano");
            until(()->!screen.visible,"La actividad continúa visible");
            long startBackground=ui(()->deck.player.getCurrentPosition());
            until(()->deck.player.isPlaying()&&!screen.visible&&deck.isPlaybackOngoing()
                &&deck.player.getCurrentPosition()>=Math.max(5700,startBackground+4500),"Se interrumpió el audio en segundo plano");
            android.util.Log.i("NextboxTest","Background playback ms="+ui(()->deck.player.getCurrentPosition())+" start="+startBackground);
            ui(()->{deck.player.pause();return null;});
            // Read immediately, before waiting on the unrelated history worker.
            JSONObject monthly=ListeningStore.backup(app);
            long seconds=monthly.length()==0?0:monthly.getJSONObject(monthly.keys().next()).getJSONObject(SECOND).getLong("seconds");
            if(seconds<4)throw new AssertionError("Replay tras pausar: "+seconds+" s, avance="+ui(()->deck.clock.heard));
            android.util.Log.i("NextboxTest","Replay immediately after pause: "+seconds+" s");
            PlaybackStore.worker.submit(()->{}).get(8,TimeUnit.SECONDS);
            var events=media.signals();
            if(events.length()!=1||!SECOND.equals(events.getJSONObject(0).getJSONObject("track").getString("id")))
                throw new AssertionError("Registro de actividad en segundo plano: "+events.length());
            int serial=events.getJSONObject(0).getInt("serial");
            ui(()->{deck.command("ackListening",new JSONObject().put("i",serial));return null;});
            PlaybackStore.worker.submit(()->{}).get(8,TimeUnit.SECONDS);
            if(media.signals().length()!=0||media.rows().serial()!=serial)throw new AssertionError("Confirmación del historial");
            // A short resume ends before the five-second checkpoint. It must still be counted once.
            long resumed=ui(()->{long position=deck.player.getCurrentPosition();deck.play();return position;});
            until(()->!screen.visible&&deck.player.isPlaying()&&deck.player.getCurrentPosition()>=resumed+2400,"No se reanudó en segundo plano");
            long end=ui(()->{deck.player.pause();return deck.player.getCurrentPosition();});
            JSONObject again=ListeningStore.backup(app);
            long total=again.getJSONObject(again.keys().next()).getJSONObject(SECOND).getLong("seconds");
            if(total<seconds+2||total>end/1000+1)throw new AssertionError("Replay al reanudar: "+seconds+" -> "+total+" s, fin="+end);
            PlaybackStore.worker.submit(()->{}).get(8,TimeUnit.SECONDS);
            if(media.signals().length()!=0)throw new AssertionError("Historial duplicado tras reanudar");
            android.util.Log.i("NextboxTest","Replay after short resume: "+total+" s");
            ui(()->{
                deck.command("privateListening",new JSONObject().put("enabled",true));
                deck.command("mix",new JSONObject().put("level",64));
                deck.player.seekTo(0);deck.play();
                return null;
            });
            until(()->deck.player.isPlaying(),"Falta audio para probar el fundido");
            ui(()->{
                deck.armSleep(3000,false);
                if(deck.player.getVolume()>=.2f||deck.mix.level()!=64)throw new AssertionError("Fundido del temporizador");
                deck.command("sleep",new JSONObject().put("extend",true));
                if(Math.abs(deck.player.getVolume()-.64f)>.01f||deck.state(deck.rev).getLong("sleep")<System.currentTimeMillis()+295000)
                    throw new AssertionError("Ampliar temporizador");
                deck.command("sleep",new JSONObject().put("i",0));
                if(deck.state(deck.rev).getLong("sleep")!=0)throw new AssertionError("Cancelar temporizador");
                deck.armSleep(900,false);
                return null;
            });
            until(()->!deck.player.getPlayWhenReady()&&Math.abs(deck.player.getVolume()-.64f)<.01f,"No se restauró el nivel de audio");
            android.util.Log.i("NextboxTest","Timer fade, extension, cancellation, expiry and volume restore OK");
            var extraLocal=new JSONObject(cached.toString()).put("title","Otra prueba");
            java.nio.file.Files.copy(fixture.toPath(),localTest.toPath(),java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            deck.vault.saveDownload(extraLocal,localTest);
            ui(()->{
                deck.prefs.edit().putString("voiceSource","local").apply();
                deck.command("endless",new JSONObject().put("enabled",true));
                deck.player.seekTo(0);deck.play();
                return null;
            });
            until(()->deck.player.getMediaItemCount()>1,"Música sin fin en segundo plano");
            ui(()->{
                if(!deck.current().equals(SECOND)||!deck.player.getMediaItemAt(1).mediaId.equals(source))
                    throw new AssertionError("Se cambió la canción en curso");
                deck.command("endless",new JSONObject().put("enabled",false));
                deck.prefs.edit().putString("voiceSource","yt").apply();
                deck.player.pause();
                deck.command("remove",new JSONObject().put("i",1));
                return null;
            });
            Thread.sleep(500);
            ui(()->{
                deck.command("undoRemove",new JSONObject().put("ticket",deck.undoTicket));
                if(deck.player.getMediaItemCount()<2||!deck.player.getMediaItemAt(1).mediaId.equals(source))
                    throw new AssertionError("Deshacer en cola");
                return null;
            });
            ui(()->{
                deck.player.setRepeatMode(androidx.media3.common.Player.REPEAT_MODE_OFF);
                deck.player.setShuffleModeEnabled(false);
                deck.player.setPlaybackSpeed(1f);
                deck.player.setSkipSilenceEnabled(false);
                deck.command("mix",new JSONObject().put("fade",2));
                deck.player.seekTo(0,7600);deck.play();return null;
            });
            until(()->deck.crossfade.mixing()&&deck.player.getVolume()>0,"Falta mezcla entre dos canciones locales");
            ui(()->{
                deck.player.pause();deck.command("mix",new JSONObject().put("fade",0));return null;
            });
            android.util.Log.i("NextboxTest","Two local tracks overlap OK");
            deck.vault.forget(source);
            android.util.Log.i("NextboxTest","Endless offline, background and undo OK");
            ui(()->{
                deck.player.stop();
                var songA=new JSONObject(trackForClock.toString()).put("id",ID);
                var songB=new JSONObject(trackForClock.toString()).put("id",source);
                deck.set(new JSONArray().put(trackForClock).put(songA).put(songB),0,0,false);
                deck.player.setRepeatMode(androidx.media3.common.Player.REPEAT_MODE_OFF);
                deck.player.setShuffleModeEnabled(true);
                JSONArray beforeOrder=deck.state(-1).getJSONArray("order");
                var extra=new JSONObject(trackForClock.toString()).put("id","content://test/next");
                deck.command("enqueue",new JSONObject().put("next",true).put("song",extra));
                int nextAt=deck.player.getNextMediaItemIndex();
                if(nextAt<0||!deck.player.getMediaItemAt(nextAt).mediaId.equals("content://test/next")
                    ||!deck.current().equals(SECOND))throw new AssertionError("Reproducir después en aleatorio");
                deck.command("enqueue",new JSONObject().put("song",new JSONObject(extra.toString()).put("id","content://test/end")));
                JSONArray order=deck.state(-1).getJSONArray("order");
                if(order.length()!=5||order.getInt(4)!=4)throw new AssertionError("Añadir al final en aleatorio");
                int kept=0;
                for(int x=0;x<4;x++){
                    int index=order.getInt(x);
                    if(index!=1&&beforeOrder.getInt(kept++)!=(index>1?index-1:index))throw new AssertionError("Orden alterado");
                }
                if(kept!=3)throw new AssertionError("Faltan canciones");
                deck.beginWorldPlayback();
                deck.player.setMediaItem(new androidx.media3.common.MediaItem.Builder()
                    .setMediaId("live:0").setUri(Uri.fromFile(fixture)).build());
                deck.command("sleep",new JSONObject().put("i",10));
                if(deck.state(-1).getLong("sleep")<System.currentTimeMillis()+590000)throw new AssertionError("Timer radio");
                deck.command("sleep",new JSONObject().put("i",0));
                deck.leaveWorld();
                if(!deck.state(-1).getJSONArray("order").toString().equals(order.toString())||!deck.current().equals(SECOND))
                    throw new AssertionError("Se perdió el orden aleatorio al volver de Radio");
                return null;
            });
            PlaybackStore.worker.submit(()->{}).get(8,TimeUnit.SECONDS);
            int[] onDisk=media.readOrder(5);
            JSONArray display=ui(()->deck.state(-1).getJSONArray("order"));
            if(onDisk.length!=5||media.readOrder(4).length!=0)throw new AssertionError("Orden guardado");
            for(int k=0;k<5;k++)if(display.getInt(k)!=onDisk[k])throw new AssertionError("Orden en Room");
            ui(()->{deck.player.setShuffleModeEnabled(false);return null;});
            android.util.Log.i("NextboxTest","Shuffle insertion, end, Radio handoff and Room order OK");
            ui(()->{
                deck.set(new JSONArray().put(trackForClock),0,0,false);
                deck.player.setRepeatMode(0);
                JSONObject extend=new JSONObject().put("i",0).put("expected",new JSONArray().put(deck.player.getMediaItemAt(0).mediaId))
                    .put("tracks",new JSONArray().put(new JSONObject(trackForClock.toString()).put("id","content://test/flow")));
                deck.command("flowMore",extend);
                deck.command("flowMore",extend);
                if(deck.player.getMediaItemCount()!=2)throw new AssertionError("Flow stale queue");
                android.util.Log.i("NextboxTest","Flow append and stale queue OK");
                JSONArray mix14=new JSONArray();
                for(int j14=0;j14<10;j14++)mix14.put(new JSONObject(trackForClock.toString()).put("id","content://test/mix"+j14));
                deck.command("start",new JSONObject().put("queue",mix14).put("continuous",true).put("i",8));
                deck.player.pause();
                deck.continueBackgroundFlow();
                if(deck.player.getCurrentMediaItemIndex()!=5||deck.player.getMediaItemCount()!=13||!deck.current().equals("content://test/mix8"))throw new AssertionError("Flow background");
                deck.command("endFlow",new JSONObject());
                deck.player.setShuffleModeEnabled(true);
                deck.player.setRepeatMode(1);
                deck.command("start",new JSONObject().put("queue",mix14).put("flow",true).put("explore",true));
                deck.player.pause();
                if(deck.player.getShuffleModeEnabled()||deck.player.getRepeatMode()!=0)throw new AssertionError("Explore order");
                deck.command("skip",new JSONObject().put("i",5).put("exploreId","content://test/mix8"));
                deck.player.pause();
                if(!deck.current().equals("content://test/mix8"))throw new AssertionError("Explore after window trim");
                deck.command("endFlow",new JSONObject());
                if(!deck.player.getShuffleModeEnabled()||deck.player.getRepeatMode()!=1)throw new AssertionError("Explore restore modes");
                deck.player.setShuffleModeEnabled(false);
                deck.player.setRepeatMode(0);
                android.util.Log.i("NextboxTest","Explore swipe and playback preferences OK");
                deck.command("sleep",new JSONObject().put("delayMs",36000000L));
                if(deck.state(-1).getLong("sleep")<System.currentTimeMillis()+35000000L)throw new AssertionError("Clock timer");
                deck.command("sleep",new JSONObject().put("i",0));
                android.util.Log.i("NextboxTest","Flow background window and clock OK");
                // No remote catalog or speech synthesis is needed for this filter test.
                deck.set(new JSONArray().put(trackForClock),0,0,false);
                var hidden=new JSONObject(trackForClock.toString()).put("id","content://test/hidden").put("title","Oculta");
                var allowed=new JSONObject(trackForClock.toString()).put("id","content://test/allowed").put("title","Otra");
                var options=new JSONObject().put("musicOnly",true).put("online",false)
                    .put("songs",new JSONArray().put(hidden).put(allowed)).put("hidden",new JSONArray().put(hidden.getString("id")));
                deck.radio.begin(options,trackForClock,false);
                if(deck.player.getMediaItemCount()!=3||!deck.player.getMediaItemAt(2).mediaId.equals(allowed.getString("id")))
                    throw new AssertionError("Sugerencia oculta de Hibi");
                deck.command("enqueue",new JSONObject().put("song",allowed));
                deck.radio.configure(new JSONObject().put("hidden",new JSONArray().put(allowed.getString("id"))));
                if(deck.player.getMediaItemCount()!=3||!deck.player.getMediaItemAt(2).mediaId.equals(allowed.getString("id")))
                    throw new AssertionError("Hibi cambió la cola manual");
                deck.radio.stop();deck.player.pause();
                return null;
            });
            android.util.Log.i("NextboxTest","DJ Hibi exclusions and manual queue OK");
            checkAudioVideo(app,trackForClock);
        }finally{
            ui(()->{deck.player.removeListener(trace);deck.player.pause();deck.player.clearMediaItems();return null;});
            deck.vault.forget(SECOND);
        }
    }
    private void checkAudioVideo(Context app,JSONObject song)throws Exception{
        var bands=new JSONArray("[8,4,0,-4,-8]");
        short min=-550,max=550;
        if(Deck.bandLevel(bands,30,min,max)!=550||Deck.bandLevel(bands,910,min,max)!=0
                ||Deck.bandLevel(bands,18000,min,max)!=-550
                ||Math.abs(Deck.bandLevel(bands,457,min,max)-200)>2)
            throw new AssertionError("Frecuencias del ecualizador");
        ui(()->{
            var lyric=new VerseWidget.Sync(deck);
            lyric.parse("\uFEFF[offset:+250]\r\n[00:01.00][00:03.00]<00:01.00>Mar <00:02.00>azul\n[00:04]Sol");
            if(!"Mar azul".equals(lyric.lines.get(750L))||!lyric.lines.containsKey(2750L)||!lyric.lines.containsKey(3750L))
                throw new AssertionError("Desfase de archivo LRC");
            lyric.parse("[offset:-120]\n[00:01.2]Sol");
            if(!"Sol".equals(lyric.lines.get(1320L)))throw new AssertionError("Desfase negativo LRC");
            lyric.pool.shutdownNow();
            String prior=deck.prefs.getString("fx","{}");
            var settings=new JSONObject().put("bands",bands).put("bass",100).put("space",0).put("on",true);
            deck.command("eqPreview",settings);
            if(!deck.prefs.getString("fx","{}").equals(prior))throw new AssertionError("Vista previa de sonido persistida");
            deck.command("eq",settings);
            if(!new JSONObject(deck.prefs.getString("fx","{}")).getBoolean("on"))
                throw new AssertionError("Ecualizador no guardado");
            deck.command("eq",new JSONObject(prior));
            return null;
        });
        android.util.Log.i("NextboxTest","EQ frequency mapping, preview, commit and widget LRC offsets OK");

        File clip=new File(app.getCacheDir(),"check-sync.mp4");
        try(var in=getContext().getAssets().open("check-sync.mp4")){
            java.nio.file.Files.copy(in,clip.toPath(),java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        }
        var local=new Catalog.Source(Uri.fromFile(clip).toString(),"AVC",0,"sync-local");
        var texture=new android.graphics.SurfaceTexture(false);
        var surface=new android.view.Surface(texture);
        try{
            ui(()->{
                deck.backgroundVideo(false);
                deck.low=false;deck.videoHeight=720;
                deck.player.pause();
                deck.set(new JSONArray().put(song),0,2200,false);
                deck.player.prepare();
                deck.screen.setVideoSurface(surface);
                Catalog.streams.put(Catalog.key(ID,false,true)+"|split720",new Catalog.Options(Arrays.asList(local)));
                deck.watch(ID);
                return null;
            });
            until(()->deck.videoReady&&deck.screen.getVideoFormat()!=null&&deck.player.getAudioFormat()!=null
                &&deck.player.getPlaybackState()==androidx.media3.common.Player.STATE_READY
                &&deck.screen.getPlaybackState()==androidx.media3.common.Player.STATE_READY,"No se preparó el vídeo de prueba");
            ui(()->{
                long audio=deck.player.getCurrentPosition();
                var change=new JSONObject().put("track",SECOND).put("i",100);
                deck.command("offsetVideo",change);
                if(deck.visualOffset!=100||Math.abs(deck.screen.getCurrentPosition()-audio-100)>15
                        ||deck.player.getCurrentPosition()!=audio||deck.screen.getVolume()!=0f)
                    throw new AssertionError("Sincronización fina de imagen");
                deck.command("offsetVideo",new JSONObject().put("track",ID).put("i",500));
                if(deck.visualOffset!=100)throw new AssertionError("Desfase obsoleto");
                deck.toggleVideo(false);deck.watch(ID);
                if(deck.visualOffset!=100)throw new AssertionError("Desfase no recordado");
                deck.command("offsetVideo",new JSONObject().put("track",SECOND).put("reset",true));
                if(deck.visualOffset!=0||deck.player.getCurrentPosition()!=audio)throw new AssertionError("Restablecer vídeo");
                deck.play();
                return null;
            });
            until(()->deck.player.isPlaying()&&deck.videoReady&&deck.player.getCurrentPosition()>2750,"No se reanudaron imagen y sonido");
            long point=ui(()->{
                long at=deck.player.getCurrentPosition();
                deck.toggleVideo(false);
                if(!deck.player.isPlaying()||!deck.current().equals(SECOND))throw new AssertionError("Corte al cerrar el vídeo");
                return at;
            });
            until(()->deck.player.isPlaying()&&deck.player.getCurrentPosition()>=point+400,"Audio tras volver del vídeo");
            android.util.Log.i("NextboxTest","Video frame, 100 ms adjustment, stale command, persistence, reset and uninterrupted audio OK");
        }finally{
            ui(()->{
                deck.player.pause();deck.toggleVideo(false);deck.screen.clearVideoSurface(surface);
                deck.backgroundVideo(true);Catalog.invalidate(ID);return null;
            });
            surface.release();texture.release();clip.delete();
        }
    }
    @Override public void onStart(){
        Context app=getTargetContext();
        Bundle report=new Bundle();
        int result=Activity.RESULT_CANCELED;
        boolean attached=false;
        try{
            if(storage){
                var sampleLines=new JSONArray().put(new JSONObject().put("time",1500).put("text","Hola")
                    .put("syllabus",new JSONArray().put(new JSONObject().put("time",1510).put("text","Hola"))));
                if(!LyricSearch.timedLines(sampleLines,10).equals("[00:01.500]<00:01.510>Hola"))
                    throw new AssertionError("LyricsPlus timestamps");
                if(!LyricSearch.timedLines(new JSONArray().put(new JSONObject().put("time",30000).put("text","X")),10).isEmpty())
                    throw new AssertionError("LyricsPlus duration");
                if(!LyricSearch.ttml("<tt><body><p begin='00:01.50'>Hola</p></body></tt>",5).contains("[00:01.500]"))
                    throw new AssertionError("Better Lyrics timestamps");
                checkStorage(app);
                report.putString("storage","OKTEST Room transactions, video sync, EQ, LRC widget, backup preview and library import, shuffled insertion, sleep fade, queue and download migration, Replay, cleanup, offline playback, cached audio, AAC, batch pause, unmetered hold, manual pause, network resume, radio queue restore, framework stop, one-tap resume, background playback, private listening, history acknowledgement");
                result=Activity.RESULT_OK;return;
            }
            if(dj){
                StringBuilder info=new StringBuilder();
                try{
                    var tool=Hibi.interpret(app.getAssets(),"pasa a la siguiente canción");
                    info.append("Cactus ").append(tool).append("\n");
                }catch(Throwable e){info.append(e.toString()).append("\n");}
                try{
                    var wav=Dora.greeting(app,"Joshua",true);
                    info.append("Kokoro WAV bytes ").append(wav.length());
                }catch(Throwable e){info.append(android.util.Log.getStackTraceString(e));}
                report.putString("stream",info.toString());result=Activity.RESULT_OK;return;
            }
            if(live){
                StringBuilder findings=new StringBuilder();
                for(String area:new String[]{"home","charts"}){
                    long start=SystemClock.elapsedRealtime();
                    try{
                        JSONArray groups=MusicFeed.load(area);
                        findings.append(area).append(" shelves=").append(groups.length());
                    }catch(Exception|LinkageError e){
                        findings.append(area).append(" ").append(e.getClass().getSimpleName());
                        if(e.getCause()!=null)findings.append(" / ").append(e.getCause().getClass().getSimpleName());
                    }
                    findings.append(" ").append(SystemClock.elapsedRealtime()-start).append(" ms\n");
                }
                report.putString("stream",findings.toString());
                result=Activity.RESULT_OK;
                return;
            }
            if(!"[]".equals(app.getSharedPreferences("session",0).getString("queue","[]"))||PlaybackStore.open(app).read("queue").length()>0)
                throw new AssertionError("Usa un emulador de prueba sin cola guardada.");
            // Exercise the same foreground audio focus path as a play tap on Android 15+.
            var screen=(MainActivity)startActivitySync(new Intent(app,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            try{until(()->screen.visible&&screen.ready&&screen.hasWindowFocus(),"La app no pasó al primer plano");}
            catch(AssertionError failure){
                var info=new java.util.concurrent.CompletableFuture<String>();
                ui(()->{screen.web.evaluateJavascript("[document.readyState,typeof receive,typeof Nyx,document.body.childElementCount,document.body.innerText.slice(0,60)]",info::complete);return null;});
                throw new AssertionError("visible="+screen.visible+" ready="+screen.ready+" focus="+ui(screen::hasWindowFocus)+" dom="+info.get(3,TimeUnit.SECONDS),failure);
            }
            attached=app.bindService(new Intent(app,Deck.class).setAction("nyx.local"),this,Context.BIND_AUTO_CREATE);
            if(!attached||!bound.await(12,TimeUnit.SECONDS))throw new AssertionError("Falta servicio");
            ui(()->{
                deck.mix.update(new JSONObject().put("level",83));
                deck.mix.update(new JSONObject().put("game",true));
                if(Math.abs(deck.player.getVolume()-.25f)>.01f)throw new AssertionError("Game volume");
                deck.mix.speech(0);deck.mix.update(new JSONObject().put("level",32));
                if(deck.player.getVolume()>.05f)throw new AssertionError("Voice level");
                deck.mix.speech(1);
                if(Math.abs(deck.player.getVolume()-.32f)>.01f)throw new AssertionError("Game volume changed");
                deck.mix.update(new JSONObject().put("game",false));
                if(Math.abs(deck.player.getVolume()-.83f)>.01f)throw new AssertionError("Music volume lost");
                deck.mix.update(new JSONObject().put("level",100));
                return null;
            });
            var disk=deck.disk;
            disk.configure(5,5120);
            if(disk.limit()!=5120)throw new AssertionError("Límite de caché");
            for(int i=0;i<10;i++){
                String id="track"+i,key=id+"|140|demo|1|4096";
                disk.window(id,java.util.List.of("track"+(i+1),"track"+(i+2),"track"+(i+3)));
                disk.remember(id,key);
                var span=Deck.mediaCache.startReadWrite(key,0,4096);
                try{
                    int bytes=i==9?1024:4096;
                    var dest=Deck.mediaCache.startFile(key,0,bytes);
                    java.nio.file.Files.write(dest.toPath(),new byte[bytes]);
                    Deck.mediaCache.commitFile(dest,bytes);
                }finally{Deck.mediaCache.releaseHoleSpan(span);}
                disk.trim(false);
            }
            if(disk.complete("track3")!=null||disk.complete("track4")==null||disk.complete("track8")==null
                ||disk.complete("track9")!=null||disk.used()!=5*4096+1024)throw new AssertionError("Ventana de caché "+disk.used());
            disk.trim(true);
            if(disk.used()!=0)throw new AssertionError("Borrado de caché");
            disk.configure(5,512);
            News.merge(app,new JSONArray().put(new JSONObject().put("id","1").put("title","Demo").put("body","Mensaje")),null,true);
            News.merge(app,new JSONArray(),null,false);
            if(News.snapshot(app).getJSONArray("items").length()!=1||News.snapshot(app).optBoolean("official"))throw new AssertionError("Mensajes");
            var token=new androidx.media3.session.SessionToken(app,new ComponentName(app,Deck.class));
            var connection=ui(()->new androidx.media3.session.MediaController.Builder(app,token).buildAsync());
            var external=connection.get(12,TimeUnit.SECONDS);
            var browse=ui(()->new androidx.media3.session.MediaBrowser.Builder(app,token).buildAsync()).get(12,TimeUnit.SECONDS);
            var root=ui(()->browse.getLibraryRoot(null)).get(10,TimeUnit.SECONDS);
            if(root.value==null||!LibraryBridge.ROOT.equals(root.value.mediaId))throw new AssertionError("Raíz del catálogo");
            if(ui(()->browse.getChildren(LibraryBridge.ROOT,0,8,null)).get(10,TimeUnit.SECONDS).value.size()!=3)throw new AssertionError("Carpetas");
            ui(()->{browse.release();return null;});
            checkFeed();
            if(!PublicPlaylist.page("https://open.spotify.com/intl-es/playlist/37i9dQZEVXbJlM6nvL1nD1?si=example").equals("https://open.spotify.com/embed/playlist/37i9dQZEVXbJlM6nvL1nD1")
                ||PublicPlaylist.page("https://music.apple.com/ec/playlist/abc/pl.41b0d399afea495699dbc7660994a96c").isEmpty()
                ||!PublicPlaylist.page("https://open.spotify.com@invalid.test/playlist/37i9dQZEVXbJlM6nvL1nD1").isEmpty())throw new AssertionError("Enlace de playlist");
            var sp=PublicPlaylist.parse("<script type='application/json' id='__NEXT_DATA__'>{props:{pageProps:{state:{data:{entity:{title:'Viaje',trackList:[{uri:'spotify:track:x',title:'Sol',subtitle:'Danny Ocean'}]}}}}}}</script>",true);
            var am=PublicPlaylist.parse("<script type='application/ld+json' id='schema:music-playlist'>{name:'Viaje'}</script><script type='application/json' id='serialized-server-data'>{data:[{data:{sections:[{items:[{duration:123,artistName:'Danny Ocean',title:'Sol'}]}]}}]}</script>",false);
            if(!sp.name.equals(am.name)||!Arrays.equals(sp.entries.get(0),am.entries.get(0)))throw new AssertionError("Playlist pública");
            var matches=new JSONArray().put(new JSONObject().put("id",ID).put("kind","song").put("artist","Danny Ocean").put("title","Sol"));
            if(PublicPlaylist.choose("Sol","Danny Ocean",matches)==null||PublicPlaylist.choose("Sol","Anuel AA",matches)!=null)throw new AssertionError("Cruce por artista");
            String lists="";
            String[] example=null;
            for(String site:new String[]{"spotify","apple"}){
                File html=new File(app.getCacheDir(),site+".html");
                if(!html.isFile()||html.length()<100)continue;
                try{
                    PublicPlaylist pl=PublicPlaylist.parse(new String(java.nio.file.Files.readAllBytes(html.toPath()),"UTF-8"),site.equals("spotify"));
                    lists+=" "+site+"="+pl.entries.size();
                    if(example==null)example=pl.entries.get(0);
                }catch(Exception unavailable){lists+=" "+site+"=unavailable";}
            }
            if(example!=null){
                try{
                    var resolved=PublicPlaylist.resolve(example[0],example[1]);
                    lists+=resolved==null?" liveMatch=none":" liveMatch=ok";
                }catch(Exception ignored){lists+=" liveMatch=unavailable";}
            }
            var intro=HibiVoice.introduce("Joshua","natural","like",14,0,"Me Rehúso","Danny Ocean","",true);
            var firstVoice=Dora.synthesize(app,intro,"dora");
            var secondVoice=Dora.synthesize(app,intro,"alex");
            var pulso=Dora.synthesize(app,intro,"pulso");
            if(pulso.length()<24044||Arrays.equals(java.nio.file.Files.readAllBytes(pulso.toPath()),java.nio.file.Files.readAllBytes(firstVoice.toPath())))throw new AssertionError("Pulso sin audio");
            if(firstVoice.equals(secondVoice)||firstVoice.length()<24044||secondVoice.length()<24044||
                Arrays.equals(java.nio.file.Files.readAllBytes(firstVoice.toPath()),java.nio.file.Files.readAllBytes(secondVoice.toPath())))
                throw new AssertionError("Las dos voces deben producir audio diferente");
            try(var radioFile=HibiClips.open(app,"air/es-start-0.wav");var spot=radioFile.createInputStream()){
                java.nio.file.Files.copy(spot,new File(app.getCacheDir(),"test-pulso.wav").toPath(),java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            }
            android.util.Log.i("HibiTest","Dora "+firstVoice.length()+" bytes, Alex "+secondVoice.length()+" bytes");

            ui(()->{deck.automatic=false;return null;});
            File chart=new File(app.getCacheDir(),"test-chart.json");
            if(chart.exists()){
                String json=new String(java.nio.file.Files.readAllBytes(chart.toPath()),java.nio.charset.StandardCharsets.UTF_8);
                JSONArray parsed=MusicFeed.shelves(new JSONObject(json));
                java.util.Set<String> kinds=new java.util.HashSet<>();
                for(int i=0;i<parsed.length();i++){
                    JSONArray values=parsed.getJSONObject(i).getJSONArray("items");
                    for(int j=0;j<values.length();j++)kinds.add(values.getJSONObject(j).getString("kind"));
                }
                if(!kinds.containsAll(Arrays.asList("album","list","artist")))throw new AssertionError("Secciones obtenidas "+kinds);
                report.putString("chart",kinds.toString());
            }
            ui(()->{
                var layout=VerseWidget.base(app).apply(app,new android.widget.FrameLayout(app));
                if(layout.findViewById(R.id.verse)==null||layout.findViewById(R.id.wordMode)==null)
                    throw new AssertionError("Widget de letras");
                var lyrics=new VerseWidget.Sync(deck);
                lyrics.parse("[00:01.00]<00:01.00>Hola <00:02.50>mundo\\n[00:04.00]Fin".replace("\\n","\n"));
                if(!"Hola mundo".equals(lyrics.lines.get(1000L)))throw new AssertionError("LRC avanzado");
                return null;
            });
            File valid=silence(app);
            checkDownloads(valid);
            var miss=new Catalog.Source(Uri.fromFile(new File(app.getCacheDir(),"missing.wav")).toString(),"WAV",128,"missing");
            var wav=new Catalog.Source(Uri.fromFile(valid).toString(),"WAV",96,"valid");
            String key=Catalog.key(ID,false,false);
            Catalog.streams.put(Catalog.key(SECOND,false,false),new Catalog.Options(Arrays.asList(wav)));
            JSONObject bad=new JSONObject().put("kind","song").put("id",ID).put("title","Prueba");
            JSONObject local=new JSONObject().put("kind","song").put("id",SECOND).put("title","Segunda");
            JSONArray tracks=new JSONArray().put(bad).put(local);
            if(Hibi.match(tracks,"segunda",true)!=local||Hibi.match(tracks,"no existe",true)!=null)
                throw new AssertionError("Selección de Hibi");
            ui(()->{
                boolean auto=deck.automatic,low=deck.low;
                try{
                    deck.automatic=false;deck.low=false;
                    Catalog.streams.put(key,new Catalog.Options(Arrays.asList(wav)));
                    Catalog.streams.put(Catalog.key(ID,true,false),new Catalog.Options(Arrays.asList(miss)));
                    Deck.AudioReader first=deck.new AudioReader();
                    if(first.resolve(ID)!=wav)throw new AssertionError("Fuente inicial");
                    deck.low=true;
                    if(first.resolve(ID)!=wav||deck.new AudioReader().resolve(ID)!=miss)
                        throw new AssertionError("Calidad compartida entre reproducciones");
                }finally{deck.low=low;deck.automatic=auto;Catalog.invalidate(ID);}
                return null;
            });
            File clip=new File(app.getCacheDir(),"test-video.mp4");
            if(clip.length()>0){
                var mp4=new Catalog.Source(Uri.fromFile(clip).toString(),"AVC",0,"clip");
                var surfaceTexture=new android.graphics.SurfaceTexture(false);
                var surface=new android.view.Surface(surfaceTexture);
                AtomicBoolean frame=new AtomicBoolean();
                var listener=new androidx.media3.common.Player.Listener(){
                    @Override public void onRenderedFirstFrame(){frame.set(true);}
                };
                try{
                    ui(()->{
                        deck.low=false;deck.videoHeight=720;deck.meter.listening=true;
                        if(!"Todo fue".equals(Titles.compact("Lenín Ramírez - Todo fue (Letra Oficial) 🔥 #Lenin","Lenín Ramírez")))
                            throw new AssertionError("Título");
                        var picture=android.graphics.Bitmap.createBitmap(32,32,android.graphics.Bitmap.Config.ARGB_8888);
                        picture.eraseColor(0xff22aacc);
                        var file=deck.vault.art(ID);file.getParentFile().mkdirs();
                        try(var output=new java.io.FileOutputStream(file)){picture.compress(android.graphics.Bitmap.CompressFormat.JPEG,90,output);}
                        Catalog.streams.put(key,new Catalog.Options(Arrays.asList(wav)));
                        Catalog.streams.put(Catalog.key(ID,false,true)+"|split720",new Catalog.Options(Arrays.asList(mp4)));
                        deck.screen.setVideoSurface(surface);
                        deck.screen.addListener(listener);
                        deck.set(tracks,0,0,true,true);return null;
                    });
                    until(()->frame.get() && deck.meter.captured>0 && NowWidget.art!=null && deck.player.getAudioFormat()!=null && deck.screen.getVideoFormat()!=null &&
                        deck.player.isPlaying(),"Sin fotograma de vídeo y sonido simultáneos");
                    ui(()->{
                        if(deck.meter.captured==0)throw new AssertionError("Faltan muestras PCM");
                        if(NowWidget.art==null||deck.art.tint.isEmpty())throw new AssertionError("Falta portada local");
                        var before=deck.player.getCurrentMediaItem();long pos=deck.player.getCurrentPosition();
                        deck.toggleVideo(false);
                        if(deck.player.getCurrentMediaItem()!=before||deck.player.getCurrentPosition()<pos||!deck.player.isPlaying())
                            throw new AssertionError("El vídeo interrumpió el audio");
                        return null;
                    });
                    until(()->deck.player.isPlaying() && deck.screen.getVideoFormat()==null && deck.current().equals(ID),
                        "No volvió a la pista de audio");
                    report.putString("video","OK");deck.vault.art(ID).delete();
                }finally{
                    ui(()->{deck.player.pause();deck.screen.removeListener(listener);deck.screen.clearVideoSurface(surface);return null;});
                    surface.release();surfaceTexture.release();
                }
            }
            AtomicInteger errors=new AtomicInteger();
            ui(()->{
                deck.low=false;deck.player.setSkipSilenceEnabled(false);
                deck.set(new JSONArray().put(new JSONObject().put("id","demo:0")).put(local).put(bad),1,0,false);
                if(!deck.current().equals(SECOND)||deck.player.getMediaItemCount()!=2)throw new AssertionError("Migración de cola");
                deck.command("move",new JSONObject().put("i",0).put("to",1));
                if(!deck.current().equals(SECOND)||deck.player.getCurrentMediaItemIndex()!=1)throw new AssertionError("Cambio de orden");
                deck.player.addListener(new androidx.media3.common.Player.Listener(){
                    @Override public void onPlayerError(androidx.media3.common.PlaybackException e){errors.incrementAndGet();}
                });
                Catalog.streams.put(key,new Catalog.Options(Arrays.asList(miss,wav)));
                deck.set(tracks,0,2400,true);return null;
            });
            until(()->deck.player.isPlaying() && deck.player.getCurrentPosition()>=2400,"No recuperó la posición");
            if(errors.get()!=1)throw new AssertionError("Fallos esperados 1, observados "+errors.get());
            ui(()->{
                deck.player.pause();Catalog.streams.put(key,new Catalog.Options(Arrays.asList(miss,wav)));
                deck.set(tracks,0,0,true);return null;
            });
            until(()->deck.recovering,"Falta reintento al pausar");
            ui(()->{deck.command("toggle",new JSONObject());return null;});
            Thread.sleep(1200);
            if(ui(()->deck.player.getPlayWhenReady()||deck.recovering))throw new AssertionError("Reanudación después de pausa");
            ui(()->{
                Catalog.streams.put(key,new Catalog.Options(Arrays.asList(miss,wav)));
                deck.set(tracks,0,0,true);return null;
            });
            until(()->deck.recovering,"Falta reintento al saltar");
            ui(()->{deck.command("next",new JSONObject());return null;});
            until(()->deck.player.isPlaying()&&deck.current().equals(SECOND)&&deck.player.getCurrentPosition()>1200,"Salto interrumpido");
            ui(()->{external.pause();return null;});
            until(()->!deck.player.getPlayWhenReady(),"MediaSession no recibió pausa");
            ui(()->{external.seekTo(700);external.play();return null;});
            until(()->deck.player.isPlaying(),"MediaSession no reanudó");
            var artistPool=new JSONArray().put(new JSONObject(bad.toString()).put("artist","Anuel AA"))
                .put(new JSONObject(local.toString()).put("artist","Bad Bunny - Topic"));
            if(!Hibi.choices("bad bunny",true,"",artistPool).getJSONObject(0).getString("id").equals(SECOND)
                    ||Hibi.choices("bad bunny",true,"",new JSONArray().put(artistPool.get(0))).length()!=0)
                throw new AssertionError("Se sustituyó al artista solicitado");
            // The prerecorded clips must work without warming any speech cache.
            File archive=new File(app.getCacheDir(),"dictation-es.zip");
            if(archive.isFile()){
                try(var src=new java.io.FileInputStream(archive)){LocalDictation.installFrom(app,"es",src);}
                try(var mdl=new org.vosk.Model(LocalDictation.path(app,"es").getAbsolutePath());
                    var rec=new org.vosk.Recognizer(mdl,16000f)){
                    rec.acceptWaveForm(new short[1600],1600);
                    if(!new JSONObject(rec.getFinalResult()).has("text"))throw new AssertionError("Reconocimiento local");
                    lists+=" Vosk=ok";
                }
            }
            String lrc=LyricSearch.ttml("<tt><body><p begin='00:01.50'><span begin='1.5s' end='2s'>Hola</span> <span begin='2.1s'>mundo</span></p></body></tt>",5);
            if(!lrc.contains("[00:01.500]")||!lrc.contains("<00:02.100>mundo"))throw new AssertionError("TTML "+lrc);
            for(String lang:new String[]{"es","en"})for(String group:new String[]{"start","request","next","mid"}){
                var spot=HibiClips.take(app,lang,group);
                var sample=new android.media.MediaPlayer();
                try{spot.attach(app,sample);sample.prepare();if(sample.getDuration()<400||spot.caption.isEmpty())throw new AssertionError("Audio");}
                finally{sample.release();}
            }
            ui(()->{
                app.getSharedPreferences("hibi",0).edit().putInt("radioTurn",0).apply();
                deck.player.pause();deck.player.clearMediaItems();
                deck.mix.update(new JSONObject().put("level",71));
                Catalog.streams.put(key,new Catalog.Options(Arrays.asList(wav)));
                deck.radio.begin(new JSONObject().put("speaker","pulso").put("songs",tracks).put("online",false),bad,true);
                return null;
            });
            until(()->deck.radio.active&&deck.player.isPlaying()&&!deck.radio.caption.isEmpty()&&deck.player.getVolume()<.45f,"Sin mezcla de voz");
            ui(()->{external.pause();return null;});
            until(()->deck.radio.caption.isEmpty()&&Math.abs(deck.player.getVolume()-.71f)<.01,"No recuperó el volumen");
            ui(()->{deck.player.seekTo(11000);deck.player.play();return null;});
            until(()->deck.radio.active&&deck.current().equals(SECOND)&&deck.player.isPlaying()&&!deck.radio.caption.isEmpty(),"Sin presentación al avanzar");
            ui(()->{
                deck.radio.stop();
                if(Math.abs(deck.player.getVolume()-.71f)>.01f||!deck.player.isPlaying())throw new AssertionError("Final de radio");
                external.release();deck.player.pause();deck.player.clearMediaItems();deck.save(true);return null;
            });
            if(!app.getSharedPreferences("session",0).edit().putString("queue","[]").commit())
                throw new AssertionError("Fallo al limpiar la cola de prueba");
            report.putString("stream","OK: MediaSession, radio mix + advance, Kokoro Pulso + Dora + Alex,"+lists+" feed, offline download, truncation, migration, reorder, recovery, position, pause and skip"+
                (report.containsKey("chart")?", chart":"")+(report.containsKey("video")?", video + audio, PCM, cover + tint, title, lyrics widget":""));result=Activity.RESULT_OK;
        }catch(Throwable failure){report.putString("stream",android.util.Log.getStackTraceString(failure));}
        finally{if(attached)app.unbindService(this);finish(result,report);}
    }
}
