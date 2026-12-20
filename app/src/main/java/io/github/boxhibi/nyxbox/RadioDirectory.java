package io.github.boxhibi.nyxbox;

import android.content.Context;
import android.util.JsonReader;
import java.io.*;
import java.net.*;
import java.nio.file.*;

final class RadioDirectory {
    private static File catalog(Context app){return new File(app.getFilesDir(),"world-v1.json");}
    static InputStream open(Context app)throws IOException{
        try{return new FileInputStream(catalog(app));}
        catch(FileNotFoundException absent){return app.getAssets().open("catalog.json");}
    }
    private static void validate(File file)throws IOException{
        try(JsonReader json=new JsonReader(new InputStreamReader(new FileInputStream(file),"UTF-8"))){
            int places=0,tracks=0,max=-1;
            json.beginObject();
            while(json.hasNext()){
                String key=json.nextName();
                if(!key.equals("places")&&!key.equals("tracks")){json.skipValue();continue;}
                json.beginArray();
                while(json.hasNext()){
                    json.beginArray();
                    if(key.equals("places")){
                        if(!json.nextString().matches("[A-Z]{2}"))throw new IOException();
                        json.skipValue();
                        if(Math.abs(json.nextDouble())>90||Math.abs(json.nextDouble())>180)throw new IOException();
                        places++;
                    }else{
                        int i=json.nextInt();if(i<0)throw new IOException();max=Math.max(max,i);
                        json.nextString();json.skipValue();json.nextString();tracks++;
                    }
                    while(json.hasNext())json.skipValue();
                    json.endArray();
                }
                json.endArray();
            }
            json.endObject();
            if(places<100||max>=places||tracks<5000||tracks>150000||json.peek()!=android.util.JsonToken.END_DOCUMENT)throw new IOException();
        }
    }
    static synchronized String update(Context app){
        File temp=new File(app.getFilesDir(),"world-download.tmp");
        HttpURLConnection c=null;
        try{
            var prefs=app.getSharedPreferences("directory",0);
            c=(HttpURLConnection)new URL("https://raw.githubusercontent.com/Box-Hibi/NyxBox/nextbox-beta/radio/catalog.json").openConnection();
            c.setInstanceFollowRedirects(false);c.setConnectTimeout(8000);c.setReadTimeout(16000);
            String tag=prefs.getString("etag","");
            if(!tag.isEmpty()&&catalog(app).exists())c.setRequestProperty("If-None-Match",tag);
            if(c.getResponseCode()==304)return "El directorio ya está actualizado.";
            if(c.getResponseCode()!=200)throw new IOException();
            try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(temp)){
                byte[] buf=new byte[65536];int n,sum=0;
                while((n=in.read(buf))!=-1){
                    if(Thread.currentThread().isInterrupted()||(sum+=n)>24000000)throw new IOException();
                    out.write(buf,0,n);
                }
            }
            validate(temp);
            Files.move(temp.toPath(),catalog(app).toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
            prefs.edit().putString("etag",c.getHeaderField("ETag")).apply();
            return "Catálogo guardado. Vuelve a abrir el mapa para usarlo.";
        }catch(Exception failure){return "No se pudo actualizar. Conservamos el catálogo anterior.";}
        finally{temp.delete();if(c!=null)c.disconnect();}
    }
}