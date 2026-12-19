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
    private static final String ROOT="https://github.com/Box-Hibi/NyxBox/releases/download/v";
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
        return r.optBoolean("patch")&&v!=null&&r.getString("version").startsWith(v.substring(0,v.lastIndexOf('.')+1));
    }
    private static File file(Context c){return new File(c.getCacheDir(),"updates/Nextbox.apk");}
    static void describe(Context c,JSONObject out)throws Exception{
        out.put("official",PACKAGE.equals(c.getPackageName()));
        var r=candidate(c);if(r==null)return;
        out.put("update","Nextbox "+r.getString("version")).put("ready",file(c).isFile()&&
            News.prefs(c).getString("downloaded","").equals(r.getString("sha256")));
    }
    static void schedule(Context c,boolean manual)throws Exception{
        var r=candidate(c);
        if(r==null||!manual&&(!patch(c,r)||!News.prefs(c).getBoolean("patches",false)))return;
        if(file(c).isFile()&&r.getString("sha256").equals(News.prefs(c).getString("downloaded","")))return;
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
    @Override public Result doWork(){
        Context c=getApplicationContext();
        File dest=file(c),part=new File(dest.getParentFile(),getId()+".part");
        boolean manual=getInputData().getBoolean("manual",false);
        try{
            var r=candidate(c);
            if(r==null||!r.getString("sha256").equals(getInputData().getString("target")))return Result.success();
            if(!manual&&(!patch(c,r)||!News.prefs(c).getBoolean("patches",false)))return Result.success();
            String v=r.getString("version");
            dest.getParentFile().mkdirs();
            var http=(HttpURLConnection)new URL(ROOT+v+"/Nextbox.apk").openConnection();
            http.setConnectTimeout(12000);http.setReadTimeout(30000);
            try(var in=http.getInputStream();var out=new FileOutputStream(part)){
                byte[] buf=new byte[65536];int n;long total=0;
                while((n=in.read(buf))!=-1){
                    if(isStopped()||(total+=n)>500000000L)return Result.failure();
                    out.write(buf,0,n);
                }
            }finally{http.disconnect();}
            if(isStopped()||!valid(c,part,r)||!part.renameTo(dest))return Result.failure();
            News.prefs(c).edit().putString("downloaded",r.getString("sha256")).apply();
            News.post(c,"release-"+r.getInt("code"),"Nextbox "+v,"Actualización verificada. Abre los avisos para instalarla.");
            return Result.success();
        }catch(Exception e){return getRunAttemptCount()<2?Result.retry():Result.failure();}
        finally{part.delete();}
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
