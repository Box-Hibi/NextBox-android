package io.github.boxhibi.nyxbox;

import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import androidx.core.content.FileProvider;
import androidx.work.*;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.Arrays;
import org.json.*;

/** Updates for the APK distributed through the author's GitHub repository. */
public final class Updates extends Worker {
    private static final String PACKAGE="io.github.boxhibi.nyxbox";
    private static final String ROOT="https://github.com/"+BuildConfig.RELEASE_REPO+"/releases/download/v";
    public Updates(Context c,WorkerParameters p){super(c,p);}
    static JSONObject candidate(Context c)throws Exception{
        if(News.privateChannel()||!PACKAGE.equals(c.getPackageName()))return null;
        var r=new JSONObject(News.prefs(c).getString("feed","{}")).optJSONObject("release");
        var installed=c.getPackageManager().getPackageInfo(PACKAGE,0);
        if(r==null||r.optInt("code")<=installed.versionCode||!r.optString("version").matches("[0-9]+[.][0-9]+[.][0-9]+")||
            !r.optString("sha256").matches("[0-9a-f]{64}"))return null;
        return r;
    }
    private static boolean patch(Context c,JSONObject r)throws Exception{
        String v=c.getPackageManager().getPackageInfo(PACKAGE,0).versionName;
        return r.optBoolean("patch")&&v!=null&&r.getString("version").startsWith(v.split("-",2)[0].replaceFirst("[0-9]+$",""));
    }
    private static File file(Context c){return new File(c.getCacheDir(),"updates/Nextbox.apk");}
    static boolean ready(Context c,String key){
        return file(c).isFile()&&key.equals(News.prefs(c).getString("downloaded",""));
    }
    static void describe(Context c,JSONObject out)throws Exception{
        out.put("official",PACKAGE.equals(c.getPackageName()));
        var r=candidate(c);if(r==null)return;
        var p=News.prefs(c);
        if(r.getString("sha256").equals(p.getString("transfer","")))
            out.put("progress",p.getInt("percent",-1)).put("transferState",p.getString("transferState",""));
        out.put("update","Nextbox "+r.getString("version")).put("ready",file(c).isFile()&&
            News.prefs(c).getString("downloaded","").equals(r.getString("sha256")));
    }
    static void schedule(Context c,boolean manual)throws Exception{
        var r=candidate(c);
        if(r==null||!manual&&(!patch(c,r)||!News.prefs(c).getBoolean("patches",false)))return;
        if(file(c).isFile()&&r.getString("sha256").equals(News.prefs(c).getString("downloaded","")))return;
        var p=News.prefs(c);
        if(!manual&&r.getString("sha256").equals(p.getString("paused","")))return;
        if(manual)p.edit().putInt("percent",-1).remove("paused").putString("transfer",r.getString("sha256")).putString("transferState","queued").apply();
        var req=new OneTimeWorkRequest.Builder(Updates.class)
            .setConstraints(new Constraints.Builder().setRequiredNetworkType(manual?NetworkType.CONNECTED:NetworkType.UNMETERED)
                .setRequiresStorageNotLow(true).build())
            .setInputData(new Data.Builder().putString("target",r.getString("sha256")).putBoolean("manual",manual).build()).build();
        WorkManager.getInstance(c).enqueueUniqueWork("nextbox-update",manual?ExistingWorkPolicy.REPLACE:ExistingWorkPolicy.KEEP,req);
    }
    @SuppressWarnings("deprecation")
    static boolean valid(Context c,File f,JSONObject r)throws Exception{
        MessageDigest hash=MessageDigest.getInstance("SHA-256");
        byte[] b=new byte[65536];int n;
        try(var in=new FileInputStream(f)){while((n=in.read(b))!=-1)hash.update(b,0,n);}
        String hex=String.format(java.util.Locale.ROOT,"%064x",new java.math.BigInteger(1,hash.digest()));
        if(!hex.equals(r.getString("sha256")))return false;
        var pm=c.getPackageManager();
        boolean modern=android.os.Build.VERSION.SDK_INT>=28;
        int flags=modern?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;
        var cur=pm.getPackageInfo(PACKAGE,flags);
        var apk=pm.getPackageArchiveInfo(f.getAbsolutePath(),flags);
        if(apk==null||!PACKAGE.equals(apk.packageName)||!r.getString("version").equals(apk.versionName))return false;
        long next=modern?apk.getLongVersionCode():apk.versionCode;
        if(next!=r.getInt("code")||next<=(modern?cur.getLongVersionCode():cur.versionCode))return false;
        if(modern&&(cur.signingInfo==null||apk.signingInfo==null))return false;
        var installed=modern?cur.signingInfo.getApkContentsSigners():cur.signatures;
        var downloaded=modern?apk.signingInfo.getApkContentsSigners():apk.signatures;
        return installed!=null&&installed.length>0&&Arrays.equals(installed,downloaded);
    }
    static void disableAutomatic(Context c){
        WorkManager.getInstance(c).cancelUniqueWork("nextbox-update");
        var p=News.prefs(c);
        if(!"paused".equals(p.getString("transferState","")))p.edit().remove("transferState").apply();
    }
    static void pause(Context c)throws Exception{
        var r=candidate(c);if(r==null)return;
        News.prefs(c).edit().putString("paused",r.getString("sha256")).putString("transferState","paused").apply();
        WorkManager.getInstance(c).cancelUniqueWork("nextbox-update");
    }
    private static final Object transferLock=new Object();
    @Override public Result doWork(){
        synchronized(transferLock){return download();}
    }
    private Result download(){
        Context c=getApplicationContext();
        String key=getInputData().getString("target");
        if(key==null||!key.matches("[0-9a-f]{64}"))return Result.failure();
        File dest=file(c),part=new File(dest.getParentFile(),key+".part.apk");
        var p=News.prefs(c);
        boolean manual=getInputData().getBoolean("manual",false);
        try{
            var r=candidate(c);
            if(r==null||!r.getString("sha256").equals(getInputData().getString("target")))return Result.success();
            if(!manual&&(!patch(c,r)||!News.prefs(c).getBoolean("patches",false)))return Result.success();
            if(isStopped()||key.equals(p.getString("paused","")))return Result.success();
            p.edit().putString("transfer",key).putString("transferState","active").apply();
            String v=r.getString("version");
            dest.getParentFile().mkdirs();
            File[] stale=dest.getParentFile().listFiles((dir,name)->(name.endsWith(".part")||name.endsWith(".part.apk"))&&!name.equals(part.getName()));
            if(stale!=null)for(File old:stale)old.delete();
            long offset=part.length();
            var http=(HttpURLConnection)new URL(ROOT+v+"/Nextbox.apk").openConnection();
            http.setConnectTimeout(12000);http.setReadTimeout(30000);
            http.setRequestProperty("Accept-Encoding","identity");
            if(offset>0)http.setRequestProperty("Range","bytes="+offset+"-");
            try{
                int code=http.getResponseCode();
                if(code==200)offset=0;
                else if(code!=206||!String.valueOf(http.getHeaderField("Content-Range")).startsWith("bytes "+offset+"-")){
                    if(code==416||code==206)part.delete();
                    throw new IOException("Respuesta de descarga inválida");
                }
                long size=http.getContentLengthLong(),length=size>0?offset+size:-1;
                try(var in=http.getInputStream();var out=new FileOutputStream(part,offset>0)){
                    byte[] buf=new byte[65536];int n;long total=offset,last=0;
                    while((n=in.read(buf))!=-1){
                        if(isStopped()||key.equals(p.getString("paused","")))return Result.success();
                        if((total+=n)>500000000L)throw new IOException("Tamaño inválido");
                        out.write(buf,0,n);
                        long now=android.os.SystemClock.elapsedRealtime();
                        if(now-last>=800){
                            last=now;
                            p.edit().putInt("percent",length>0?(int)Math.min(99,total*100/length):-1).apply();
                        }
                    }
                    if(length>0&&total!=length)throw new EOFException();
                }
            }finally{http.disconnect();}
            if(isStopped())return Result.success();
            if(!valid(c,part,r)){part.delete();throw new IOException("No se pudo verificar el paquete");}
            if(isStopped()||key.equals(p.getString("paused","")))return Result.success();
            JSONObject latest=candidate(c);
            if(latest==null||!key.equals(latest.optString("sha256"))){part.delete();return Result.success();}
            if(!part.renameTo(dest))throw new IOException("Error al guardar");
            p.edit().putString("downloaded",key).putInt("percent",100).putString("transferState","ready").apply();
            try{News.release(c,true);}catch(Exception ignored){}
            return Result.success();
        }catch(Exception e){
            if(!isStopped()&&!key.equals(p.getString("paused","")))p.edit().putString("transferState",getRunAttemptCount()<2?"retry":"failed").apply();
            return getRunAttemptCount()<2?Result.retry():Result.failure();
        }
    }
    // One explicit tap, scoped to this Activity, digest and a bounded time window.
    static final class Installer {
        static final int PERMISSION=826;
        private final MainActivity a;
        private String target="";
        private long deadline;
        private boolean checking,settings;
        Installer(MainActivity host){a=host;}
        private static long now(){return android.os.SystemClock.elapsedRealtime();}
        boolean pending(){return !target.isEmpty()&&now()<=deadline;}
        void clear(){target="";deadline=0;settings=false;}
        void save(android.os.Bundle out){
            out.putString("installTarget",target);out.putLong("installUntil",deadline);out.putBoolean("installSettings",settings);
        }
        void restore(android.os.Bundle in){
            if(in==null)return;
            target=in.getString("installTarget","");deadline=in.getLong("installUntil");settings=in.getBoolean("installSettings");
        }
        boolean tap(Intent i){
            var p=News.prefs(a);
            String nonce=p.getString("installNonce","");
            if(nonce.isEmpty()||!nonce.equals(i.getStringExtra("nonce"))||News.privateChannel())return false;
            p.edit().remove("installNonce").apply();
            String key=i.getStringExtra("target");
            i.removeExtra("nonce");i.removeExtra("target");
            try{
                JSONObject r=candidate(a);
                if(r!=null&&r.getString("sha256").equals(key))open();
            }catch(Exception ignored){}
            return true;
        }
        void open(){
            try{
                JSONObject r=candidate(a);
                if(r==null||settings||checking)return;
                String key=r.getString("sha256");
                if(!key.equals(target)||now()>deadline){
                    target=key;deadline=now()+15*60*1000L;
                    News.cancelRelease(a);
                    if(!ready(a,key)){
                        var prefs=News.prefs(a);
                        if(!key.equals(prefs.getString("transfer",""))||!"active".equals(prefs.getString("transferState","")))schedule(a,true);
                        a.sendNews();
                        a.event("toast","Se abrirá el instalador al verificar la descarga.");
                    }
                }
                resume();
            }catch(Exception e){clear();a.event("toast","No se pudo iniciar la actualización. Vuelve a intentarlo.");}
        }
        void permissionResult(){
            settings=false;
            if(!a.getPackageManager().canRequestPackageInstalls()){
                clear();a.event("toast","Permiso pendiente. Puedes volver a pulsar Instalar.");
            }else resume();
        }
        private boolean current(String key)throws Exception{
            if(key.isEmpty()||!key.equals(target)||now()>deadline)return false;
            JSONObject r=candidate(a);
            return r!=null&&key.equals(r.getString("sha256"));
        }
        void resume(){
            if(!a.visible||a.isDestroyed()||a.isFinishing()||checking||settings||target.isEmpty())return;
            try{
                String key=target;
                if(!current(key)){clear();return;}
                var p=News.prefs(a);
                if(!ready(a,key)){
                    String phase=p.getString("transferState","");
                    if(key.equals(p.getString("transfer",""))&&("paused".equals(phase)||"failed".equals(phase)||"ready".equals(phase)))clear();
                    return;
                }
                if(!a.getPackageManager().canRequestPackageInstalls()){
                    settings=true;
                    android.widget.Toast.makeText(a,"Permite a Nextbox instalar su actualización y vuelve a la aplicación.",android.widget.Toast.LENGTH_LONG).show();
                    a.startActivityForResult(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+PACKAGE)),PERMISSION);
                    return;
                }
                File apk=file(a);
                JSONObject r=candidate(a);
                checking=true;
                a.event("toast","Verificando actualización…");
                a.io.execute(()->{
                    boolean ok=false;
                    try{ok=valid(a,apk,r);}catch(Exception ignored){}
                    final boolean verified=ok;
                    a.main.post(()->launch(key,apk,verified));
                });
            }catch(Exception e){unavailable();}
        }
        private void unavailable(){
            checking=false;clear();a.event("toast","No se pudo abrir el instalador. Revisa los permisos de Nextbox.");
        }
        private void launch(String key,File apk,boolean verified){
            checking=false;
            if(!a.visible||a.isDestroyed()||a.isFinishing())return;
            try{
                if(!current(key)||!ready(a,key))return;
                clear();
                if(!verified){
                    News.prefs(a).edit().remove("downloaded").putString("transferState","failed").apply();
                    News.cancelRelease(a);a.event("toast","Verificación fallida. Descarga de nuevo.");return;
                }
                Uri uri=FileProvider.getUriForFile(a,PACKAGE+".updates",apk);
                Intent install=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive");
                install.setClipData(ClipData.newRawUri("Nextbox",uri));
                install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                a.startActivity(install);
                News.cancelRelease(a);
            }catch(Exception e){unavailable();}
        }
    }
}
