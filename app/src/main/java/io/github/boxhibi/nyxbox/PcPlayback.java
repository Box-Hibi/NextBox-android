package io.github.boxhibi.nyxbox;

import org.json.JSONArray;
import org.json.JSONObject;

/** Presentation state only. Never insert Windows items into the Android player or its saved queue. */
final class PcPlayback {
    JSONObject now=new JSONObject();
    JSONArray queue=new JSONArray();
    private int index;
    private String signature="";
    private boolean dirty=true;
    private final ConnectClient client;
    PcPlayback(ConnectClient c){client=c;}
    boolean connected(){return client.online;}
    String name(){return client.device;}
    boolean playing(){return connected()&&now.optBoolean("playing");}
    int repeat(){return now.optInt("repeatMode",now.optBoolean("repeat")?2:0);}
    int volume(){return Math.max(0,Math.min(100,now.optInt("volume")));}
    long position(){return Math.max(0,now.optLong("positionMs"));}
    long duration(){return Math.max(0,now.optLong("durationMs"));}
    JSONObject current(){var t=queue.optJSONObject(index);return t==null?new JSONObject():t;}
    static JSONObject song(JSONObject t,int i)throws Exception{
        String key=t.optString("trackId","");
        String art=t.optString("cover","");
        if(key.isEmpty()&&art.matches("https://i[.]ytimg[.]com/vi/[a-zA-Z0-9_-]{11}/.*"))key=art.split("/")[4];
        boolean publicId=key.matches("[a-zA-Z0-9_-]{11}")&&"youtube".equals(t.optString("source","youtube"));
        String album=ConnectV2.album(t);
        return new JSONObject().put("kind","song").put("title",t.optString("title",""))
            .put("artist",t.optString("artist","")).put("duration",Math.max(0,t.optLong("durationMs"))/1000)
            .put("source",publicId?"YouTube":"PC")
            .put("id",publicId?"https://www.youtube.com/watch?v="+key:"pc:"+(key.matches("[0-9]+")?key:i+"-"+t.optString("title").hashCode()))
            .put("cover",!album.isEmpty()?album:publicId?"https://i.ytimg.com/vi/"+key+"/hqdefault.jpg":"");
    }
    void accept(JSONObject s)throws Exception{
        now=s;
        int cursor=s.optInt("index",-1);
        JSONArray list=s.optJSONArray("queue"),items=new JSONArray();
        // V1 sends only upcoming rows. V2 sends a window starting at zero.
        if(!s.optString("title").isEmpty()){
            if(list==null||cursor<0||cursor>=list.length()){
                items.put(song(s,0));
                if(cursor<0&&list!=null)for(int i=0;i<Math.min(100,list.length());i++)
                    items.put(song(list.getJSONObject(i),i+1));
                cursor=0;
            }else{
                for(int i=0;i<Math.min(100,list.length());i++)items.put(song(i==cursor?s:list.getJSONObject(i),i));
                if(cursor>=items.length()){items=new JSONArray().put(song(s,0));cursor=0;}
            }
        }
        index=Math.max(0,cursor);
        String key=items.toString();
        if(!key.equals(signature)){signature=key;dirty=true;queue=items;}
    }
    JSONObject project(JSONObject o,boolean force)throws Exception{
        o.remove("queue");o.remove("order");
        if(dirty||force){o.put("queue",queue);dirty=false;}
        return o.put("remote",true).put("device",name()).put("idx",index).put("ms",position()).put("dur",duration())
            .put("play",playing()||connected()&&now.optBoolean("loading")).put("playing",playing())
            .put("waiting",connected()&&now.optBoolean("loading")).put("offlineWait",false)
            .put("error",!connected()?"PC sin conexión":now.optBoolean("playbackError")?"Error en la PC":"")
            .put("shuffle",now.optBoolean("shuffle")).put("repeat",repeat()).put("mix",new JSONObject().put("level",volume()))
            .put("video",false).put("videoReady",false).put("onAir",false).put("flowRunning",false)
            .put("speed",1).put("format","Nextbox Connect").put("bufferMs",0).put("bufferEnd",position()).put("nativeListening",true);
    }
    void level(int n){
        try{client.control(new JSONObject().put("type","volume").put("value",Math.min(100,Math.max(0,n))));}
        catch(Exception ignored){}
    }
    boolean route(String cmd,JSONObject a)throws Exception{
        JSONObject msg=new JSONObject();
        switch(cmd){
            case "start","skip","enqueue" -> {
                boolean add=cmd.equals("enqueue");
                JSONArray rows=add?new JSONArray().put(a.getJSONObject("song")):cmd.equals("skip")?queue:a.getJSONArray("queue");
                JSONObject data=ConnectV2.selection(rows,add?0:a.optInt("i"),client.modern());
                if(data==null){client.notice("Esta pista no es compatible con la PC. Elige Este teléfono para escucharla aquí.");return true;}
                msg.put("type",add?"enqueue":"playList").put("data",data).put("positionMs",Math.max(0,a.optLong("resume")));
                if(data.getJSONArray("tracks").length()<rows.length())client.notice("Solo se enviaron pistas compatibles con la PC.");
            }
            case "toggle" -> msg.put("type",playing()||now.optBoolean("loading")?"pause":"play");
            case "prev","next" -> msg.put("type",cmd.equals("prev")?"previous":"next");
            case "seek" -> msg.put("type","seek").put("positionMs",Math.max(0,a.optLong("ms")));
            case "mix" -> {if(!a.has("level"))return false;level(a.getInt("level"));return true;}
            case "shuffle" -> msg.put("type","shuffle").put("enabled",!now.optBoolean("shuffle"));
            case "repeat" -> msg.put("type","repeat").put("enabled",repeat()==0);
            case "flowMore","relatedTail","exploreVideo" -> {return true;}
            case "video","loopClip","clip","remove","move","clear","undoRemove","speed","sleep" -> {
                client.notice("Elige Este teléfono para usar esta función.");return true;
            }
            default -> {return false;}
        }
        client.control(msg);return true;
    }
}
