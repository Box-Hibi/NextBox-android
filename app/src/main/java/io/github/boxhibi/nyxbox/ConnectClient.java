package io.github.boxhibi.nyxbox;

import android.content.Intent;
import android.content.SharedPreferences;
import com.google.zxing.integration.android.IntentIntegrator;
import java.net.InetAddress;
import java.net.Proxy;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.concurrent.TimeUnit;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;
import okhttp3.*;
import org.json.JSONObject;

/** One authenticated LAN controller per Activity. State changes run on the main thread. */
final class ConnectClient {
    private final MainActivity host;
    private WebSocket socket;
    private ConnectV2 v2;
    private boolean challenged;
    private int attempt;
    private boolean send(JSONObject command){
        try{
            String payload=v2==null?command.toString():v2.command(command);
            return socket!=null&&socket.send(payload);
        }catch(Exception e){return false;}
    }
    private void requestState(){
        try{send(new JSONObject().put("type","state"));}catch(Exception ignored){}
    }
    boolean online;
    private boolean stopped, wantsPair, scanning;
    private static final int QR_FILE=19473;
    private int scanTicket;
    private String endpoint="", fingerprint="";
    private int retries;
    private String status="idle";
    String device="";
    private final Runnable retry=()->resume();
    private final Runnable timeout=()->failed("timeout");
    ConnectClient(MainActivity activity){host=activity;}
    private SharedPreferences prefs(){return host.getSharedPreferences("pc-v1",0);}
    private PcPlayback session=new PcPlayback(this);
    private long controlId=10000000;
    boolean modern(){return v2!=null;}
    boolean selected(){return host.deck!=null&&host.deck.output==session;}
    void notice(String text){host.event("toast",text);}
    void control(JSONObject command)throws Exception{
        command.put("id",++controlId);
        if(!online||!send(command))notice("La PC está desconectada. Reintenta o elige Este teléfono.");
    }
    private void publish(boolean force){
        Deck d=host.deck;
        if(d==null)return;
        d.bubble.refresh();
        if(force||d.bubble.lyrics()||d.verses.ids!=null&&d.verses.ids.length>0)d.verses.refresh();
        try{if(force||host.visible())host.event("state",d.state(force?-1:d.rev));}catch(Exception ignored){}
    }
    private void select(boolean pc,boolean transfer)throws Exception{
        Deck d=host.deck;
        if(d==null||pc&&!online)return;
        if(pc&&!selected()){
            boolean active=transfer&&d.player.isPlaying()&&!d.liveRadio();
            host.replayAudio.pause();host.hibi.finish();
            d.leaveWorld();d.leaveExplore();d.cancelRecovery();d.crossfade.cancel();d.radio.silence();
            d.player.pause();if(d.videoOpen())d.toggleVideo(false);
            d.output=session;
            if(active)session.route("start",new JSONObject().put("queue",d.queue())
                .put("i",d.player.getCurrentMediaItemIndex()).put("resume",d.player.getCurrentPosition()));
            requestState();
        }else if(!pc&&selected()){
            if(online)control(new JSONObject().put("type","pause"));
            d.output=null;
        }
        prefs().edit().putBoolean("phone",!pc).apply();
        publish(true);
    }
    void detach(){
        if(selected()){host.deck.output=null;host.deck.bubble.refresh();host.deck.verses.refresh();}
        stop();
    }
    void background(){if(selected()&&online)stopDiscovery();else stop();}
    private void deliver(JSONObject event)throws Exception{
        if("state".equals(event.optString("type"))){
            session.accept(event);
            if(selected())publish(false);
        }
        if(host.visible()||!"state".equals(event.optString("type")))host.event("pc",event);
    }
    private void status(String state){
        status=state;
        if(selected()&&!online)publish(false);
        try{host.event("pc",new JSONObject().put("type","connection").put("status",state)
            .put("selected",selected()).put("paired",prefs().contains("peer")).put("name",device)
            .put("endpoint",endpoint).put("fingerprint",fingerprint).put("pairing",wantsPair));}catch(Exception ignored){}
    }
    private void reset(){
        host.main.removeCallbacks(retry);host.main.removeCallbacks(timeout);
        attempt++;v2=null;challenged=false;
        WebSocket old=socket;socket=null;online=false;
        if(old!=null)old.cancel();
    }
    private PcDiscovery discovery;
    private void stopDiscovery(){
        if(discovery!=null){discovery.stop(false);discovery=null;}
    }
    void stop(){
        stopDiscovery();
        stopped=true;
        if(wantsPair&&!scanning&&(socket!=null||status.equals("connecting")))status="interrupted";
        reset();retries=0;
    }
    void resume(){
        stopped=false;
        if(scanning)return;
        // Camera result can arrive before onResume. Never replace an active handshake or a failed new pairing with the previous peer.
        if(socket==null&&wantsPair){
            status(status);return;
        }
        if(socket!=null){status(status);if(online)requestState();return;}
        String peer=prefs().getString("peer",null);
        if(peer==null){status("idle");return;}
        connect(peer,false);
    }
    void command(JSONObject a)throws Exception{
        switch(a.optString("action")){
            case "output" -> {select(a.optBoolean("pc"),true);status(status);}
            case "pairCode" -> {
                if(online||scanning||socket!=null)return;
                var fields=new android.widget.LinearLayout(host);
                fields.setOrientation(android.widget.LinearLayout.VERTICAL);
                int pad=(int)(24*host.getResources().getDisplayMetrics().density);
                fields.setPadding(pad,0,pad,0);
                var ip=new android.widget.EditText(host);
                ip.setSingleLine();ip.setHint("IP local de la PC");
                ip.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_URI);
                ip.setText(a.optString("ip",""));
                var pin=new android.widget.EditText(host);
                pin.setHint("Código de seis dígitos");
                pin.setInputType(android.text.InputType.TYPE_CLASS_NUMBER|android.text.InputType.TYPE_NUMBER_VARIATION_PASSWORD);
                pin.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(6)});
                pin.setSaveEnabled(false);
                fields.addView(ip);fields.addView(pin);
                var dialog=new android.app.AlertDialog.Builder(host).setTitle("Vincular con código")
                    .setMessage("Abre Nextbox Connect en Windows y pulsa Vincular teléfono. Usa la misma red Wi-Fi.")
                    .setView(fields).setNegativeButton("Cancelar",null).setPositiveButton("Vincular",null).create();
                dialog.setOnShowListener(d->dialog.getButton(-1).setOnClickListener(v->{
                    try{
                        String address=ip.getText().toString().trim();
                        String digits=pin.getText().toString();
                        local(address,9473);
                        if(!digits.matches("[0-9]{6}")){pin.setError("Escribe seis dígitos");return;}
                        if(stopped||host.isDestroyed())return;
                        pin.setText("");dialog.dismiss();stopDiscovery();retries=0;
                        begin(new JSONObject().put("host",address).put("port",9473).put("code",digits),false);
                    }catch(Exception e){ip.setError("Usa la IPv4 privada que muestra la PC");}
                }));
                dialog.show();
                if(ip.length()!=0)pin.requestFocus();
            }
            case "discover" -> {
                stopDiscovery();
                discovery=new PcDiscovery(host);discovery.start();
            }
            case "endDiscovery" -> stopDiscovery();
            case "atAddress" -> {
                if(online||scanning||socket!=null)return;
                String saved=prefs().getString("peer",null);
                if(saved==null)return;
                JSONObject peer=new JSONObject(saved);
                peer.put("host",a.getString("ip"));
                if(a.has("port"))peer.put("port",a.getInt("port"));
                stopDiscovery();retries=0;host.main.removeCallbacks(retry);
                connect(peer.toString(),false);
            }
            case "scan","scanFile" -> {
                stopDiscovery();
                if(selected())select(false,false);
                session=new PcPlayback(this);
                reset();scanTicket++;scanning=true;wantsPair=true;retries=0;
                device=endpoint=fingerprint="";
                status("scanning");
                try{
                    if(a.optString("action").equals("scanFile")){
                        host.startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"),QR_FILE);
                    }else new IntentIntegrator(host).setDesiredBarcodeFormats(java.util.Collections.singletonList("QR_CODE"))
                    .setPrompt("Escanea el QR de tu PC en Nextbox Connect")
                    .setOrientationLocked(false).setBeepEnabled(false).initiateScan();
                }catch(RuntimeException e){scanning=false;failed("scanner");}
            }
            case "forget" -> {
                if(selected())select(false,false);
                session=new PcPlayback(this);
                if(online){send(new JSONObject().put("type","unlink"));socket.close(1000,"unlink");socket=null;}
                prefs().edit().clear().apply();device=endpoint=fingerprint="";scanning=false;scanTicket++;wantsPair=false;reset();status("idle");
            }
            case "retry" -> {scanning=false;scanTicket++;wantsPair=false;reset();retries=0;resume();}
            case "status" -> status(status);
            case "send" -> {
                JSONObject msg=a.getJSONObject("message");
                if(!msg.optString("type").matches("play|pause|previous|next|shuffle|repeat|seek|volume|search|playResult|playList|saveList|enqueue|state"))return;
                String json=msg.toString();
                if(!online||json.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>520000||!send(msg))
                    host.event("toast","No se pudo enviar a la PC. Comprueba la conexión.");
            }
        }
    }
    // Decode locally with a bounded bitmap. The file and pairing token never enter the WebView.
    private String readQr(android.net.Uri uri)throws Exception{
        var opts=new android.graphics.BitmapFactory.Options();opts.inJustDecodeBounds=true;
        var resolver=host.getContentResolver();
        try(var in=resolver.openInputStream(uri)){android.graphics.BitmapFactory.decodeStream(in,null,opts);}
        int edge=Math.max(opts.outWidth,opts.outHeight);
        if(edge>16384||Math.min(opts.outWidth,opts.outHeight)<44)return null;
        opts.inSampleSize=1;
        while(edge/opts.inSampleSize>1600)opts.inSampleSize*=2;
        opts.inJustDecodeBounds=false;
        android.graphics.Bitmap image;
        try(var in=resolver.openInputStream(uri)){image=android.graphics.BitmapFactory.decodeStream(in,null,opts);}
        if(image==null)return null;
        try{
            int w=image.getWidth(),h=image.getHeight();
            if(w>1600||h>1600)return null;
            int[] pixels=new int[w*h];image.getPixels(pixels,0,w,0,0,w,h);
            var src=new com.google.zxing.RGBLuminanceSource(w,h,pixels);
            var bitmap=new com.google.zxing.BinaryBitmap(new com.google.zxing.common.HybridBinarizer(src));
            return new com.google.zxing.qrcode.QRCodeReader().decode(bitmap,java.util.Collections.singletonMap(
                com.google.zxing.DecodeHintType.TRY_HARDER,Boolean.TRUE)).getText();
        }finally{image.recycle();}
    }
    boolean scanned(int code,int result,Intent data){
        if(code==QR_FILE){
            var uri=data==null?null:data.getData();
            if(result!=android.app.Activity.RESULT_OK||uri==null||!"content".equals(uri.getScheme())){
                scanning=false;wantsPair=false;return true;
            }
            stopped=false;scanning=true;wantsPair=true;
            final int ticket=++scanTicket;status("reading");
            host.io.execute(()->{
                String value=null;
                try{value=readQr(uri);}catch(Exception ignored){}
                String text=value;
                host.main.post(()->{
                    if(ticket!=scanTicket||host.isDestroyed())return;
                    scanning=false;
                    if(stopped||text==null){failed("image");return;}
                    retries=0;connect(text,true);
                });
            });
            return true;
        }
        var scan=IntentIntegrator.parseActivityResult(code,result,data);
        if(scan==null)return false;
        String raw=scan.getContents();scanning=false;
        if(raw!=null){stopped=false;retries=0;connect(raw,true);}
        else wantsPair=false;
        return true;
    }
    private void failed(String reason){
        reset();status(reason);
        if(!stopped&&!wantsPair&&reason.equals("offline")&&retries<4)
            host.main.postDelayed(retry,2000L<<retries++);
    }
    private static boolean token(String s){return s.matches("[a-zA-Z0-9_-]{32,128}");}
    // Trust the exact certificate photographed on the PC. OkHttp still checks its IP SAN.
    private static X509TrustManager pinned(String pin,java.util.concurrent.atomic.AtomicBoolean mismatch){
        return new X509TrustManager(){
            public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
            public void checkClientTrusted(X509Certificate[] chain,String auth)throws CertificateException{throw new CertificateException();}
            public void checkServerTrusted(X509Certificate[] chain,String auth)throws CertificateException{
                if(chain==null||chain.length==0)throw new CertificateException();
                chain[0].checkValidity();
                try{
                    byte[] digest=MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded());
                    String hex=String.format(java.util.Locale.ROOT,"%064x",new java.math.BigInteger(1,digest));
                    if(!hex.equals(pin)){mismatch.set(true);throw new CertificateException("QR fingerprint mismatch");}
                }catch(java.security.NoSuchAlgorithmException e){throw new CertificateException(e);}
            }
        };
    }
    private static String failure(Throwable t,boolean mismatch){
        if(mismatch)return "certificate";
        for(Throwable cause=t;cause!=null;cause=cause.getCause()){
            if(cause instanceof java.security.cert.CertificateExpiredException ||
               cause instanceof java.security.cert.CertificateNotYetValidException)return "clock";
            if(cause instanceof javax.net.ssl.SSLPeerUnverifiedException)return "address";
            if(cause instanceof java.net.SocketTimeoutException)return "timeout";
        }
        return t instanceof javax.net.ssl.SSLException?"tls":"offline";
    }
    private static byte[] local(String ip,int port)throws Exception{
            if(port<1024||port>65535||!ip.matches("[0-9]{1,3}([.][0-9]{1,3}){3}"))throw new IllegalArgumentException();
            String[] parts=ip.split("[.]");
            byte[] bytes=new byte[4];
            for(int i=0;i<4;i++)bytes[i]=(byte)Integer.parseInt(parts[i]);
            InetAddress addr=InetAddress.getByAddress(bytes);
            if(!addr.isSiteLocalAddress()||!addr.getHostAddress().equals(ip))throw new IllegalArgumentException();
            return bytes;
    }
    private void connect(String raw,boolean pair){
        try{
            if(raw.length()>1024)throw new IllegalArgumentException();
            JSONObject qr=new JSONObject(raw);
            boolean modern="nextbox-connect-2".equals(qr.getString("format"));
            if(!modern&&!"nextbox-connect-1".equals(qr.optString("format")))throw new IllegalArgumentException();
            if(pair&&modern){begin(qr,true);return;}
            open(qr,pair,false,modern);
        }catch(Exception e){failed("invalid");}
    }
    private void begin(JSONObject qr,boolean scanned)throws Exception{
        reset();wantsPair=true;fingerprint=device="";
        String ip=qr.getString("host"),code=qr.getString("code");
        int port=qr.getInt("port");
        byte[] address=local(ip,port);
        if(port!=9473||!code.matches("[0-9]{6}"))throw new IllegalArgumentException();
        endpoint=ip+":"+port;status("connecting");
        int ticket=attempt;
        host.main.postDelayed(timeout,10000);
        host.io.execute(()->{
            JSONObject result;
            try{result=ConnectV2.bootstrap(address,code);}
            catch(Exception|LinkageError e){host.main.post(()->{if(attempt==ticket)failed("invalid");});return;}
            host.main.post(()->{
                if(ticket!=attempt||stopped||host.isDestroyed())return;
                try{
                    if(result.has("error")){failed(result.getString("error"));return;}
                    if(scanned&&(!qr.getString("deviceId").equals(result.getString("deviceId"))||
                        !qr.getString("sha256").equals(result.getString("sha256")))){failed("certificate");return;}
                    result.put("host",ip).put("port",port);
                    open(result,true,false,true);
                }catch(Exception e){failed("invalid");}
            });
        });
    }
    private void open(JSONObject qr,boolean pair,boolean compatibility,boolean modern){
        reset();wantsPair=pair;endpoint=fingerprint="";
        try{
            if(modern)v2=new ConnectV2();
            String ip=qr.getString("host"),pin=qr.getString("sha256"),secret=qr.optString("token","");
            int port=qr.getInt("port");
            local(ip,port);
            if(!pin.matches("[a-f0-9]{64}")||(!(modern&&pair)&&!token(secret)))throw new IllegalArgumentException();
            endpoint=ip+":"+port;fingerprint=pin.substring(0,12);
            device=pair?"":qr.optString("name");
            status("connecting");
            var mismatch=new java.util.concurrent.atomic.AtomicBoolean();
            X509TrustManager trust=pinned(pin,mismatch);
            SSLContext tls=SSLContext.getInstance("TLS");tls.init(null,new TrustManager[]{trust},null);
            OkHttpClient.Builder builder=new OkHttpClient.Builder().sslSocketFactory(tls.getSocketFactory(),trust)
                .proxy(Proxy.NO_PROXY).followRedirects(false).retryOnConnectionFailure(false)
                .connectTimeout(7,TimeUnit.SECONDS).pingInterval(45,TimeUnit.SECONDS);
            // Retry a failed TLS negotiation once before sending a pairing token.
            // Keep both the QR pin and OkHttp's IP verifier on both attempts.
            if(compatibility)builder.connectionSpecs(java.util.Collections.singletonList(
                new ConnectionSpec.Builder(ConnectionSpec.MODERN_TLS).tlsVersions(TlsVersion.TLS_1_2).build()));
            OkHttpClient client=builder.build();
            Request request=new Request.Builder().url("wss://"+ip+":"+port+(modern?"/nextbox/v2":"/nextbox/v1")).build();
            socket=client.newWebSocket(request,new WebSocketListener(){
                private volatile boolean opened;
                @Override public void onOpen(WebSocket ws,Response r){
                    opened=true;
                    host.main.post(()->{
                        if(ws!=socket||stopped){ws.cancel();return;}
                        if(modern)return;
                        if(!ws.send("{\"type\":\""+(pair?"pair":"resume")+"\",\"token\":\""+secret+"\"}")){failed("offline");return;}
                        if(pair)status("approval");
                    });
                }
                @Override public void onMessage(WebSocket ws,String msg){
                    host.main.post(()->{if(ws==socket)message(qr,msg);});
                }
                @Override public void onFailure(WebSocket ws,Throwable t,Response r){
                    host.main.post(()->{
                        if(ws!=socket)return;
                        String reason=failure(t,mismatch.get());
                        if(!opened&&!compatibility&&reason.equals("tls")&&!stopped){
                            open(qr,pair,true,modern);
                        }else failed(reason);
                    });
                }
                @Override public void onClosing(WebSocket ws,int code,String reason){
                    host.main.post(()->{if(ws==socket)failed(code==1008?"denied":"offline");});
                }
            });
            host.main.postDelayed(timeout,pair?55000:20000);
        }catch(Exception e){failed("invalid");}
    }
    private void message(JSONObject qr,String text){
        try{
            if(text.length()>(v2==null?128000:2097152))throw new IllegalArgumentException();
            JSONObject msg=new JSONObject(text);
            String type=msg.getString("type");
            if(!online){
                if(v2!=null&&!challenged&&type.equals("challenge")){
                    challenged=true;
                    if(!socket.send(ConnectV2.auth(qr,msg,wantsPair).toString())){failed("offline");return;}
                    if(wantsPair)status("approval");
                    return;
                }
                if(v2!=null&&(!challenged||msg.optInt("version")!=2)){failed("invalid");return;}
                if(!type.equals("ready")){failed("denied");return;}
                String credential=msg.optString("token",wantsPair?"":qr.getString("token"));
                if(!token(credential)||wantsPair&&credential.equals(qr.optString("token","")))throw new IllegalArgumentException();
                device=msg.optString("name","PC").trim();
                if(device.length()>64||device.isEmpty())device="PC";
                JSONObject stored=new JSONObject().put("format",v2==null?"nextbox-connect-1":"nextbox-connect-2").put("host",qr.getString("host"))
                    .put("port",qr.getInt("port")).put("sha256",qr.getString("sha256")).put("name",device).put("token",credential);
                if(v2!=null)stored.put("deviceId",qr.getString("deviceId"));
                prefs().edit().putString("peer",stored.toString()).apply();
                boolean pairing=wantsPair;
                host.main.removeCallbacks(timeout);online=true;wantsPair=false;retries=0;
                if(pairing||!prefs().getBoolean("phone",false))select(true,pairing);
                status("online");requestState();return;
            }
            if(v2!=null){
                JSONObject event=v2.receive(msg);
                if(event!=null)deliver(event);
                return;
            }
            if(type.matches("state|results|ack|error")){
                msg.remove("token");deliver(msg);
            }
        }catch(Exception e){failed("invalid");}
    }
}
