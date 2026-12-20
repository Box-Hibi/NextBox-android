package io.github.boxhibi.nyxbox;

import android.content.Context;
import android.content.SharedPreferences;
import androidx.annotation.NonNull;
import androidx.room.*;
import org.json.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Consumer;

@Database(entities={ListeningStore.Play.class},version=1,exportSchema=false)
public abstract class ListeningStore extends RoomDatabase {
    @Entity(tableName="plays",primaryKeys={"month","track"})
    public static class Play {
        @NonNull public String month="";
        @NonNull public String track="";
        @NonNull public String metadata="";
        public long seconds;
        public long last;
    }
    @Dao public interface Plays {
        @Insert(onConflict=OnConflictStrategy.IGNORE) void insert(Play row);
        @Query("UPDATE plays SET seconds=seconds+:delta, last=:now, metadata=:data WHERE month=:month AND track=:track")
        void bump(String month,String track,long delta,long now,String data);
        @Query("SELECT * FROM plays ORDER BY last DESC") List<Play> all();
        @Query("DELETE FROM plays") void clear();
    }
    abstract Plays plays();
    private static final ExecutorService worker=Executors.newSingleThreadExecutor();
    private static ListeningStore instance;
    private static boolean imported;
    private static ListeningStore open(Context context)throws Exception{
        if(instance==null)instance=Room.databaseBuilder(context,ListeningStore.class,"listening.db").build();
        if(!imported){
            var prefs=context.getSharedPreferences("session",0);
            var edit=prefs.edit();
            List<Play> records=new ArrayList<>();
            for(var entry:prefs.getAll().entrySet()){
                String k=entry.getKey();
                if(!k.matches("stats-[0-9]{4}-[0-9]{2}"))continue;
                try{
                    JSONObject old=new JSONObject((String)entry.getValue());
                    for(Iterator<String> ids=old.keys();ids.hasNext();){
                        String id=ids.next();if(id.startsWith("demo:"))continue;
                        JSONObject t=old.getJSONObject(id);
                        Play r=new Play();r.month=k.substring(6);r.track=id;r.metadata=t.toString();
                        r.seconds=t.optLong("seconds");r.last=t.optLong("last");records.add(r);
                    }
                    edit.remove(k);
                }catch(JSONException|ClassCastException malformed){/* Preserve legacy value for repair. */}
            }
            instance.runInTransaction(()->{for(Play r:records)instance.plays().insert(r);});
            // Only retire old keys after the transaction. Repeated imports ignore existing rows.
            imported=edit.commit();
        }
        return instance;
    }
    static void count(Context app,String id,String data,long now){
        worker.execute(()->{
            try{
                var db=open(app);
                Play row=new Play();row.track=id;row.metadata=data;
                row.month=new java.text.SimpleDateFormat("yyyy-MM",Locale.ROOT).format(new Date(now));
                db.runInTransaction(()->{db.plays().insert(row);db.plays().bump(row.month,id,5,now,data);});
            }catch(Exception e){android.util.Log.w("Nextbox","No se pudo registrar la escucha");}
        });
    }
    static void read(Context app,boolean clear,Consumer<JSONObject> done){
        worker.execute(()->{
            try{
                var db=open(app);
                if(clear){
                    var prefs=app.getSharedPreferences("session",0);
                    var edit=prefs.edit();
                    for(String key:prefs.getAll().keySet())if(key.startsWith("stats-"))edit.remove(key);
                    if(!edit.commit())throw new java.io.IOException();
                    db.plays().clear();
                }
                JSONObject result=new JSONObject();
                for(Play row:db.plays().all()){
                    if(!result.has(row.month))result.put(row.month,new JSONObject());
                    result.getJSONObject(row.month).put(row.track,new JSONObject(row.metadata)
                        .put("seconds",row.seconds).put("last",row.last));
                }
                done.accept(result);
            }catch(Exception e){done.accept(null);}
        });
    }
}