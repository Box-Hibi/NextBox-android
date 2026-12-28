package io.github.boxhibi.nyxbox;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.room.*;
import org.json.*;
import java.util.*;
import java.util.concurrent.*;

/** Separate from the WebView profile. Queue rows preserve position and repeated tracks. */
@Database(entities=PlaybackStore.Row.class,version=1,exportSchema=false)
public abstract class PlaybackStore extends RoomDatabase {
    @Entity(tableName="media_rows",primaryKeys={"bucket","keyId"})
    public static class Row {
        @NonNull public String bucket="";
        @NonNull public String keyId="";
        @NonNull public String body="";
        public int ordinal;
    }
    @Dao public interface Rows {
        @Query("SELECT * FROM media_rows WHERE bucket=:bucket ORDER BY ordinal,keyId") List<Row> list(String bucket);
        @Query("DELETE FROM media_rows WHERE bucket=:bucket") void clear(String bucket);
        @Query("DELETE FROM media_rows WHERE bucket='vault' AND keyId=:id") void forget(String id);
        @Query("SELECT body FROM media_rows WHERE bucket='vault' AND keyId=:id LIMIT 1") String localTrack(String id);
        @Query("SELECT EXISTS(SELECT 1 FROM media_rows WHERE bucket=:bucket AND keyId=:id)") boolean has(String bucket,String id);
        @Query("SELECT COALESCE(MAX(ordinal),0) FROM media_rows WHERE bucket='signals' OR (bucket='flags' AND keyId='serial')") int serial();
        @Query("DELETE FROM media_rows WHERE bucket='signals' AND ordinal<=:through") void acknowledge(int through);
        @Query("DELETE FROM media_rows WHERE bucket='signals' AND keyId IN (SELECT keyId FROM media_rows WHERE bucket='signals' AND keyId LIKE :prefix ORDER BY ordinal DESC LIMIT -1 OFFSET 100)")
        void trimSignals(String prefix);
        @Insert(onConflict=OnConflictStrategy.REPLACE) void put(Row row);
    }
    abstract Rows rows();
    static final ExecutorService worker=Executors.newSingleThreadExecutor();
    private static PlaybackStore instance;
    private static boolean ready;
    static synchronized PlaybackStore open(Context c){
        if(instance==null)instance=Room.databaseBuilder(c.getApplicationContext(),PlaybackStore.class,"playback.db").build();
        if(!ready){
            instance.migrate(c);
            ready=true;
        }
        return instance;
    }
    static Row row(String bucket,String id,int ordinal,String body){
        Row r=new Row();r.bucket=bucket;r.keyId=id;r.ordinal=ordinal;r.body=body;return r;
    }
    void putTrack(String id,String json){rows().put(row("vault",id,0,json));}
    private void migrate(Context c){
        if(rows().has("flags","beta7"))return;
        var session=c.getSharedPreferences("session",0);
        var vault=c.getSharedPreferences("vault",0);
        var retire=vault.edit();
        var old=session.edit();
        runInTransaction(()->{
            for(var entry:vault.getAll().entrySet()){
                if(!(entry.getValue() instanceof String json))continue;
                try{
                    if(!entry.getKey().equals(new JSONObject(json).getString("id")))continue;
                    putTrack(entry.getKey(),json);
                    retire.remove(entry.getKey());
                }catch(JSONException ignored){}
            }
            for(String name:new String[]{"queue","downloads"}){
                String raw=session.getString(name,"[]");
                try{
                    JSONArray a=new JSONArray(raw);
                    List<String> data=new ArrayList<>();
                    for(int i=0;i<a.length();i++){
                        JSONObject song=a.getJSONObject(i);
                        if(song.getString("id").isEmpty())throw new JSONException("Missing track");
                        data.add(song.toString());
                    }
                    replaceRows(name,data);
                    if(!read(name).toString().equals(a.toString()))throw new IllegalStateException("Migration mismatch");
                    old.remove(name);
                }catch(JSONException ignored){/* Preserve unrecognised legacy input. */}
            }
            rows().put(row("flags","beta7",0,"1"));
        });
        // A failed transaction leaves the old preferences intact.
        retire.commit();old.commit();
    }
    JSONArray read(String name)throws JSONException{
        JSONArray result=new JSONArray();
        for(Row row:rows().list(name))result.put(new JSONObject(row.body));
        return result;
    }
    // A position can supersede a position, never a track start. The profile keeps
    // 100 distinct recent tracks and markers. Numeric legacy keys remain readable.
    void signal(String data)throws JSONException{
        JSONObject event=new JSONObject(data);
        String id=event.getString("id");
        boolean start=event.has("track"),score=event.has("skip")||event.has("finished");
        String kind=start?"start:":score?"score:":"mark:";
        runInTransaction(()->{
            int next=rows().serial()+1;
            rows().put(row("flags","serial",next,"1"));
            rows().put(row("signals",kind+(score&&!start?Integer.toString(next):id),next,data));
            rows().trimSignals(kind+"%");
        });
    }
    JSONArray signals()throws JSONException{
        var result=new JSONArray();
        for(Row r:rows().list("signals"))result.put(new JSONObject(r.body).put("serial",r.ordinal));
        return result;
    }
    private void replaceRows(String name,List<String> data){
        rows().clear(name);
        for(int i=0;i<data.size();i++)rows().put(row(name,Integer.toString(i),i,data.get(i)));
    }
    // Store the permutation separately so tracks, including intentional duplicates,
    // keep their original indexes. Old queue rows remain readable without migration.
    int[] readOrder(int size){
        List<Row> saved=rows().list("queueOrder");
        if(saved.size()!=1||size==0)return new int[0];
        try{
            JSONArray order=new JSONArray(saved.get(0).body);
            if(order.length()!=size)return new int[0];
            boolean[] seen=new boolean[size];
            int[] result=new int[size];
            for(int i=0;i<size;i++){
                int n=order.getInt(i);
                if(n<0||n>=size||seen[n])return new int[0];
                seen[n]=true;result[i]=n;
            }
            return result;
        }catch(JSONException invalid){return new int[0];}
    }
    void saveQueue(List<String> data,int[] order,int index,long position){
        runInTransaction(()->{
            replace("queue",data,order);
            saveCursor(index,position);
        });
    }
    void saveCursor(int index,long position){
        rows().put(row("queueCursor","resume",index,Long.toString(position)));
    }
    void replace(String name,List<String> data){replace(name,data,new int[0]);}
    void replace(String name,List<String> data,int[] order){
        runInTransaction(()->{
            replaceRows(name,data);
            if("queue".equals(name)){
                rows().clear("queueOrder");
                if(order.length>0&&order.length==data.size()){
                    JSONArray encoded=new JSONArray();
                    for(int pos:order)encoded.put(pos);
                    rows().put(row("queueOrder","shuffle",0,encoded.toString()));
                }
            }
        });
    }
}
