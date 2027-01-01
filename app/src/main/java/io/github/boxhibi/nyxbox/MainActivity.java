package io.github.boxhibi.nyxbox;

import android.app.Activity;
import android.content.*;
import android.graphics.Color;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import org.json.*;

public final class MainActivity extends Activity implements ServiceConnection, Deck.Listener {
    static final String ORIGIN="https://nyxbox.invalid/";
    final ExecutorService io=Executors.newFixedThreadPool(4);
    final Handler main=new Handler(Looper.getMainLooper());
    WebView web;
    FrameLayout frame;
    TextureView texture;
    boolean videoBehind;
    CatIntro intro;
    Deck deck;
    final ArtistPortraits portraits=new ArtistPortraits(this);
    final ReplayAudio replayAudio=new ReplayAudio(this);
    final PlaylistImport importing=new PlaylistImport(this);
    final Hibi hibi=new Hibi(this);
    final HibiMic mic=new HibiMic(this);
    final NextStore store=new NextStore(this);
    final ConnectClient pc=new ConnectClient(this);
    final Updates.Installer installer=new Updates.Installer(this);
    final SharedPreferences.OnSharedPreferenceChangeListener newsListener=(p,key)->{
        if(this.visible&&("downloaded".equals(key)||"feed".equals(key)||"transferState".equals(key)))installer.resume();
        if(this.visible&&this.ready&&!"last".equals(key))sendNews();
    };
    void sendNews(){try{event("news",News.snapshot(this).put("installPending",installer.pending()));}catch(Exception ignored){}}
    private boolean showInbox;
    private String openingShare;
    private void deliverShare(){
        if(ready&&deck!=null&&openingShare!=null){
            event("openShare",openingShare);openingShare=null;
        }
    }
    private void acceptIntent(Intent i){
        if(i!=null&&Intent.ACTION_VIEW.equals(i.getAction())){
            if(store.accept(i.getData())){i.setData(null);return;}
            openingShare=ShareLinks.parse(i.getData());
            if(openingShare!=null){i.setData(null);deliverShare();}
        }
        if(i!=null&&News.INSTALL.equals(i.getAction())){
            i.setAction(null);
            if(!installer.tap(i))return;
            i.setAction("io.github.boxhibi.OPEN_INBOX");
        }
        if(i!=null&&"io.github.boxhibi.OPEN_INBOX".equals(i.getAction())){
            i.setAction(null);
            showInbox=true;
            if(ready){showInbox=false;event("openInbox",true);}
        }
    }
    @Override public boolean onKeyDown(int key,android.view.KeyEvent e){
        if(visible&&deck!=null&&(deck.output!=null||deck.mix.localKeys())&&(key==android.view.KeyEvent.KEYCODE_VOLUME_UP||key==android.view.KeyEvent.KEYCODE_VOLUME_DOWN)){
            if(deck.output!=null){
                deck.output.level(deck.output.volume()+(key==android.view.KeyEvent.KEYCODE_VOLUME_UP?5:-5));return true;
            }
            deck.mix.adjust(key==android.view.KeyEvent.KEYCODE_VOLUME_UP?5:-5);return true;
        }
        return super.onKeyDown(key,e);
    }
    @Override protected void onNewIntent(Intent i){
        super.onNewIntent(i);setIntent(i);acceptIntent(i);
    }
    boolean ready,visible,bound;
    int topInset;
    void applyTopInset(){
        if(ready)event("inset",Math.round(topInset/getResources().getDisplayMetrics().density));
    }
    String export="",lyricId="";
    private JSONObject pendingListening,pendingBackup;
    private int importSequence;
    int seen=-1;
    boolean watching,halo;
    private String pendingOverlay;
    long lastHalo;
    void sampleBackdrop(){
        if(!halo||!texture.isAvailable()||texture.getVisibility()!=View.VISIBLE||!deck.player.isPlaying()||SystemClock.elapsedRealtime()-lastHalo<1100)return;
        lastHalo=SystemClock.elapsedRealtime();
        try{
            var image=texture.getBitmap(24,14);
            if(image==null)return;
            var bytes=new ByteArrayOutputStream();image.compress(android.graphics.Bitmap.CompressFormat.JPEG,72,bytes);image.recycle();
            event("halo",android.util.Base64.encodeToString(bytes.toByteArray(),android.util.Base64.NO_WRAP));
        }catch(Exception ignored){}
    }
    @Override public boolean visible(){return visible&&ready&&!isDestroyed();}
    private boolean sampling;
    private void sampleWhenPlaying(){
        boolean active=watching&&visible()&&deck!=null&&deck.player.isPlaying();
        if(deck!=null)deck.meter.listening=active;
        if(active==sampling)return;
        sampling=active;
        main.removeCallbacks(sample);
        if(active)main.post(sample);
    }
    final Runnable sample=new Runnable(){
        public void run(){
            if(!sampling||!visible||!watching)return;
            if(deck!=null&&deck.player.isPlaying()&&SystemClock.elapsedRealtime()-deck.meter.captured<350)
                event("spectrum",JSONObject.wrap(deck.meter.levels));
            main.postDelayed(this,56);
        }
    };
    void monitor(boolean enabled){
        watching=enabled;sampleWhenPlaying();
    }
    private boolean wasPlaying,ticking;
    final Runnable tick=new Runnable(){
        public void run(){
            if(!visible)return;
            if(deck!=null && ready){
                ticking=true;
                try{sampleBackdrop();event("state",deck.state(seen));seen=deck.rev;}catch(Exception ignored){}finally{ticking=false;}
            }
            main.postDelayed(this,deck!=null&&deck.player.isPlaying()?450:deck!=null&&deck.player.getPlayWhenReady()?1200:5000);
        }
    };
    @Override protected void onSaveInstanceState(Bundle out){
        super.onSaveInstanceState(out);installer.save(out);
    }
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);installer.restore(saved);acceptIntent(getIntent());News.start(this);
        frame=new FrameLayout(this);
        frame.setBackgroundColor(baseColor);
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(baseColor));
        if(Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            getWindow().setStatusBarColor(Color.TRANSPARENT);
        }
        intro=new CatIntro(this);
        frame.addView(intro);
        setContentView(frame);
        frame.setOnApplyWindowInsetsListener((v,insets)->{
            if(Build.VERSION.SDK_INT>=30){
                var b=insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                topInset=b.top;
                v.setPadding(b.left,0,b.right,b.bottom);
                applyTopInset();
                return WindowInsets.CONSUMED;
            }
            return insets;
        });
        if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
            android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::goBack);
        frame.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener(){
            @Override public boolean onPreDraw(){
                frame.getViewTreeObserver().removeOnPreDrawListener(this);
                frame.post(MainActivity.this::openLibrary);
                return true;
            }
        });
    }
    private int webGeneration;
    private long lastWebLoss;
    private void replaceRenderer(WebView lost){
        if(lost!=web||isDestroyed())return;
        ready=false;seen=-1;webGeneration++;
        monitor(false);replayAudio.end(true);
        dropCurtain();
        if(deck!=null)deck.screen.clearVideoTextureView(texture);
        frame.removeView(lost);frame.removeView(texture);
        lost.destroy();web=null;
        long now=SystemClock.elapsedRealtime();
        if(lastWebLoss!=0&&now-lastWebLoss<15000){
            android.widget.Button retry=new android.widget.Button(this);
            retry.setText("Volver a abrir Nextbox");
            retry.setOnClickListener(v->{frame.removeView(v);openLibrary();});
            frame.addView(retry);return;
        }
        lastWebLoss=now;
        main.post(this::openLibrary);
    }
    private void openLibrary(){
        if(isFinishing()||isDestroyed())return;
        web=new WebView(this);
        web.setBackgroundColor(0xff100f19);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        frame.addView(web,0);
        videoBehind=false;
        texture=new TextureView(this);
        texture.setVisibility(View.GONE);
        texture.setOpaque(false);
        frame.addView(texture,1,new FrameLayout.LayoutParams(1,1));
        WebSettings s=web.getSettings();
        s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.addJavascriptInterface(new Bridge(),"Nyx");
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail){
                replaceRenderer(view);return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return r.isForMainFrame()||!(ORIGIN+"world.html").equals(r.getUrl().toString());}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                String url=r.getUrl().toString();
                if(!url.startsWith(ORIGIN))return null;
                String path=url.substring(ORIGIN.length());
                if(path.startsWith("art/"))path=path.replaceFirst("[?]v=[0-9]+$","");
                try{
                    if(path.startsWith("app-icon/"))return ShareLinks.appIcon(MainActivity.this,path.substring(9));
                    if(path.startsWith("card/"))return ShareLinks.cover(path.substring(5));
                    if(path.matches("pic/[0-9a-f-]{36}\\.jpg"))return new WebResourceResponse("image/jpeg",null,new FileInputStream(new File(getFilesDir(),"pictures/"+path.substring(4))));
                    if(path.matches("art/[0-9a-f-]{36}\\.jpg")) return new WebResourceResponse("image/jpeg",null,
                        new FileInputStream(new File(getFilesDir(),"tracks/"+path.substring(4))));
                    if(path.equals("catalog.json"))return new WebResourceResponse("application/json","UTF-8",RadioDirectory.open(MainActivity.this));
                    if(path.equals("hibi-covers.png"))return new WebResourceResponse("image/png",null,getAssets().open(path));
                    if(!path.matches("[a-z0-9.-]+\\.(js|html|css|svg|webp|ttf)")) throw new IOException();
                    String mime=path.endsWith(".html")?"text/html":path.endsWith(".js")?"application/javascript":
                        path.endsWith(".ttf")?"font/ttf":path.endsWith(".webp")?"image/webp":path.endsWith(".svg")?"image/svg+xml":"text/css";
                    return new WebResourceResponse(mime,(path.endsWith(".ttf")||path.endsWith(".webp"))?null:"UTF-8",getAssets().open(path));
                }catch(Exception e){return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));}
            }
        });
        web.loadUrl(ORIGIN+"index.html");
        if(!bound)bound=bindService(new Intent(this,Deck.class).setAction("nyx.local"),this,BIND_AUTO_CREATE);
        else if(deck!=null)deck.screen.setVideoTextureView(texture);
    }
    @Override public void onServiceConnected(ComponentName name,IBinder binder){
        deck=((Deck.Link)binder).get();deck.ui=this;deck.screen.setVideoTextureView(texture);initial();
    }
    @Override public void onServiceDisconnected(ComponentName name){deck=null;seen=-1;}
    private void overlayStatus(){
        if(deck==null)return;
        if(pendingOverlay!=null){
            if(android.provider.Settings.canDrawOverlays(this))deck.bubble.setEnabled(pendingOverlay,true);
            else event("toast","Permiso pendiente para mostrar controles sobre otras aplicaciones.");
            pendingOverlay=null;
        }
        if(ready)event("overlays",deck.bubble.options());
    }
    void initial(){
        if(!ready || deck==null)return;
        try{
            overlayStatus();event("state",deck.state(-1));seen=deck.rev;
            event("availability",deck.availability.snapshot());deck.refreshLibrary();deck.requestStats(false);deck.requestSignals();event("version",getPackageManager().getPackageInfo(getPackageName(),0).versionName);event("ready",true);event("shortLinks",BuildConfig.SHORT_LINKS);store.status();pc.resume();deliverShare();deck.browser.replayFavorites();deck.replayPending();sendNews();if(showInbox){showInbox=false;event("openInbox",true);}
        }catch(Exception e){event("toast","No se pudo restaurar la sesión");}
    }
    // A bounded, in-memory frame covers the gap while WebView recreates its surface.
    // It is never written to the library, gallery or saved instance state.
    private android.widget.ImageView curtain;
    private int resumeEpoch,baseColor=0xff100f19;
    private boolean transitions=true,wasStopped;
    private String capturedTrack="";
    private int capturedWidth,capturedHeight;
    private final Runnable clearCurtain=()->dropCurtain();
    private void dropCurtain(){
        ++resumeEpoch;main.removeCallbacks(clearCurtain);
        if(curtain==null)return;
        var view=curtain;curtain=null;
        view.animate().cancel();view.setImageDrawable(null);frame.removeView(view);
    }
    private void surface(boolean light,boolean animate){
        transitions=animate;
        int color=light?0xfff6f6f4:0xff100f19;
        if(color==baseColor)return;
        baseColor=color;frame.setBackgroundColor(color);web.setBackgroundColor(videoBehind?0:color);
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(color));
    }
    private void retainFrame(){
        dropCurtain();
        if(!ready||web==null||isFinishing()||isChangingConfigurations()||web.getWidth()<1||web.getHeight()<1)return;
        capturedTrack=deck==null?"":deck.current();
        capturedWidth=web.getWidth();capturedHeight=web.getHeight();
        curtain=new android.widget.ImageView(this);
        curtain.setScaleType(android.widget.ImageView.ScaleType.FIT_XY);
        curtain.setBackgroundColor(baseColor);
        curtain.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        curtain.setVisibility(View.INVISIBLE);
        // Skip form fields and video. The latter lives on a separate TextureView.
        if(texture.getVisibility()!=View.VISIBLE&&!web.onCheckIsTextEditor()){
            try{
                float scale=Math.min(1f,720f/Math.max(capturedWidth,capturedHeight));
                var bmp=android.graphics.Bitmap.createBitmap(Math.max(1,Math.round(scale*capturedWidth)),
                    Math.max(1,Math.round(scale*capturedHeight)),android.graphics.Bitmap.Config.RGB_565);
                var canvas=new android.graphics.Canvas(bmp);
                canvas.drawColor(baseColor);canvas.scale(scale,scale);web.draw(canvas);
                curtain.setImageBitmap(bmp);
            }catch(RuntimeException|OutOfMemoryError ignored){curtain.setImageDrawable(null);}
        }
        frame.addView(curtain,new FrameLayout.LayoutParams(-1,-1));
    }
    private void revealFrame(){
        if(curtain==null)return;
        if(!wasStopped||web==null||!ready){dropCurtain();return;}
        if(deck==null||!capturedTrack.equals(deck.current())||capturedWidth!=web.getWidth()||capturedHeight!=web.getHeight())
            curtain.setImageDrawable(null);
        int ticket=++resumeEpoch;
        main.postDelayed(clearCurtain,900);
        // Queue the barrier after the latest session update and wait for a composited frame.
        web.evaluateJavascript("void 0",value->{
            if(ticket!=resumeEpoch||!visible||curtain==null)return;
            web.postVisualStateCallback(ticket,new WebView.VisualStateCallback(){
                @Override public void onComplete(long requestId){
                    if(requestId!=resumeEpoch||!visible||curtain==null)return;
                    web.postOnAnimation(()->{
                        if(ticket!=resumeEpoch||!visible||curtain==null)return;
                        if(!transitions){dropCurtain();return;}
                        curtain.animate().alpha(0f).setDuration(180)
                            .withEndAction(()->{if(ticket==resumeEpoch)dropCurtain();}).start();
                    });
                }
            });
        });
    }
    @Override public void onTrimMemory(int level){
        super.onTrimMemory(level);
        if(curtain!=null && (level>=TRIM_MEMORY_BACKGROUND || level==TRIM_MEMORY_RUNNING_CRITICAL))
            curtain.setImageDrawable(null);
    }
    @Override public boolean previewPlaying(){return replayAudio.clip!=null&&replayAudio.clip.isPlaying();}
    @Override public void previewSleep(float gain,boolean ended){replayAudio.sleep(gain,ended);}
    @Override public void onResume(){
        super.onResume();visible=true;if(ready)pc.resume();
        if(!News.privateChannel()&&System.currentTimeMillis()-News.prefs(this).getLong("last",0)>900000)News.refresh(this);
        if(deck!=null)deck.availability.refresh();
        News.prefs(this).registerOnSharedPreferenceChangeListener(newsListener);sendNews();installer.resume();
        if(web!=null)web.onResume();
        seen=-1;
        if(deck!=null&&ready){
            deck.trackListening(true);deck.requestSignals();deck.browser.replayFavorites();
            if(wasStopped)deck.requestStats(false);
        }
        event("foreground",true);
        if(deck!=null){
            deck.backgroundVideo(false);deck.bubble.background(false);
            overlayStatus();
        }
        monitor(watching);main.removeCallbacks(tick);tick.run();revealFrame();wasStopped=false;mic.resume();
    }
    @Override public void onStop(){
        super.onStop();pc.background();wasStopped=true;mic.cancel();hibi.finish();
        if(curtain!=null)curtain.setVisibility(View.VISIBLE);
        if(deck!=null&&!isChangingConfigurations()){deck.backgroundVideo(true);deck.bubble.background(true);}
    }
    @Override public void onPause(){
        News.prefs(this).unregisterOnSharedPreferenceChangeListener(newsListener);mic.pause();visible=false;retainFrame();event("foreground",false);
        replayAudio.pause();
        if(web!=null)web.onPause();
        monitor(watching);main.removeCallbacks(tick);super.onPause();
    }
    @Override public void onDestroy(){
        replayAudio.end(false);
        dropCurtain();importing.cancel();mic.cancel();hibi.stop();ready=false;main.removeCallbacksAndMessages(null);
        if(deck!=null&&deck.ui==this){deck.ui=null;deck.leaveExplore();deck.screen.clearVideoTextureView(texture);}
        if(bound)unbindService(this);
        portraits.close();store.destroy();pc.detach();io.shutdownNow();frame.removeAllViews();if(web!=null)web.destroy();super.onDestroy();
    }
    @Override public void onBackPressed(){goBack();}
    void goBack(){if(!ready){moveTaskToBack(true);return;}web.evaluateJavascript("window.backNyx && window.backNyx()",val->{if(!"true".equals(val))moveTaskToBack(true);});}
    @Override public void event(String name,Object value){
        if(!ready || isDestroyed())return;
        if("state".equals(name)&&deck!=null){
            sampleWhenPlaying();
            boolean running=deck.player.isPlaying();
            if(visible&&!ticking&&running&&!wasPlaying){main.removeCallbacks(tick);main.postDelayed(tick,450);}
            wasPlaying=running;
        }
        String json=JSONObject.wrap(value) instanceof String?JSONObject.quote(value.toString()):String.valueOf(value);
        String script="window.receive && receive("+JSONObject.quote(name)+","+json+")";
        web.evaluateJavascript(script.replace("\u2028","\\u2028").replace("\u2029","\\u2029"),null);
    }
    private android.widget.ImageView reaction;
    private void showLove(boolean motion){
        if(texture.getVisibility()!=View.VISIBLE)return;
        if(reaction!=null)frame.removeView(reaction);
        var cat=new android.widget.ImageView(this);
        reaction=cat;
        cat.setImageResource(R.drawable.replay_love);
        int size=Math.round(124*getResources().getDisplayMetrics().density);
        var lp=new FrameLayout.LayoutParams(size,size);
        lp.leftMargin=texture.getLeft()+(texture.getWidth()-size)/2;
        lp.topMargin=texture.getTop()+(texture.getHeight()-size)/2;
        frame.addView(cat,lp);
        if(motion){
            cat.setScaleX(.55f);cat.setScaleY(.55f);
            cat.animate().scaleX(1f).scaleY(1f).setDuration(300)
                .setInterpolator(new android.view.animation.OvershootInterpolator()).start();
        }
        cat.postDelayed(()->cat.animate().alpha(0f).setDuration(motion?220:0)
            .withEndAction(()->{frame.removeView(cat);if(reaction==cat)reaction=null;}).start(),760);
    }
    final class Bridge {
        private final int generation=webGeneration;
        // WebView calls JavascriptInterface on its bridge thread. Keep Room I/O off the Android UI thread.
        @JavascriptInterface public String readProfile(){
            try{return ProfileStore.open(getApplicationContext()).snapshot();}
            catch(Exception e){return null;}
        }
        @JavascriptInterface public long writeProfile(long version,String data){
            try{return ProfileStore.open(getApplicationContext()).update(version,data);}
            catch(Exception e){return -2;}
        }
        @JavascriptInterface public void send(String cmd,String json){
            main.post(()->{
                if(isDestroyed()||generation!=webGeneration)return;
                try{
                    JSONObject a=new JSONObject(json);
                    if(cmd.equals("ready")){if(!ready)intro.reveal(web,a.optBoolean("motion",true));ready=true;applyTopInset();initial();return;}
                    if(deck==null){event("toast","El reproductor se está iniciando");return;}
                    if(deck.output!=null&&cmd.matches("liveTune|hibi|listenHibi|replaySound")){
                        event("toast","Para usar esta función elige Este teléfono en Nextbox Connect.");return;
                    }
                    switch(cmd){
                        case "importUrl" -> {
                            String url=PublicPlaylist.page(a.optString("id"));
                            if(url.isEmpty())network(cmd,a);
                            else importing.start(a,url.startsWith("https://music.apple.com/")?a.getString("id").split("[?#]",2)[0]:url);
                        }
                        case "directoryUpdate" -> event("directoryResult","La beta privada usa el catálogo incluido. Se renueva al actualizar Nextbox.");
                        case "liveTune" -> deck.tuneWorld(a);
                        case "liveStop" -> deck.leaveWorld();
                        case "radioWeb" -> {
                            Uri page=Uri.parse(a.getString("url"));
                            if("https".equals(page.getScheme())&&page.getHost()!=null&&page.getUserInfo()==null)
                                startActivity(new Intent(Intent.ACTION_VIEW,page).addCategory(Intent.CATEGORY_BROWSABLE));
                        }
                        case "cancelImport" -> importing.cancel();
                        case "search","collection","lyrics","feed","station","artistMeta" -> network(cmd,a);
                        case "artistPortrait" -> portraits.handle(a);
                        case "overlayAdjust" -> deck.bubble.adjust(a.optString("id"),a.optString("key"),a.optInt("value"));
                        case "overlayPreview" -> deck.bubble.preview(a.optString("id"));
                        case "overlayTheme" -> deck.bubble.theme(a.optString("color"));
                        case "bubble","overlays" -> {
                            String id=cmd.equals("bubble")?"floating":a.optString("id");
                            if(!"floating".equals(id))return;
                            String key=cmd.equals("bubble")?"on":a.optString("key");
                            boolean value=a.optBoolean(cmd.equals("bubble")?"on":"value");
                            if(key.equals("on")&&value&&!android.provider.Settings.canDrawOverlays(MainActivity.this)){
                                pendingOverlay=id;
                                try{startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+getPackageName())));}
                                catch(RuntimeException failed){pendingOverlay=null;event("toast","Activa Mostrar sobre otras apps en los ajustes de Android.");}
                            }else{
                                if(key.equals("on"))deck.bubble.setEnabled(id,value);
                                else deck.bubble.setting(id,key,a);
                                overlayStatus();
                            }
                        }
                        case "verseData" -> deck.verses.accept(a);
                        case "micModel" -> {
                            String lang="en".equals(a.optString("djLang"))?"en":"es";
                            boolean download=a.optBoolean("install");
                            io.execute(()->{
                                try{
                                    if(download)LocalDictation.install(getApplicationContext(),lang);
                                    String state=lang+(LocalDictation.ready(MainActivity.this,lang)?"-ready":"-missing");
                                    main.post(()->event("micModel",state));
                                }catch(Exception|LinkageError ex){main.post(()->event("micModel",lang+"-error"));}
                            });
                        }
                        case "listenHibi" -> {deck.radio.silence();hibi.finish();mic.listen(a.optBoolean("system"),a.optString("djLang"),a.optBoolean("androidVoice"));}
                        case "hibi" -> {mic.cancel();hibi.request(a);}
                        case "leaveHibi" -> {mic.cancel();hibi.finish();}
                        case "hibiSettings" -> deck.radio.configure(a);
                        case "stopHibiRadio" -> {mic.cancel();hibi.stopRadio();hibi.finish();}
                        case "cancelHibi" -> {mic.cancel();hibi.stopRadio();hibi.finish();event("hibiStatus","Sesión cancelada");}
                        case "availability" -> {deck.availability.refresh();event("availability",deck.availability.snapshot());}
                        case "appSettings" -> startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));
                        case "legalText" -> {
                            String file=a.optString("doc").equals("gpl")?"LICENSE":"CREDITOS.md";
                            io.execute(()->{
                                try(InputStream in=getAssets().open(file)){
                                    String content=Catalog.text(in,100000);
                                    main.post(()->event(file.equals("LICENSE")?"gplText":"creditsText",content));
                                }catch(Exception ex){main.post(()->event("toast","No se pudo abrir el documento local"));}
                            });
                        }
                        case "store" -> store.command(a);
                        case "pc" -> pc.command(a);
                        case "newsRefresh" -> News.refresh(MainActivity.this);
                        case "newsOpt" -> {
                            boolean enable=a.optBoolean("enabled");
                            if(enable&&Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=android.content.pm.PackageManager.PERMISSION_GRANTED){
                                requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},News.PERMISSION);
                            }else if(enable&&!News.permission(MainActivity.this)){
                                startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getPackageName()));
                            }else News.opt(MainActivity.this,enable);
                        }
                        case "patchOpt" -> {
                            boolean enabled=a.optBoolean("enabled");
                            News.prefs(MainActivity.this).edit().putBoolean("patches",enabled).apply();
                            if(enabled)Updates.schedule(MainActivity.this,false);
                            else Updates.disableAutomatic(MainActivity.this);
                        }
                        case "pauseUpdate" -> {installer.clear();Updates.pause(MainActivity.this);}
                        case "updateNow" -> installer.open();
                        case "createLink","readLink" -> ShareLinks.exchange(MainActivity.this,a,cmd.equals("createLink"));
                        case "loveOverlay" -> showLove(a.optBoolean("motion"));
                        case "sendCard" -> ShareLinks.send(MainActivity.this,a);
                        case "shortCreate" -> {if(BuildConfig.SHORT_LINKS)ShareLinks.publish(MainActivity.this,a);}
                        case "jsonShare" -> ShareExport.share(MainActivity.this,a);
                        case "meter" -> monitor(a.optBoolean("on"));
                        case "translate" -> translate(a);
                        case "translator" -> {
                            Intent translator=new Intent("android.intent.action.TRANSLATE").putExtra(Intent.EXTRA_TEXT,a.getString("text"));
                            try{startActivity(translator);}catch(ActivityNotFoundException absent){
                                startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,a.getString("text")),"Elegir traductor"));
                            }
                        }
                        case "replaySound" -> replayAudio.handle(a);
                        case "stats" -> deck.requestStats(false);
                        case "pick" -> {
                            int request=a.optInt("type");
                            lyricId=a.optString("id");
                            Intent open=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType(request==1||request==9?"audio/*":request==7?"image/*":request==6?"video/*":"*/*")
                                .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE,request==1)
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                            startActivityForResult(open,request);
                        }
                        case "discardBackup" -> {
                            if(a.optInt("ticket")==importSequence)pendingBackup=null;
                        }
                        case "applyBackup" -> {
                            int ticket=a.optInt("ticket");
                            if(ticket!=importSequence||pendingBackup==null){
                                event("toast","La vista previa caducó. Vuelve a elegir la copia.");return;
                            }
                            JSONObject root=pendingBackup;pendingBackup=null;
                            boolean libraryOnly=a.optBoolean("libraryOnly",true);
                            io.execute(()->prepareImport(root,ticket,libraryOnly));
                        }
                        case "commitListening" -> {
                            if(a.optInt("ticket")!=importSequence||pendingListening==null)return;
                            JSONObject rows=pendingListening;pendingListening=null;
                            ListeningStore.merge(getApplicationContext(),rows,ok->main.post(()->{
                                if(isDestroyed())return;
                                if(ok&&deck!=null)deck.requestStats(false);
                                else if(!ok)event("toast","La biblioteca se guardó, pero Replay no se pudo combinar");
                            }));
                        }
                        case "export" -> {
                            export=a.getString("data");
                            startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json")
                                .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,"Nextbox.json"),4);
                        }
                        case "forget" -> deck.forgetTrack(a.getString("id"));
                        case "forgetDownloads" -> deck.forgetDownloads(a.getJSONArray("ids"));
                        case "share" -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain")
                            .putExtra(Intent.EXTRA_TEXT,a.getString("text")),"Compartir"));
                        case "open" -> {
                            String url=a.getString("url");
                            if(Catalog.supported(url) || url.matches("https://unison\\.betterlyrics\\.org/(song|curator)/[a-zA-Z0-9_%-]{1,160}") || url.startsWith("https://github.com/Box-Hibi/NyxBox") ||
                                url.startsWith("https://vimeo.com/search?") || url.startsWith("https://www.dailymotion.com/search/") || url.startsWith("https://open.spotify.com/search/") || url.startsWith("https://music.apple.com/"))
                                startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)));
                        }
                        case "output" -> startActivity(new Intent(android.provider.Settings.ACTION_SOUND_SETTINGS));
                        case "surface" -> surface(a.optBoolean("light"),a.optBoolean("motion",true));
                        case "texture" -> {
                            // Only immersive mode needs a transparent WebView above the native video.
                            boolean behind=a.optInt("w")>0&&a.optBoolean("behind");
                            if(behind!=videoBehind){
                                videoBehind=behind;
                                web.setBackgroundColor(behind?0:baseColor);
                                if(behind)web.bringToFront();else texture.bringToFront();
                                if(curtain!=null)curtain.bringToFront();
                            }
                            halo=a.optBoolean("halo");
                            if(a.optInt("w")<1){texture.setVisibility(View.GONE);break;}
                            FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(a.getInt("w"),a.getInt("h"));
                            lp.leftMargin=a.getInt("x");lp.topMargin=a.getInt("y");
                            texture.setLayoutParams(lp);
                            android.graphics.Matrix matrix=new android.graphics.Matrix();
                            float ratio=(float)a.optDouble("aspect",1.77778)*lp.height/lp.width;
                            matrix.setScale(Math.max(1,ratio),Math.max(1,1/ratio),lp.width*.5f,lp.height*.5f);
                            texture.setTransform(matrix);
                            texture.animate().cancel();
                            if(texture.getVisibility()!=View.VISIBLE){texture.setAlpha(0f);texture.setVisibility(View.VISIBLE);}
                            texture.animate().alpha(a.optBoolean("show",true)?1f:.001f).setDuration(180).start();
                        }
                        default -> deck.command(cmd,a);
                    }
                }catch(Exception e){event("toast","No se pudo completar la acción");}
            });
        }
    }
    // Only locally owned portraits and playlist covers. Keep binary data out of the WebView.
    // Validate the file on the I/O worker. Previewing must not materialize any
    // embedded photographs or modify the library, listening history or settings.
    static JSONObject previewBackup(JSONObject root)throws JSONException{
        if(!"nyxbox-1".equals(root.optString("format")))throw new JSONException("Formato");
        JSONObject data=root.getJSONObject("data");
        JSONArray lists=data.getJSONArray("lists"),likes=data.getJSONArray("likes");
        int count=0;
        for(int i=-1;i<lists.length();i++){
            JSONObject list=i<0?null:lists.getJSONObject(i);
            if(list!=null&&!(list.opt("name") instanceof String))throw new JSONException("Playlist");
            JSONArray tracks=i<0?likes:list.getJSONArray("tracks");
            if(i>=0)count+=tracks.length();
            for(int k=0;k<tracks.length();k++){
                JSONObject t=tracks.getJSONObject(k);
                String id=t.optString("id");
                if(!"song".equals(t.optString("kind"))||!(t.opt("title") instanceof String)
                        ||!(id.startsWith("https://")||id.startsWith("content://")))
                    throw new JSONException("Canción");
            }
        }
        JSONObject rows=root.optJSONObject("listening");
        return new JSONObject().put("lists",lists.length()).put("likes",likes.length()).put("songs",count)
            .put("months",rows==null?0:rows.length()).put("omittedPictures",root.optBoolean("omittedPictures"));
    }
    static void selectLibrary(JSONObject root)throws JSONException{
        JSONObject db=root.getJSONObject("data");
        root.put("data",new JSONObject().put("likes",db.getJSONArray("likes")).put("lists",db.getJSONArray("lists")));
        root.remove("listening");
    }
    private void prepareImport(JSONObject root,int ticket,boolean libraryOnly){
        try{
            if(libraryOnly)selectLibrary(root);
            JSONObject rows=root.optJSONObject("listening");
            root.remove("listening");
            JSONObject doc=new JSONObject().put("text",pictures(root,false)).put("libraryOnly",libraryOnly);
            if(rows!=null)doc.put("ticket",ticket);
            main.post(()->{
                if(isDestroyed()||ticket!=importSequence)return;
                pendingListening=rows;
                event("import",doc);
                main.postDelayed(()->{if(importSequence==ticket)pendingListening=null;},120000);
            });
        }catch(Exception bad){main.post(()->event("toast","No se pudo preparar la copia"));}
    }
    private String pictures(JSONObject root,boolean writing)throws Exception{
        if(!"nyxbox-1".equals(root.optString("format")))throw new JSONException("Formato");
        JSONObject db=root.getJSONObject("data");
        JSONArray lists=db.getJSONArray("lists");
        db.getJSONArray("likes");
        File dir=new File(getFilesDir(),"pictures");dir.mkdirs();
        JSONObject images=writing?new JSONObject():root.optJSONObject("pictures");
        var used=new java.util.HashMap<String,String>();
        int bytes=0;boolean omitted=false;
        for(int i=-2;i<lists.length();i++){
            JSONObject item=i<0?db:lists.optJSONObject(i);
            if(item==null)continue;
            String key=i==-2?"photo":i==-1?"hibiImage":"image";
            String ref=item.optString(key);
            if(!ref.matches("pic/[a-f0-9-]{36}\\.jpg")){item.remove(key);continue;}
            if(used.containsKey(ref)){item.put(key,used.get(ref));continue;}
            try{
                if(writing){
                    File file=new File(dir,ref.substring(4));
                    if(!file.isFile()||file.length()>1500000||bytes+file.length()>4000000)throw new IOException();
                    byte[] image=java.nio.file.Files.readAllBytes(file.toPath());bytes+=image.length;
                    images.put(ref,android.util.Base64.encodeToString(image,android.util.Base64.NO_WRAP));
                    used.put(ref,ref);
                }else{
                    if(images==null||images.optString(ref).length()>2000000)throw new IOException();
                    byte[] image=android.util.Base64.decode(images.getString(ref),android.util.Base64.DEFAULT);
                    bytes+=image.length;if(bytes>4000000)throw new IOException();
                    var opts=new android.graphics.BitmapFactory.Options();opts.inJustDecodeBounds=true;
                    android.graphics.BitmapFactory.decodeByteArray(image,0,image.length,opts);
                    if(!"image/jpeg".equals(opts.outMimeType)||opts.outWidth!=opts.outHeight||opts.outWidth<1||opts.outWidth>960)throw new IOException();
                    String file=java.util.UUID.nameUUIDFromBytes(image)+".jpg";
                    File dest=new File(dir,file);
                    if(!dest.isFile())java.nio.file.Files.write(dest.toPath(),image);
                    item.put(key,"pic/"+file);used.put(ref,"pic/"+file);
                }
            }catch(IllegalArgumentException|IOException|JSONException problem){item.remove(key);omitted=true;}
        }
        if(writing)root.put("pictures",images).put("listening",ListeningStore.backup(getApplicationContext()));
        else root.remove("pictures");
        if(omitted)root.put("omittedPictures",true);
        return root.toString();
    }
    void translate(JSONObject args){
        String id=args.optString("id");
        java.util.concurrent.atomic.AtomicBoolean done=new java.util.concurrent.atomic.AtomicBoolean();
        java.util.function.Consumer<String> result=text->main.post(()->{
            if(!done.compareAndSet(false,true))return;
            try{event("translation",new JSONObject().put("id",id).put("ticket",args.optInt("ticket")).put("text",text));}catch(Exception ignored){}
        });
        main.postDelayed(()->result.accept(""),12000);
        if(Build.VERSION.SDK_INT<31){result.accept("");return;}
        try{DeviceTranslation.run(this,args.optString("from"),args.optString("to","es"),args.optString("text"),result);}
        catch(Exception failure){result.accept("");}
    }
    Future<?> searchTask;
    void network(String cmd,JSONObject a){
        boolean interactive="search".equals(cmd) && a.optInt("token")>0;
        if(interactive && searchTask!=null)searchTask.cancel(true);
        var sent=new java.util.concurrent.atomic.AtomicBoolean(false);
        var work=io.submit(()->{
            JSONObject res=new JSONObject();
            try{
                res.put("token",a.optInt("token")).put("id",a.optString("id"));
                Object data=switch(cmd){
                    case "importUrl" -> Catalog.imported(a.getString("id"));
                    case "search" -> Catalog.search(a.getString("q").trim(),a.optString("src"),a.optString("kind"));
                    case "feed" -> MusicFeed.load(a.optString("area"),a.optString("market","EC"),a.optString("lang","es"));
                    case "station" -> MusicFeed.radio(a.getString("videoId"));
                    case "artistMeta" -> Catalog.artistMeta(a.getString("id"));
                    case "collection" -> a.optBoolean("artist")?MusicFeed.artistPage(a):a.has("browse")?MusicFeed.collection(a.getString("browse")):
                        Catalog.collection(a.getString("id"),a.optBoolean("artist"));
                    default -> LyricSearch.find(a);
                };
                res.put("data",data);
            }catch(Exception | LinkageError e){try{res.put("error",true);}catch(Exception ignored){}}
            main.post(()->{if(sent.compareAndSet(false,true))event(cmd,res);});
        });
        if(interactive)searchTask=work;
        main.postDelayed(()->{
            if(work.isCancelled() || !sent.compareAndSet(false,true))return;
            work.cancel(true);
            try{event(cmd,new JSONObject().put("token",a.optInt("token")).put("id",a.optString("id")).put("error",true));}catch(Exception ignored){}
        },cmd.equals("collection")?30000:interactive?12500:18000);
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results){
        super.onRequestPermissionsResult(code,permissions,results);
        if(code==News.PERMISSION){News.opt(this,News.permission(this));sendNews();}
        if(code==HibiMic.PERMISSION)mic.permission(results.length>0&&results[0]==android.content.pm.PackageManager.PERMISSION_GRANTED);
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code==Updates.Installer.PERMISSION){installer.permissionResult();return;}
        if(pc.scanned(code,result,data))return;
        if(result!=RESULT_OK || data==null || deck==null){if(code==4)export="";return;}
        if(code==7){
            Uri uri=data.getData(); String purpose=lyricId;
            io.execute(()->{
                try{
                    var opts=new android.graphics.BitmapFactory.Options();
                    opts.inJustDecodeBounds=true;
                    try(var in=getContentResolver().openInputStream(uri)){android.graphics.BitmapFactory.decodeStream(in,null,opts);}
                    opts.inSampleSize=1;
                    while(Math.max(opts.outWidth,opts.outHeight)/opts.inSampleSize>1600)opts.inSampleSize*=2;
                    opts.inJustDecodeBounds=false;
                    android.graphics.Bitmap bmp;
                    try(var in=getContentResolver().openInputStream(uri)){bmp=android.graphics.BitmapFactory.decodeStream(in,null,opts);}
                    int side=Math.min(bmp.getWidth(),bmp.getHeight()),size=Math.min(side,purpose.equals("avatar")?384:960);
                    var image=android.graphics.Bitmap.createScaledBitmap(android.graphics.Bitmap.createBitmap(bmp,(bmp.getWidth()-side)/2,(bmp.getHeight()-side)/2,side,side),size,size,true);
                    String name=java.util.UUID.randomUUID()+".jpg";
                    File dir=new File(getFilesDir(),"pictures");dir.mkdirs();
                    try(var out=new FileOutputStream(new File(dir,name))){if(!image.compress(android.graphics.Bitmap.CompressFormat.JPEG,92,out))throw new IOException();}
                    var msg=new JSONObject().put("id",purpose).put("url","pic/"+name);
                    main.post(()->event("picture",msg));
                }catch(Exception e){main.post(()->event("toast","No se pudo leer la imagen"));}
            });return;
        }
        if(code==6){
            if(deck.current().equals(lyricId))deck.watchLocal(data.getData());
            else event("toast","La canción ha cambiado. Vuelve a elegir el vídeo.");
            return;
        }
        Vault vault=deck.vault;
        if(code==1)event("toast","Leyendo tu música…");
        final String pickedFor=lyricId;
        JSONObject selected=null;
        if(code==9&&pickedFor.equals(deck.current()))try{selected=deck.at(deck.player.getCurrentMediaItemIndex());}catch(Exception ignored){}
        final JSONObject original=selected;
        final int previewTicket=code==3?++importSequence:0;
        if(code==3){pendingBackup=null;pendingListening=null;}
        io.execute(()->{
            try{
                if(code==9){
                    try{
                        vault.relink(pickedFor,data.getData(),original);
                        main.post(()->{
                            if(deck==null)return;
                            deck.refreshLibrary();
                            event("toast","Archivo vinculado");
                            if(pickedFor.equals(deck.current())&&!deck.error.isEmpty())deck.play();
                        });
                    }catch(Exception e){main.post(()->event("toast","No se pudo vincular. Selecciona un archivo de audio accesible."));}
                }else if(code==1){
                    ClipData clip=data.getClipData();
                    int total=clip==null?1:clip.getItemCount(),success=0;
                    for(int i=0;i<total;i++){
                        try{vault.add(clip==null?data.getData():clip.getItemAt(i).getUri());success++;}catch(Exception ignored){}
                    }
                    String msg=success+" de "+total+" archivos añadidos";
                    main.post(()->{if(deck!=null)deck.refreshLibrary();event("toast",msg);});
                }else if(code==4){
                    String payload=pictures(new JSONObject(export),true);
                    export="";
                    byte[] backup=payload.getBytes(StandardCharsets.UTF_8);
                    if(backup.length>16000000){main.post(()->event("toast","Copia superior a 16 MB. No se guardó."));return;}
                    boolean partial=new JSONObject(payload).optBoolean("omittedPictures");
                    try(OutputStream out=getContentResolver().openOutputStream(data.getData(),"wt")){
                        out.write(backup);
                    }
                    main.post(()->event("toast",partial?"Copia guardada sin algunas fotos":"Copia guardada"));
                }else{
                    String content=Catalog.text(getContentResolver().openInputStream(data.getData()),code==2?300000:code==8?500000:16000000);
                    if(code==3){
                        JSONObject root=new JSONObject(content);
                        JSONObject preview=previewBackup(root).put("ticket",previewTicket);
                        main.post(()->{
                            if(isDestroyed()||previewTicket!=importSequence)return;
                            pendingBackup=root;
                            event("backupPreview",preview);
                            main.postDelayed(()->{
                                if(importSequence==previewTicket&&pendingBackup!=null){
                                    pendingBackup=null;event("backupExpired",previewTicket);
                                }
                            },300000);
                        });
                    }else{
                        JSONObject doc=new JSONObject().put("text",content).put("id",pickedFor);
                        main.post(()->event(code==2?"lrc":code==5?"csv":"receivedJson",doc));
                    }
                }
            }catch(Exception e){main.post(()->event("toast","No se pudo leer o guardar el archivo"));}
        });
    }
}
