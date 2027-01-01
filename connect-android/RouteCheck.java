package io.github.boxhibi.nyxbox;
import org.json.JSONArray;
import org.json.JSONObject;

// JVM-only test double for the socket owner. No Android runtime or LAN needed.
final class ConnectClient {
    boolean online=true;
    String device="Escritorio";
    JSONObject sent;
    String warning;
    void control(JSONObject msg){sent=online?msg:null;}
    boolean modern(){return true;}
    void notice(String message){warning=message;}
}
public class RouteCheck {
    public static void main(String[] args)throws Exception{
        var client=new ConnectClient();
        var pc=new PcPlayback(client);
        var codec=new ConnectV2();
        var track=new JSONObject().put("source","youtube").put("trackId","abcdefghijk")
            .put("title","Prueba").put("artist","Nextbox").put("durationMs",80000);
        var snapshot=new JSONObject().put("track",track).put("playing",true).put("positionMs",4000)
            .put("queue",new JSONArray().put(track)).put("index",0).put("durationMs",80000);
        pc.accept(codec.receive(new JSONObject().put("version",2).put("type","event")
            .put("event","playbackState").put("payload",snapshot)));
        var visible=pc.project(new JSONObject().put("queue","local").put("order","local"),true);
        assert visible.getBoolean("remote")&&visible.getLong("ms")==4000&&!visible.has("order");
        assert visible.getJSONArray("queue").getJSONObject(0).getString("title").equals("Prueba");
        assert !pc.project(new JSONObject(),false).has("queue");
        var args1=new JSONObject().put("queue",pc.queue).put("i",0);
        assert pc.route("start",args1);
        assert new JSONObject(codec.command(client.sent)).getString("action").equals("playPlaylist");
        assert pc.route("toggle",args1)&&client.sent.getString("type").equals("pause");
        assert pc.route("prev",args1)&&client.sent.getString("type").equals("previous");
        assert pc.route("next",args1)&&client.sent.getString("type").equals("next");
        assert pc.route("seek",args1.put("ms",3470))&&client.sent.getLong("positionMs")==3470;
        assert pc.route("mix",args1.put("level",42))&&client.sent.getInt("value")==42;
        assert pc.route("shuffle",args1)&&client.sent.getBoolean("enabled");
        assert pc.route("repeat",args1)&&client.sent.getBoolean("enabled");
        assert pc.route("enqueue",args1.put("song",pc.current()))&&client.sent.getString("type").equals("enqueue");
        client.sent=null;
        assert pc.route("start",args1.put("queue",new JSONArray().put(new JSONObject().put("id","content://private"))));
        assert client.sent==null&&client.warning!=null;
        client.online=false;
        assert pc.route("toggle",args1)&&client.sent==null;
        assert !pc.project(new JSONObject(),false).getBoolean("play");
        System.out.println("OK Android UI, queue, playback commands and disconnected route");
    }
}
