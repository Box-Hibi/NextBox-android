package io.github.boxhibi.nyxbox;

import android.graphics.Bitmap;
import android.net.Uri;
import android.util.Base64;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.*;
import java.util.concurrent.*;
import org.json.JSONObject;

/** Visible artist tiles only. Never cancel the foreground search while resolving a portrait. */
final class ArtistPortraits {
    private final MainActivity host;
    private final CoverStore images=new CoverStore();
    private final ThreadPoolExecutor workers=new ThreadPoolExecutor(2,2,15,TimeUnit.SECONDS,
        new LinkedBlockingQueue<>(48),new ThreadPoolExecutor.DiscardOldestPolicy());
    private volatile int generation;
    ArtistPortraits(MainActivity h){host=h;workers.allowCoreThreadTimeOut(true);}
    void close(){generation++;workers.shutdownNow();images.stop();}
    private static String key(String name){
        return Normalizer.normalize(name,Normalizer.Form.NFD).toLowerCase(Locale.ROOT)
            .replaceAll("\\p{M}","").replaceFirst("(?i)(?: - topic|vevo| oficial| official)$","")
            .replaceAll("[^\\p{L}\\p{N}]","");
    }
    private static boolean allowed(String url){
        if(url.length()>1500)return false;
        Uri u=Uri.parse(url);String h=u.getHost();
        return "https".equals(u.getScheme())&&u.getUserInfo()==null&&u.getPort()==-1&&h!=null
            &&h.matches("(lh[0-9]+|yt[0-9]+)\\.(googleusercontent|ggpht)\\.com|i[0-9]*\\.ytimg\\.com");
    }
    void handle(JSONObject a){
        if(a.optBoolean("stop")){generation++;workers.getQueue().clear();return;}
        String name=a.optString("name").trim(),id=key(name);
        if(id.isEmpty()||name.length()>100||name.contains("://"))return;
        int ticket=generation;
        boolean online=host.deck!=null&&host.deck.connected();
        workers.execute(()->{
            try{
                if(ticket!=generation)return;
                File dir=new File(host.getCacheDir(),"artist-portraits");
                File f=new File(dir,UUID.nameUUIDFromBytes(id.getBytes(StandardCharsets.UTF_8))+".jpg");
                byte[] bytes;
                if(f.isFile()&&f.length()>0&&f.length()<72000){
                    bytes=java.nio.file.Files.readAllBytes(f.toPath());
                }else{
                    if(!online)return;
                    String url=a.optString("cover");
                    if(!allowed(url)&&a.optBoolean("lookup")){
                        var results=Catalog.search(name,"yt","artist");
                        for(int i=0;i<results.length();i++){
                            var t=results.optJSONObject(i);
                            if(t!=null&&"artist".equals(t.optString("kind"))&&key(t.optString("title")).equals(id)&&allowed(t.optString("cover"))){
                                url=t.getString("cover");break;
                            }
                        }
                    }
                    if(ticket!=generation||!allowed(url))return;
                    Bitmap pic=images.thumbnail(Uri.parse(url));
                    if(pic==null)return;
                    var out=new ByteArrayOutputStream();
                    if(!pic.compress(Bitmap.CompressFormat.JPEG,88,out))return;
                    bytes=out.toByteArray();
                    if(dir.isDirectory()||dir.mkdirs()){
                        File[] entries=dir.listFiles();
                        if(entries!=null&&entries.length>=128)
                            Arrays.stream(entries).min(Comparator.comparingLong(File::lastModified)).ifPresent(File::delete);
                        try(FileOutputStream stream=new FileOutputStream(f)){stream.write(bytes);}
                        catch(IOException failed){f.delete();}
                    }
                }
                var result=new JSONObject().put("name",name).put("image","data:image/jpeg;base64,"+Base64.encodeToString(bytes,Base64.NO_WRAP));
                host.main.post(()->{if(ticket==generation)host.event("artistPortrait",result);});
            }catch(Exception|LinkageError ignored){}
        });
    }
}
