package io.github.boxhibi.nyxbox;

import android.content.Context;
import java.io.File;
import java.util.regex.Pattern;
import org.json.JSONObject;

/** Only the app-owned audio vault, pictures and library files. Never walk document provider URIs. */
final class StorageReport {
    private static final Pattern PARTIAL=Pattern.compile("cached-[0-9]+\\.tmp|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\\.(?:part(?:\\.meta)?|jpg\\.tmp)");
    static long bytes(File dir){
        File[] children=dir.listFiles();
        long total=0;
        if(children!=null)for(File f:children)if(f.isFile())total+=f.length();
        return total;
    }
    static long dbBytes(Context c,String name){
        File db=c.getDatabasePath(name);
        return db.length()+new File(db+"-wal").length()+new File(db+"-shm").length();
    }
    static long clean(File root){
        long freed=0;
        File[] files=root.listFiles();
        if(files!=null)for(File file:files){
            if(!PARTIAL.matcher(file.getName()).matches()||!file.isFile())continue;
            long n=file.length();
            if(file.delete())freed+=n;
        }
        return freed;
    }
    static JSONObject read(Deck deck)throws Exception{
        File root=deck.vault.root;
        File[] files=root.listFiles();
        if(files==null)throw new java.io.IOException();
        long downloads=0,covers=0,partials=0;
        int count=0;
        for(File file:files){
            String name=file.getName();
            if(!file.isFile())continue;
            if(name.endsWith(".audio")){downloads+=file.length();count++;}
            else if(name.endsWith(".jpg"))covers+=file.length();
            else if(PARTIAL.matcher(name).matches())partials+=file.length();
        }
        return new JSONObject().put("downloads",downloads).put("count",count)
            .put("cache",deck.disk.used()).put("limit",deck.disk.limit())
            .put("art",covers+bytes(new File(deck.getFilesDir(),"pictures")))
            .put("database",dbBytes(deck,"profile.db")+dbBytes(deck,"listening.db")+dbBytes(deck,"playback.db"))
            .put("partial",partials).put("free",root.getUsableSpace());
    }
}
