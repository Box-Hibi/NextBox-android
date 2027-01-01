package io.github.boxhibi.nyxbox;
import org.json.*;
import java.util.*;
public class Check {
 public static void main(String[] args)throws Exception{
  ConnectV2 pc=new ConnectV2();
  var hello=new JSONObject().put("type","challenge").put("version",2).put("challenge","c".repeat(43)).put("deviceId","a".repeat(64));
  var ctx=new JSONObject().put("deviceId","a".repeat(64)).put("ticket","t".repeat(43)).put("key",Base64.getUrlEncoder().withoutPadding().encodeToString(new byte[32])).put("transcript","test");
  var auth=ConnectV2.auth(ctx,hello,true);
  assert auth.getString("type").equals("pair")&&!ctx.has("key")&&!ctx.has("ticket");
  assert "IkazQz83v0TjelbIAf79Q-MMUvyg1J2zxkwS5VkizGk".equals(auth.getString("proof"));
  ctx.put("token","x".repeat(43));
  assert ConnectV2.auth(ctx,hello,false).getString("type").equals("resume");
  try{ ConnectV2.auth(ctx,hello.put("deviceId","f".repeat(64)),false); throw new AssertionError(); }catch(IllegalArgumentException expected){}
  var input=new JSONObject().put("id",1).put("type","search").put("query","sample");
  var command=new JSONObject(pc.command(input));
  var reply=new JSONObject().put("type","response").put("ok",true).put("id",command.getString("id")).put("version",2);
  var song=new JSONObject().put("source","youtube").put("trackId","abcdefghijk").put("title","Ejemplo");
  var results=pc.receive(reply.put("payload",new JSONObject().put("tracks",new JSONArray().put(song))));
  var key=results.getJSONArray("items").getJSONObject(0).getString("key");
  assert results.getInt("id")==1 && pc.receive(reply)==null;
  assert new JSONObject(pc.command(input.put("type","playResult").put("key",key))).getJSONObject("payload").getString("trackId").equals("abcdefghijk");
  var state=new JSONObject().put("playing",true).put("track",song).put("repeat","all").put("volume",35);
  var result=pc.receive(new JSONObject().put("version",2).put("type","event").put("event","playbackState").put("payload",state));
  assert result.getString("title").equals("Ejemplo") && result.getBoolean("repeat") && result.getInt("volume")==35;
  var row=new JSONObject().put("source","YouTube").put("id","https://music.youtube.com/watch?v=abcdefghijk").put("duration",21);
  var transfer=new JSONObject().put("type","playList").put("data",new JSONObject().put("tracks",new JSONArray().put(row)));
  assert new JSONObject(pc.command(transfer)).getJSONObject("payload").getJSONArray("tracks").getJSONObject(0).getInt("durationMs")==21000;
  for(String action:List.of("play","pause","next","previous","state","unlink","seek","repeat","volume","shuffle","saveList","enqueue")){
   var parsed=new JSONObject(pc.command(transfer.put("type",action).put("positionMs",50).put("enabled",true).put("value",4)));
   assert parsed.getString("type").equals("command") && parsed.getInt("version")==2;
  }
  var local=new JSONObject().put("id","content://private").put("source","YouTube");
  var rows=new JSONArray().put(row).put(local).put(new JSONObject(row.toString()).put("id","https://youtu.be/01234567890"));
  assert ConnectV2.selection(rows,1,true)==null;
  row.put("cover","https://lh3.googleusercontent.com/album=w512-h512");
  assert ConnectV2.album(new JSONObject().put("cover","file:///private")).isEmpty();
  var exported=ConnectV2.selection(rows,2,true);
  assert exported.getInt("index")==1&&exported.getJSONArray("tracks").length()==2&&!exported.toString().contains("private");
  var move=new JSONObject(pc.command(transfer.put("type","playList").put("data",exported).put("positionMs",4321)));
  assert move.getString("action").equals("transferPlayback");
  assert move.getJSONObject("payload").getJSONArray("tracks").getJSONObject(0).getString("cover").equals(row.getString("cover"));
  assert move.getJSONObject("payload").getInt("index")==1&&move.getJSONObject("payload").getInt("positionMs")==4321;
  assert ConnectV2.selection(rows,2,false).getJSONArray("tracks").length()==1;
  assert result.getString("trackId").equals("abcdefghijk")&&result.getInt("repeatMode")==2;
  if(args.length==1){
   var ip=java.net.InetAddress.getByName(args[0]);
   var session=ConnectV2.bootstrap(ip.getAddress(),"004217");
   assert session.has("deviceId");
   var challenge=new JSONObject().put("version",2).put("type","challenge")
      .put("challenge","c".repeat(43)).put("deviceId",session.getString("deviceId"));
   var pair=ConnectV2.auth(session,challenge,true);
   assert "pair".equals(pair.getString("type"));
   System.out.println(pair.getString("proof"));
  }else System.out.println("OK");
 }
}
