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
    private static JSONObject candidate(Context c)throws Exception{
        if(!PACKAGE.equals(c.getPackageName()))return null;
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
        if(manual)p.edit().remove("paused").putString("transfer",r.getString("sha256")).putString("transferState","queued").apply();
        var req=new OneTimeWorkRequest.Builder(Updates.class)
            .setConstraints(new Constraints.Builder().setRequiredNetworkType(manual?NetworkType.CONNECTED:NetworkType.UNMETERED)
                .setRequiresStorageNotLow(true).build())
            .setInputData(new Data.Builder().putString("target",r.getString("sha256")).putBoolean("manual",manual).build()).build();
        WorkManager.getInstance(c).enqueueUniqueWork("nextbox-update",manual?ExistingWorkPolicy.REPLACE:ExistingWorkPolicy.KEEP,req);
    }
    @SuppressWarnings("deprecation")
    private static boolean valid(Context c,File f,JSONObject r)throws Exception{
        MessageDigest hash=MessageDigest.getInstance("SHA-256");
        byte[] b=new byte[65536];int n;
        try(var in=new FileInputStream(f)){while((n=in.read(b))!=-1)hash.update(b,0,n);}
        String hex=String.format(java.util.Locale.ROOT,"%064x",new java.math.BigInteger(1,hash.digest()));
        if(!hex.equals(r.getString("sha256")))return false;
        var pm=c.getPackageManager();
        var cur=pm.getPackageInfo(PACKAGE,PackageManager.GET_SIGNATURES);
        var apk=pm.getPackageArchiveInfo(f.getAbsolutePath(),PackageManager.GET_SIGNATURES);
        return apk!=null&&PACKAGE.equals(apk.packageName)&&r.getString("version").equals(apk.versionName)
            &&apk.versionCode==r.getInt("code")&&apk.versionCode>cur.versionCode&&cur.signatures!=null&&cur.signatures.length>0
            &&Arrays.equals(cur.signatures,apk.signatures);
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
        File dest=file(c),part=new File(dest.getParentFile(),key+".part");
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
            File[] stale=dest.getParentFile().listFiles((dir,name)->name.endsWith(".part")&&!name.equals(part.getName()));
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
            if(!part.renameTo(dest))throw new IOException("Error al guardar");
            p.edit().putString("downloaded",key).putInt("percent",100).putString("transferState","ready").apply();
            News.post(c,"release-"+r.getInt("code"),"Nextbox "+v,"Actualización verificada. Abre los avisos para instalarla.");
            return Result.success();
        }catch(Exception e){
            if(!isStopped()&&!key.equals(p.getString("paused","")))p.edit().putString("transferState",getRunAttemptCount()<2?"retry":"failed").apply();
            return getRunAttemptCount()<2?Result.retry():Result.failure();
        }
    }
    static void open(MainActivity a)throws Exception{
        JSONObject r=candidate(a);
        if(r==null)return;
        File apk=file(a);
        if(!News.snapshot(a).optBoolean("ready")){
            schedule(a,true);a.event("toast","Descarga solicitada. Vuelve aquí para instalarla.");return;
        }
        a.event("toast","Verificando actualización…");
        a.io.execute(()->{
            boolean good=false;
            try{good=valid(a,apk,r);}catch(Exception ignored){}
            final boolean verified=good;
            a.main.post(()->{
                if(!a.visible||a.isDestroyed())return;
                if(!verified){News.prefs(a).edit().remove("downloaded").apply();a.event("toast","Verificación fallida. Descarga de nuevo.");return;}
                try{
                    if(!a.getPackageManager().canRequestPackageInstalls()){
                        a.startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+PACKAGE)));return;
                    }
                    a.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(FileProvider.getUriForFile(a,PACKAGE+".updates",apk),
                        "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                }catch(Exception ignored){a.event("toast","El instalador no está disponible");}
            });
        });
    }
}
