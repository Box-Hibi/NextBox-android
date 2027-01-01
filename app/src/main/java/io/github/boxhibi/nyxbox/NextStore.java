package io.github.boxhibi.nyxbox;

import android.content.*;
import android.net.Uri;
import java.net.*;
import java.security.*;
import java.nio.charset.StandardCharsets;
import org.json.*;

/** OAuth and store tokens never enter the WebView, profile backup or exported themes. */
final class NextStore {
    private final MainActivity host;
    private final String origin=BuildConfig.STORE_ORIGIN;
    private boolean supported(){return host.deck!=null&&host.deck.activityShare.available();}
    private int epoch;
    private boolean openStore,profileLogin,exchanging;
    NextStore(MainActivity h){host=h;}
    private SharedPreferences prefs(){return host.getSharedPreferences("next-store-v1",0);}
    private String session(){return prefs().getString("session","");}
    private static String hex(byte[] data){
        return String.format(java.util.Locale.ROOT,"%064x",new java.math.BigInteger(1,data));
    }
    private boolean linked(){return !origin.isEmpty()&&origin.equals(prefs().getString("origin",""))&&!session().isEmpty()&&prefs().getLong("expires",0)>System.currentTimeMillis();}
    private boolean enabled(){return linked()&&prefs().getBoolean("presence",false)&&supported();}
    void status(){status(null,null);}
    private void status(String error,JSONArray items){
        try{
            if(host.deck!=null)host.deck.activityShare.configure(host,enabled(),prefs().getLong("expires",0));
            JSONObject o=new JSONObject().put("appCode",BuildConfig.VERSION_CODE).put("linked",linked()).put("configured",!origin.isEmpty()).put("error",error)
                .put("username",linked()?prefs().getString("name",""):"").put("rpc",supported()).put("presence",enabled());
            if(linked()){
                o.put("displayName",prefs().getString("displayName","")).put("avatarUrl",prefs().getString("avatarUrl",""));
                if(items!=null)o.put("items",items);
                if(host.ready&&profileLogin){o.put("profileLogin",true);profileLogin=false;}
            }
            if(openStore&&host.ready&&linked()){o.put("openStore",true);openStore=false;}
            host.event("store",o);
        }catch(Exception ignored){}
    }
    void destroy(){epoch++;}
    boolean accept(Uri uri){
        if(uri==null||!"nextbox".equals(uri.getScheme())||!"store".equals(uri.getAuthority())||!"/complete".equals(uri.getPath()))return false;
        String ticket=uri.getQueryParameter("ticket"),key=prefs().getString("proof","");
        if(origin.isEmpty()||ticket==null||!ticket.matches("[0-9a-f]{64}")||key.isEmpty()||prefs().getLong("until",0)<System.currentTimeMillis())return true;
        prefs().edit().remove("proof").apply();
        exchanging=true;request("/session",ticket,key,null);
        return true;
    }
    void command(JSONObject a)throws Exception{
        String op=a.optString("op");
        if(origin.isEmpty()){
            status(op.equals("login")?"La vinculación aún no está habilitada en esta beta.":null,null);return;
        }
        if(exchanging)return;
        if(op.equals("login")){
            if(linked()){status();return;}
            byte[] bytes=new byte[32];new SecureRandom().nextBytes(bytes);
            String key=hex(bytes);
            prefs().edit().putBoolean("fromProfile",a.optBoolean("profile")).putString("proof",key).putLong("until",System.currentTimeMillis()+390000).apply();
            String proof=hex(MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8)));
            try{host.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(origin+"/link?proof="+proof)));}
            catch(ActivityNotFoundException e){prefs().edit().remove("proof").apply();status("Abre un navegador en el teléfono para vincular Discord.",null);}
            return;
        }
        if(!linked()){status();return;}
        switch(op){
            case "catalog" -> request("/catalog",session(),"",null);
            case "install" -> {
                String id=a.optString("id");
                if(id.matches("[a-z0-9_-]{1,40}"))request("/package/"+id,session(),"",id);
            }
            case "unlink" -> {
                String token=session();prefs().edit().clear().apply();status();request("/unlink",token,"",null);
            }
            case "presence" -> {prefs().edit().putBoolean("presence",a.optBoolean("enabled")&&supported()).apply();status();}
        }
    }
    private void request(String path,String bearer,String verifier,String id){
        int ticket=++epoch;
        host.io.execute(()->{
            HttpURLConnection c=null;
            try{
                c=(HttpURLConnection)new URL(origin+path).openConnection();
                c.setInstanceFollowRedirects(false);c.setUseCaches(false);c.setConnectTimeout(12000);c.setReadTimeout(65000);
                c.setRequestProperty("Authorization","Bearer "+bearer);
                if(!verifier.isEmpty())c.setRequestProperty("X-Nextbox-Verifier",verifier);
                if(path.equals("/session")||path.equals("/unlink"))c.setRequestMethod("POST");
                int code=c.getResponseCode();
                if(path.equals("/unlink")){
                    if(code==200||code==401)return;
                    throw new java.io.IOException();
                }
                if(code==401){
                    host.main.post(()->{if(ticket!=epoch)return;exchanging=false;if(verifier.isEmpty())prefs().edit().clear().apply();status("Vuelve a vincular Discord.",null);});return;
                }
                if(code!=200)throw new java.io.IOException();
                JSONObject data=new JSONObject(Catalog.text(c.getInputStream(),500000));
                host.main.post(()->{
                    if(ticket!=epoch)return;
                    exchanging=false;
                    try{
                        if(path.equals("/session")){
                            String token=data.getString("session");if(!token.matches("[0-9a-f]{64}"))throw new JSONException("session");
                            profileLogin=prefs().getBoolean("fromProfile",false);
                            prefs().edit().remove("fromProfile").putString("session",token)
                                .putString("displayName",data.optString("displayName",data.getString("username")))
                                .putString("avatarUrl",data.optString("avatarUrl","")).putString("origin",origin).putBoolean("presence",false)
                                .putLong("expires",System.currentTimeMillis()+2591900000L).putString("name",data.getString("username")).apply();
                            openStore=!profileLogin;status();host.event("toast","Discord vinculado");
                        }else if(id!=null&&linked()){
                            host.event("store",new JSONObject().put("type","pack").put("id",id).put("pack",data));
                        }else{
                            if(data.has("avatarUrl"))prefs().edit().putString("avatarUrl",data.optString("avatarUrl",""))
                                .putString("displayName",data.optString("displayName",prefs().getString("name",""))).apply();
                            status(null,data.getJSONArray("items"));
                        }
                    }catch(Exception e){status("Respuesta de tienda no válida.",null);}
                });
            }catch(Exception e){
                host.main.post(()->{if(ticket==epoch){exchanging=false;status(path.equals("/unlink")?"Cuenta eliminada del teléfono. No se pudo cerrar la sesión remota.":"No se pudo conectar con la tienda. Intenta de nuevo.",null);}});
            }finally{if(c!=null)c.disconnect();}
        });
    }
}
