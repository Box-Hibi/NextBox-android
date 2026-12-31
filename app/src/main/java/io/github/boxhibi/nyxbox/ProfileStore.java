package io.github.boxhibi.nyxbox;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.room.*;
import org.json.*;
import java.util.*;

/** Private, versioned sections. The WebView bridge calls these methods off the UI thread.
 * Keep individual SQLite rows small, even when a playlist or lyrics outgrows a cursor window. */
@Database(entities=ProfileStore.Piece.class,version=1,exportSchema=false)
public abstract class ProfileStore extends RoomDatabase {
    static final int CHARS=64000;
    private static final String VERSION="@revision";
    @Entity(tableName="sections",primaryKeys={"name","part"})
    public static class Piece {
        @NonNull public String name="";
        public int part;
        @NonNull public String data="";
    }
    @Dao public interface Sections {
        @Query("SELECT * FROM sections ORDER BY name,part") List<Piece> all();
        @Query("SELECT * FROM sections WHERE name IN ('preferred','followed','history','skips','finished','artistMix','discovery','hiddenTracks','hideClips') ORDER BY name,part") List<Piece> taste();
        @Query("SELECT data FROM sections WHERE name='@revision' AND part=0") String version();
        @Query("SELECT * FROM sections WHERE name='lists' ORDER BY part") List<Piece> playlists();
        @Query("DELETE FROM sections WHERE name=:name") void drop(String name);
        @Insert void insert(Piece piece);
    }
    abstract Sections sections();
    private static ProfileStore instance;
    static synchronized ProfileStore open(Context c){
        if(instance==null)instance=Room.databaseBuilder(c.getApplicationContext(),ProfileStore.class,"profile.db").build();
        return instance;
    }
    private void write(String name,String data){
        sections().drop(name);
        if(data==null)return;
        int part=0;
        for(int i=0;i<data.length();){
            int end=Math.min(data.length(),i+CHARS);
            if(end<data.length()&&Character.isHighSurrogate(data.charAt(end-1)))end--;
            Piece piece=new Piece();
            piece.name=name;piece.part=part++;piece.data=data.substring(i,end);
            sections().insert(piece);i=end;
        }
    }
    JSONObject taste()throws JSONException{
        Map<String,StringBuilder> fields=new HashMap<>();
        for(Piece piece:sections().taste())fields.computeIfAbsent(piece.name,k->new StringBuilder()).append(piece.data);
        JSONObject result=new JSONObject();
        for(var entry:fields.entrySet())result.put(entry.getKey(),new JSONTokener(entry.getValue().toString()).nextValue());
        return result;
    }
    JSONArray playlists()throws JSONException{
        StringBuilder data=new StringBuilder();
        for(Piece piece:sections().playlists())data.append(piece.data);
        return data.length()==0?new JSONArray():new JSONArray(data.toString());
    }
    String snapshot(){
        return runInTransaction(()->{
            JSONObject fields=new JSONObject();
            String key=null;StringBuilder body=new StringBuilder();int index=0;
            for(Piece piece:sections().all()){
                if(piece.name.equals(VERSION))continue;
                if(!piece.name.equals(key)){
                    if(key!=null)fields.put(key,body.toString());
                    key=piece.name;body.setLength(0);index=0;
                }
                if(piece.part!=index++)throw new IllegalStateException("Incomplete section");
                body.append(piece.data);
            }
            if(key!=null)fields.put(key,body.toString());
            String revision=sections().version();
            if((revision==null)!=(fields.length()==0))throw new IllegalStateException("Incomplete profile");
            return new JSONObject().put("version",revision==null?0:Long.parseLong(revision)).put("values",fields).toString();
        });
    }
    long update(long expected,String changes)throws JSONException{
        JSONObject patch=new JSONObject(changes);
        return runInTransaction(()->{
            String revision=sections().version();
            long current=revision==null?0:Long.parseLong(revision);
            if(expected!=current)return -1L;
            if(patch.length()==0)return current;
            for(Iterator<String> it=patch.keys();it.hasNext();){
                String name=it.next();
                if(!name.matches("[A-Za-z][A-Za-z0-9_]{0,79}"))throw new IllegalArgumentException();
                String field=patch.isNull(name)?null:patch.getString(name);
                if(field!=null&&field.isEmpty())throw new IllegalArgumentException();
                write(name,field);
            }
            write(VERSION,Long.toString(current+1));
            return current+1;
        });
    }
}
