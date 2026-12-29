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
    private boolean online, stopped, wantsPair;
    private int retries;
    private String status="idle", device="";
    private final Runnable retry=()->resume();
    private final Runnable timeout=()->failed("timeout");
    ConnectClient(MainActivity activity){host=activity;}
    private SharedPreferences prefs(){return host.getSharedPreferences("pc-v1",0);}
    private void status(String state){
        status=state;
        try{host.event("pc",new JSONObject().put("type","connection").put("status",state)
            .put("paired",prefs().contains("peer")).put("name",device));}catch(Exception ignored){}
    }
    private void reset(){
        host.main.removeCallbacks(retry);host.main.removeCallbacks(timeout);
        WebSocket old=socket;socket=null;online=false;
        if(old!=null)old.cancel();
    }
    void stop(){stopped=true;reset();retries=0;}
    void resume(){
        stopped=false;
        if(socket!=null){status(status);if(online)socket.send("{\"type\":\"state\"}");return;}
        String peer=prefs().getString("peer",null);
        if(peer==null){status("idle");return;}
        connect(peer,false);
    }
    void command(JSONObject a)throws Exception{
        switch(a.optString("action")){
            case "scan" -> {
                new IntentIntegrator(host).setDesiredBarcodeFormats(java.util.Collections.singletonList("QR_CODE"))
                    .setPrompt("Escanea el QR de tu PC en Nextbox Connect")
                    .setOrientationLocked(false).setBeepEnabled(false).initiateScan();
            }
            case "forget" -> {
                if(online){socket.send("{\"type\":\"unlink\"}");socket.close(1000,"unlink");socket=null;}
                prefs().edit().clear().apply();device="";reset();status("idle");
            }
            case "retry" -> {reset();retries=0;resume();}
            case "status" -> status(status);
            case "send" -> {
                JSONObject msg=a.getJSONObject("message");
                if(!msg.optString("type").matches("play|pause|previous|next|shuffle|repeat|seek|volume|search|playResult|playList|saveList|enqueue|state"))return;
                String json=msg.toString();
                if(!online||json.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>520000||!socket.send(json))
                    host.event("toast","No se pudo enviar a la PC. Comprueba la conexión.");
            }
        }
    }
    boolean scanned(int code,int result,Intent data){
        var scan=IntentIntegrator.parseActivityResult(code,result,data);
        if(scan==null)return false;
        String raw=scan.getContents();
        if(raw!=null){stopped=false;retries=0;connect(raw,true);}
        return true;
    }
    private void failed(String reason){
        reset();status(reason);
        if(!stopped&&!wantsPair&&reason.equals("offline")&&retries<4)
            host.main.postDelayed(retry,2000L<<retries++);
    }
    private static boolean token(String s){return s.matches("[a-zA-Z0-9_-]{32,128}");}
    // Trust the exact certificate photographed on the PC. OkHttp still checks its IP SAN.
    private static X509TrustManager pinned(String pin){
        return new X509TrustManager(){
            public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
            public void checkClientTrusted(X509Certificate[] chain,String auth)throws CertificateException{throw new CertificateException();}
            public void checkServerTrusted(X509Certificate[] chain,String auth)throws CertificateException{
                if(chain==null||chain.length==0)throw new CertificateException();
                chain[0].checkValidity();
                try{
                    byte[] digest=MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded());
                    String hex=String.format(java.util.Locale.ROOT,"%064x",new java.math.BigInteger(1,digest));
                    if(!hex.equals(pin))throw new CertificateException();
                }catch(java.security.NoSuchAlgorithmException e){throw new CertificateException(e);}
            }
        };
    }
    private void connect(String raw,boolean pair){
        reset();wantsPair=pair;
        try{
            if(raw.length()>1024)throw new IllegalArgumentException();
            JSONObject qr=new JSONObject(raw);
            String ip=qr.getString("host"),pin=qr.getString("sha256"),secret=qr.getString("token");
            int port=qr.getInt("port");
            if(!"nextbox-connect-1".equals(qr.getString("format"))||!token(secret)||!pin.matches("[a-f0-9]{64}")||
               port<1024||port>65535||!ip.matches("[0-9]{1,3}([.][0-9]{1,3}){3}"))throw new IllegalArgumentException();
            String[] parts=ip.split("[.]");
            byte[] bytes=new byte[4];
            for(int i=0;i<4;i++)bytes[i]=(byte)Integer.parseInt(parts[i]);
            InetAddress addr=InetAddress.getByAddress(bytes);
            if(!addr.isSiteLocalAddress()||!addr.getHostAddress().equals(ip))throw new IllegalArgumentException();
            device=pair?"":qr.optString("name");
            status("connecting");
            X509TrustManager trust=pinned(pin);
            SSLContext tls=SSLContext.getInstance("TLS");tls.init(null,new TrustManager[]{trust},null);
            OkHttpClient client=new OkHttpClient.Builder().sslSocketFactory(tls.getSocketFactory(),trust)
                .proxy(Proxy.NO_PROXY).followRedirects(false).retryOnConnectionFailure(false)
                .connectTimeout(7,TimeUnit.SECONDS).pingInterval(20,TimeUnit.SECONDS).build();
            Request request=new Request.Builder().url("wss://"+ip+":"+port+"/nextbox/v1").build();
            socket=client.newWebSocket(request,new WebSocketListener(){
                @Override public void onOpen(WebSocket ws,Response r){
                    ws.send("{\"type\":\""+(pair?"pair":"resume")+"\",\"token\":\""+secret+"\"}");
                }
                @Override public void onMessage(WebSocket ws,String msg){
                    host.main.post(()->{if(ws==socket)message(qr,msg);});
                }
                @Override public void onFailure(WebSocket ws,Throwable t,Response r){
                    host.main.post(()->{if(ws==socket)failed(t instanceof javax.net.ssl.SSLException?"certificate":"offline");});
                }
                @Override public void onClosing(WebSocket ws,int code,String reason){
                    host.main.post(()->{if(ws==socket)failed(code==1008?"denied":"offline");});
                }
            });
            host.main.postDelayed(timeout,20000);
        }catch(Exception e){failed("invalid");}
    }
    private void message(JSONObject qr,String text){
        try{
            if(text.length()>128000)throw new IllegalArgumentException();
            JSONObject msg=new JSONObject(text);
            String type=msg.getString("type");
            if(!online){
                if(!type.equals("ready")){failed("denied");return;}
                String credential=msg.optString("token",wantsPair?"":qr.getString("token"));
                if(!token(credential)||wantsPair&&credential.equals(qr.getString("token")))throw new IllegalArgumentException();
                device=msg.optString("name","PC").trim();
                if(device.length()>64||device.isEmpty())device="PC";
                JSONObject stored=new JSONObject().put("format","nextbox-connect-1").put("host",qr.getString("host"))
                    .put("port",qr.getInt("port")).put("sha256",qr.getString("sha256")).put("name",device).put("token",credential);
                prefs().edit().putString("peer",stored.toString()).apply();
                host.main.removeCallbacks(timeout);online=true;wantsPair=false;retries=0;
                status("online");socket.send("{\"type\":\"state\"}");return;
            }
            if(type.matches("state|results|ack|error")){
                msg.remove("token");host.event("pc",msg);
            }
        }catch(Exception e){failed("invalid");}
    }
}
