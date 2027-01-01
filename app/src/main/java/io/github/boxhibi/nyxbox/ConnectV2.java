package io.github.boxhibi.nyxbox;

import com.sun.jna.Library;
import com.sun.jna.Native;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONObject;

/** State is bound to a single pinned WebSocket, never exposed to the WebView. */
final class ConnectV2 {
    interface Bridge extends Library {
        int nb_pair(byte[] address, byte[] code, byte[] reply, int capacity);
    }
    static JSONObject bootstrap(byte[] address,String code)throws Exception{
        if(address.length!=4||!code.matches("[0-9]{6}"))throw new IllegalArgumentException();
        byte[] reply=new byte[2048];
        byte[] pin=code.getBytes(StandardCharsets.US_ASCII);
        try{
            int n=Native.load("nbconnect",Bridge.class).nb_pair(address,pin,reply,reply.length);
            if(n<1||n>reply.length)throw new IllegalArgumentException();
            return new JSONObject(new String(reply,0,n,StandardCharsets.UTF_8));
        }finally{
            java.util.Arrays.fill(pin,(byte)0);
            java.util.Arrays.fill(reply,(byte)0);
        }
    }
    static JSONObject auth(JSONObject context,JSONObject hello,boolean pair)throws Exception{
        String challenge=hello.getString("challenge");
        if(hello.getInt("version")!=2||!"challenge".equals(hello.getString("type"))||
           !hello.getString("deviceId").equals(context.getString("deviceId"))||
           !challenge.matches("[A-Za-z0-9_-]{43}"))throw new IllegalArgumentException();
        JSONObject msg=new JSONObject().put("version",2);
        if(!pair)return msg.put("type","resume").put("token",context.getString("token"));
        Mac mac=Mac.getInstance("HmacSHA256");
        byte[] key=Base64.getUrlDecoder().decode(context.getString("key"));
        mac.init(new SecretKeySpec(key,"HmacSHA256"));
        java.util.Arrays.fill(key,(byte)0);
        String text="client|"+context.getString("transcript")+"|"+challenge;
        String proof=Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(text.getBytes(StandardCharsets.UTF_8)));
        context.remove("key");context.remove("transcript");
        return msg.put("type","pair").put("ticket",context.remove("ticket")).put("proof",proof);
    }
    private final java.util.Map<String,JSONObject> hits=new java.util.HashMap<>();
    private long seq;
    private final java.util.Map<String,Long> ids=new java.util.LinkedHashMap<>();
    static String album(JSONObject t){
        String url=t.optString("cover","");
        if(url.length()>700||!url.matches("https://(?:lh3[.]googleusercontent[.]com|yt3[.](?:googleusercontent|ggpht)[.]com)/[^?# ]+"))return "";
        return url;
    }
    private static JSONObject row(JSONObject t)throws Exception{
        java.net.URI u=new java.net.URI(t.getString("id"));
        String host=u.getHost(),id="";
        if(!"https".equals(u.getScheme())||host==null||u.getUserInfo()!=null||u.getPort()!=-1||
            !"YouTube".equals(t.optString("source")))throw new IllegalArgumentException();
        if(host.equals("youtu.be"))id=u.getPath().substring(1);
        else if((host.equals("youtube.com")||host.endsWith(".youtube.com"))&&"/watch".equals(u.getPath()))
            for(String item:u.getQuery().split("&"))if(item.startsWith("v="))id=item.substring(2);
        if(!id.matches("[a-zA-Z0-9_-]{11}"))throw new IllegalArgumentException();
        return new JSONObject().put("source","youtube").put("trackId",id).put("cover",album(t)).put("title",t.optString("title"))
            .put("artist",t.optString("artist")).put("durationMs",Math.round(t.optDouble("duration",0)*1000));
    }
    // Only send public IDs and bounded metadata. Local file paths never leave this phone.
    static JSONObject selection(JSONArray rows,int selected,boolean modern)throws Exception{
        if(selected<0||selected>=rows.length())return null;
        int first=modern?Math.max(0,selected-60):selected;
        JSONArray out=new JSONArray();
        int index=-1;
        for(int i=first;i<rows.length()&&out.length()<200;i++){
            JSONObject t=rows.optJSONObject(i);
            if(t==null||!"YouTube".equals(t.optString("source")))continue;
            String id=t.optString("id");
            if(id.length()>1500)continue;
            JSONObject r;
            try{r=row(t);}catch(Exception unsupported){continue;}
            String title=t.optString("title","").replaceAll("[\\p{Cntrl}]"," ").trim();
            String artist=t.optString("artist","").replaceAll("[\\p{Cntrl}]"," ").trim();
            if(title.isEmpty())title="Nextbox";
            if(i==selected)index=out.length();
            out.put(new JSONObject().put("kind","song").put("source","YouTube")
                .put("id","https://www.youtube.com/watch?v="+r.getString("trackId"))
                .put("cover",album(t)).put("title",title.substring(0,Math.min(title.length(),160)))
                .put("artist",artist.substring(0,Math.min(artist.length(),120)))
                .put("duration",Math.max(0,Math.min(86400,t.optLong("duration")))));
        }
        if(index<0)return null;
        return new JSONObject().put("format","nyx-playlist-1").put("name","Nextbox Android")
            .put("index",index).put("tracks",out);
    }
    String command(JSONObject m)throws Exception{
        String action=m.getString("type");
        JSONObject p=new JSONObject();
        switch(action){
            case "state" -> action="getPlaybackState";
            case "volume" -> {action="setVolume";p.put("volume",m.getInt("value"));}
            case "seek" -> p.put("positionMs",m.getLong("positionMs"));
            case "shuffle" -> {action="setShuffle";p.put("enabled",m.getBoolean("enabled"));}
            case "repeat" -> {action="setRepeat";p.put("mode",m.getBoolean("enabled")?"all":"off");}
            case "search" -> p.put("query",m.getString("query"));
            case "playResult" -> {
                action="play";p=hits.get(m.getString("key"));if(p==null)throw new IllegalArgumentException();
            }
            case "playList","enqueue","saveList" -> {
                action=action.equals("playList")?"playPlaylist":action.equals("enqueue")?"addToQueue":"savePlaylist";
                JSONObject d=m.getJSONObject("data");
                JSONArray tracks=d.getJSONArray("tracks"),out=new JSONArray();
                for(int i=0;i<tracks.length();i++)out.put(row(tracks.getJSONObject(i)));
                if(action.equals("playPlaylist")){
                    p.put("index",d.optInt("index"));
                    if(m.optLong("positionMs")>0){
                        action="transferPlayback";p.put("positionMs",Math.min(86400000,m.optLong("positionMs")));
                    }
                }
                p.put("name",d.optString("name","Android")).put("tracks",out);
            }
            case "unlink","previous","next","play","pause" -> {}
            default -> throw new IllegalArgumentException();
        }
        String key=Long.toString(++seq);
        if(ids.size()>=128)ids.remove(ids.keySet().iterator().next());
        ids.put(key,m.optLong("id",0));
        return new JSONObject().put("version",2).put("type","command").put("id",key)
            .put("action",action).put("payload",p).toString();
    }
    JSONObject receive(JSONObject m)throws Exception{
        if(m.optInt("version")!=2)throw new IllegalArgumentException();
        String type=m.optString("type");
        long id=0;
        if(type.equals("response")){
            Long tag=ids.remove(m.getString("id"));if(tag==null)return null;
            id=tag;
            if(!m.optBoolean("ok"))return new JSONObject().put("type","error").put("id",id);
        }else if(!type.equals("event")||!"playbackState".equals(m.optString("event")))return null;
        JSONObject p=m.optJSONObject("payload");
        if(p!=null&&p.has("playing")){
            JSONObject t=p.optJSONObject("track");
            return new JSONObject().put("type","state").put("title",t==null?"":t.optString("title"))
                .put("artist",t==null?"":t.optString("artist")).put("cover",t==null?"":t.optString("cover",""))
                .put("playing",p.optBoolean("playing")).put("positionMs",p.optLong("positionMs"))
                .put("durationMs",p.optLong("durationMs")).put("volume",p.optInt("volume"))
                .put("repeat",!"off".equals(p.optString("repeat","off"))).put("shuffle",p.optBoolean("shuffle"))
                 .put("trackId",t==null?"":t.optString("trackId","")).put("source",t==null?"":t.optString("source",""))
                .put("repeatMode",switch(p.optString("repeat")){case "one"->1;case "all"->2;default->0;})
                .put("index",p.optInt("index",-1)).put("loading",p.optBoolean("loading"))
                .put("playbackError",p.optBoolean("playbackError")).put("queue",p.optJSONArray("queue"));
        }
        if(p!=null&&p.has("tracks")){
            JSONArray rows=p.getJSONArray("tracks"),items=new JSONArray();hits.clear();
            for(int i=0;i<Math.min(rows.length(),40);i++){
                JSONObject t=rows.getJSONObject(i);
                String key=id+"-"+i;hits.put(key,t);
                items.put(new JSONObject().put("key",key).put("title",t.optString("title")).put("artist",t.optString("artist")));
            }
            return new JSONObject().put("type","results").put("id",id).put("items",items);
        }
        return new JSONObject().put("type","ack").put("id",id);
    }
}
