package io.github.boxhibi.nyxbox;

import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.work.*;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import org.json.*;

/** Public announcements only. Messages contain plain text, never code or web content. */
public final class News extends Worker {
    static final String FEED="https://raw.githubusercontent.com/"+BuildConfig.RELEASE_REPO+"/main/news/feed.json";
    static final String TOPIC="nextbox";
    static final int PERMISSION=821;
    public News(Context c,WorkerParameters p){super(c,p);}
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("bulletins",Context.MODE_PRIVATE);}
    static boolean permission(Context c){
        return (Build.VERSION.SDK_INT<33||c.checkSelfPermission("android.permission.POST_NOTIFICATIONS")==PackageManager.PERMISSION_GRANTED)
            &&c.getSystemService(NotificationManager.class).areNotificationsEnabled();
    }
    static boolean firebase(Context c){return !FirebaseApp.getApps(c).isEmpty();}
    static void opt(Context c,boolean enabled){
        prefs(c).edit().putBoolean("alerts",enabled).apply();
        if(!enabled)cancelRelease(c);
        else try{release(c,false);}catch(Exception ignored){}
        if(firebase(c)){
            FirebaseMessaging f=FirebaseMessaging.getInstance();
            f.setAutoInitEnabled(enabled);
            if(enabled)f.subscribeToTopic(TOPIC).addOnCompleteListener(task->prefs(c).edit().putBoolean("push",task.isSuccessful()).apply());
            else{
                prefs(c).edit().putBoolean("push",false).apply();
                f.unsubscribeFromTopic(TOPIC);
            }
        }
    }
    // This test channel has no public feed. Never put GitHub credentials on devices.
    static boolean privateChannel(){return BuildConfig.PRIVATE_CHANNEL;}
    static void start(Context c){
        if(privateChannel()){
            var jobs=WorkManager.getInstance(c);
            jobs.cancelUniqueWork("bulletins");jobs.cancelUniqueWork("get-bulletins");
            jobs.cancelUniqueWork("nextbox-update");
            if(firebase(c)&&prefs(c).getBoolean("alerts",false)&&!prefs(c).getBoolean("push",false)&&permission(c))opt(c,true);
            return;
        }
        var wm=WorkManager.getInstance(c);
        var req=new PeriodicWorkRequest.Builder(News.class,3,TimeUnit.HOURS)
            .setConstraints(network()).build();
        wm.enqueueUniquePeriodicWork("bulletins",ExistingPeriodicWorkPolicy.KEEP,req);
        if(System.currentTimeMillis()-prefs(c).getLong("last",0)>900000)refresh(c);
        if(firebase(c)&&prefs(c).getBoolean("alerts",false)&&!prefs(c).getBoolean("push",false)&&permission(c))opt(c,true);
    }
    static Constraints network(){return new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();}
    static void refresh(Context c){
        if(privateChannel())return;
        WorkManager.getInstance(c).enqueueUniqueWork("get-bulletins",ExistingWorkPolicy.KEEP,
            new OneTimeWorkRequest.Builder(News.class).setConstraints(network()).build());
    }
    private static boolean visible(JSONObject item){
        if(item==null||item.optBoolean("removed"))return false;
        long expires=item.optLong("expiresAt",0);
        if(expires>0&&expires<100000000000L)expires*=1000L;
        return expires<=0||expires>System.currentTimeMillis();
    }
    static JSONObject snapshot(Context c)throws Exception{
        var p=prefs(c);
        var out=new JSONObject(p.getString("feed","{}"));
        JSONArray rows=out.optJSONArray("items"),shown=new JSONArray();
        if(rows!=null)for(int i=0;i<rows.length();i++)if(visible(rows.optJSONObject(i)))shown.put(rows.optJSONObject(i));
        out.put("items",shown);
        out.put("alerts",permission(c)&&p.getBoolean("alerts",false))
            .put("push",firebase(c)&&p.getBoolean("push",false)).put("patches",p.getBoolean("patches",false));
        if(!privateChannel())Updates.describe(c,out);
        else {out.remove("release");out.put("official",false).put("privateChannel",true);}
        return out;
    }
    static synchronized void post(Context c,String id,String title,String body){
        var p=prefs(c);
        if(!permission(c)||!p.getBoolean("alerts",false)||id.isEmpty()||p.contains("sent-"+id))return;
        var nm=c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(TOPIC,"Avisos de Nextbox",NotificationManager.IMPORTANCE_DEFAULT));
        var tap=PendingIntent.getActivity(c,0,new Intent(c,MainActivity.class).setAction("io.github.boxhibi.OPEN_INBOX")
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        var n=new Notification.Builder(c,TOPIC).setSmallIcon(R.drawable.cat_notice)
            .setContentTitle(title).setContentText(body).setStyle(new Notification.BigTextStyle().bigText(body))
            .setContentIntent(tap).setAutoCancel(true).build();
        nm.notify("news",id.hashCode(),n);
        p.edit().putBoolean("sent-"+id,true).apply();
    }
    static final String INSTALL="io.github.boxhibi.INSTALL_RELEASE";
    static void cancelRelease(Context c){
        c.getSystemService(NotificationManager.class).cancel("release",1);
    }
    static synchronized void release(Context c,boolean downloaded)throws Exception{
        var p=prefs(c);
        if(privateChannel()||!permission(c)||!p.getBoolean("alerts",false))return;
        JSONObject r=Updates.candidate(c);
        if(r==null){cancelRelease(c);return;}
        String key=r.getString("sha256");
        boolean ready=Updates.ready(c,key);
        if(downloaded&&!ready)return;
        String mark=key+(ready?"-ready":"-available");
        if(mark.equals(p.getString("notice","")))return;
        var nm=c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(TOPIC,"Avisos de Nextbox",NotificationManager.IMPORTANCE_DEFAULT));
        int flags=Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP;
        int mode=PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT;
        var inbox=PendingIntent.getActivity(c,0,new Intent(c,MainActivity.class).setAction("io.github.boxhibi.OPEN_INBOX").addFlags(flags),mode);
        String nonce=java.util.UUID.randomUUID().toString();
        var install=PendingIntent.getActivity(c,r.getInt("code"),new Intent(c,MainActivity.class).setAction(INSTALL)
            .putExtra("target",key).putExtra("nonce",nonce).addFlags(flags),mode);
        String body=ready?"APK verificada. Pulsa Instalar para continuar.":"Pulsa Instalar para descargar y verificar la actualización.";
        var n=new Notification.Builder(c,TOPIC).setSmallIcon(R.drawable.cat_notice)
            .setContentTitle("Nextbox "+r.getString("version")+(ready?" lista para instalar":" disponible"))
            .setContentText(body).setStyle(new Notification.BigTextStyle().bigText(body))
            .setContentIntent(inbox).setAutoCancel(true).setOnlyAlertOnce(true)
            .addAction(new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(c,R.drawable.cat_notice),"Instalar",install).build()).build();
        p.edit().putString("installNonce",nonce).apply();
        nm.notify("release",1,n);
        p.edit().putString("notice",mark).apply();
    }
    static synchronized void merge(Context c,JSONArray items,JSONObject release,boolean push)throws Exception{
        var p=prefs(c);
        var old=new JSONObject(p.getString("feed","{}"));
        var before=old.optJSONArray("items");
        var combined=new JSONArray();
        var ids=new java.util.HashSet<String>();
        // A push can arrive before GitHub's raw CDN has the new file.
        for(JSONArray batch:new JSONArray[]{items,before}){
            if(batch==null)continue;
            for(int i=0;i<batch.length()&&combined.length()<80;i++){
                var n=batch.optJSONObject(i);
                if(n==null||!n.optString("id").matches("[0-9]{1,20}")||!ids.add(n.getString("id")))continue;
                if(!visible(n))continue;
                if(n.optString("title").length()>120||n.optString("body").length()>1800)continue;
                combined.put(n);
            }
        }
        var sorted=new java.util.ArrayList<JSONObject>();
        for(int i=0;i<combined.length();i++)sorted.add(combined.getJSONObject(i));
        sorted.sort((a,b)->Long.compare(b.optLong("id"),a.optLong("id")));
        old.put("items",new JSONArray(sorted));
        if(!push)old.put("release",release);
        var edit=p.edit().putString("feed",old.toString());
        if(!push)edit.putLong("last",System.currentTimeMillis());
        edit.apply();
        if(!push)release(c,false);
        if(!sorted.isEmpty()){
            JSONObject n=sorted.get(0);
            if(n.has("releaseCode")&&!privateChannel())return;
            if(push||before!=null&&n.optLong("id")>(before.length()==0?0:before.getJSONObject(0).optLong("id")))
                post(c,n.getString("id"),n.getString("title"),n.getString("body"));
        }
    }
    @Override public Result doWork(){
        if(privateChannel())return Result.success();
        Context c=getApplicationContext();
        try{
            var http=(HttpURLConnection)new URL(FEED).openConnection();
            http.setUseCaches(false);http.setConnectTimeout(9000);http.setReadTimeout(12000);
            JSONObject data;
            try(InputStream in=http.getInputStream();var bytes=new ByteArrayOutputStream()){
                byte[] buffer=new byte[8192];int n;
                while((n=in.read(buffer))!=-1){
                    if(bytes.size()+n>512000)return Result.failure();
                    bytes.write(buffer,0,n);
                }
                data=new JSONObject(bytes.toString(StandardCharsets.UTF_8.name()));
            }finally{http.disconnect();}
            merge(c,data.getJSONArray("items"),data.optJSONObject("release"),false);
            Updates.schedule(c,false);
            return Result.success();
        }catch(Exception e){return getRunAttemptCount()<2?Result.retry():Result.failure();}
    }
}
