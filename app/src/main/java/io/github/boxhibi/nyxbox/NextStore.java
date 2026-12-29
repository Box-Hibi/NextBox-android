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
    private final DiscordPresence presence=new DiscordPresence();
    private int epoch;
    private boolean openStore;
    NextStore(MainActivity h){host=h;}
    private SharedPreferences prefs(){return host.getSharedPreferences("next-store-v1",0);}
    private String session(){return prefs().getString("session","");}
    private static String hex(byte[] data){
        return String.format(java.util.Locale.ROOT,"%064x",new java.math.BigInteger(1,data));
    }
    private boolean linked(){return !origin.isEmpty()&&origin.equals(prefs().getString("origin",""))&&!session().isEmpty()&&prefs().getLong("expires",0)>System.currentTimeMillis();}
    private boolean enabled(){return linked()&&prefs().getBoolean("presence",false)&&presence.available();}
    void status(){status(null,null);}
    private void status(String error,JSONArray items){
        try{
            if(!enabled())presence.clear();
            JSONObject o=new JSONObject().put("linked",linked()).put("configured",!origin.isEmpty()).put("error",error)
                .put("username",linked()?prefs().getString("name",""):"").put("rpc",presence.available()).put("presence",enabled());
            if(linked()&&items!=null)o.put("items",items);
            if(openStore&&host.ready&&linked()){o.put("openStore",true);openStore=false;}
            host.event("store",o);
        }catch(Exception ignored){}
    }
    void destroy(){epoch++;presence.clear();}
    boolean accept(Uri uri){
        if(uri==null||!"nextbox".equals(uri.getScheme())||!"store".equals(uri.getAuthority())||!"/complete".equals(uri.getPath()))return false;
        String ticket=uri.getQueryParameter("ticket"),key=prefs().getString("proof","");
        if(origin.isEmpty()||ticket==null||!ticket.matches("[0-9a-f]{64}")||key.isEmpty()||prefs().getLong("until",0)<System.currentTimeMillis())return true;
        prefs().edit().remove("proof").apply();
        request("/session",ticket,key,null);
        return true;
    }
    void command(JSONObject a)throws Exception{
        String op=a.optString("op");
        if(op.equals("clear")){presence.clear();return;}
        if(op.equals("activity")){if(enabled())presence.update(a);else presence.clear();return;}
        if(origin.isEmpty()){
            status(op.equals("login")?"La vinculación aún no está habilitada en esta beta.":null,null);return;
        }
        if(op.equals("login")){
            byte[] bytes=new byte[32];new SecureRandom().nextBytes(bytes);
            String key=hex(bytes);
            prefs().edit().putString("proof",key).putLong("until",System.currentTimeMillis()+390000).apply();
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
            case "presence" -> {prefs().edit().putBoolean("presence",a.optBoolean("enabled")&&presence.available()).apply();status();}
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
                    host.main.post(()->{if(ticket!=epoch)return;if(verifier.isEmpty())prefs().edit().clear().apply();status("Vuelve a vincular Discord.",null);});return;
                }
                if(code!=200)throw new java.io.IOException();
                JSONObject data=new JSONObject(Catalog.text(c.getInputStream(),500000));
                host.main.post(()->{
                    if(ticket!=epoch)return;
                    try{
                        if(path.equals("/session")){
                            String token=data.getString("session");if(!token.matches("[0-9a-f]{64}"))throw new JSONException("session");
                            prefs().edit().putString("session",token).putString("origin",origin).putBoolean("presence",false)
                                .putLong("expires",System.currentTimeMillis()+2591900000L).putString("name",data.getString("username")).apply();
                            openStore=true;status();host.event("toast","Discord vinculado");
                        }else if(id!=null&&linked()){
                            host.event("store",new JSONObject().put("type","pack").put("id",id).put("pack",data));
                        }else status(null,data.getJSONArray("items"));
                    }catch(Exception e){status("Respuesta de tienda no válida.",null);}
                });
            }catch(Exception e){
                host.main.post(()->{if(ticket==epoch)status(path.equals("/unlink")?"Cuenta eliminada del teléfono. No se pudo cerrar la sesión remota.":"No se pudo conectar con la tienda. Intenta de nuevo.",null);});
            }finally{if(c!=null)c.disconnect();}
        });
    }
}
