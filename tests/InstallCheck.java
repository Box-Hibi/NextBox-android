package io.github.boxhibi.nyxbox;

import android.app.*;
import android.content.*;
import android.os.*;
import java.io.*;
import java.security.MessageDigest;
import org.json.*;

// Runs only on a disposable emulator in the unsigned build job's debug variant.
public final class InstallCheck extends Instrumentation {
    @Override public void onCreate(Bundle args){super.onCreate(args);start();}
    @Override public void onStart(){
        Bundle out=new Bundle();
        try{
            Context c=getTargetContext();
            if(!BuildConfig.DEBUG)throw new AssertionError("debug only");
            News.prefs(c).edit().putLong("last",System.currentTimeMillis()).putBoolean("alerts",true).commit();
            MainActivity a=(MainActivity)startActivitySync(new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            for(int i=0;i<60&&!a.visible;i++)Thread.sleep(250);
            if(!a.visible||!c.getPackageManager().canRequestPackageInstalls())throw new AssertionError("test permissions");
            androidx.work.WorkManager.getInstance(c).cancelUniqueWork("bulletins").getResult().get();
            androidx.work.WorkManager.getInstance(c).cancelUniqueWork("get-bulletins").getResult().get();
            if(!News.permission(c)||News.privateChannel())throw new AssertionError("notification permission or channel "+News.permission(c)+"/"+News.privateChannel());
            File apk=new File(c.getCacheDir(),"updates/Nextbox.apk");
            apk.getParentFile().mkdirs();
            var hash=MessageDigest.getInstance("SHA-256");
            try(var in=getContext().getAssets().open("fixture.bin");var dest=new FileOutputStream(apk)){
                byte[] b=new byte[8192];int n;
                while((n=in.read(b))!=-1){dest.write(b,0,n);hash.update(b,0,n);}
            }
            String digest=String.format(java.util.Locale.ROOT,"%064x",new java.math.BigInteger(1,hash.digest()));
            var release=new JSONObject().put("code",56).put("version","2.2.2").put("sha256",digest);
            if(!Updates.valid(c,apk,release)){
                var meta=c.getPackageManager().getPackageArchiveInfo(apk.getAbsolutePath(),android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES);
                throw new AssertionError("invalid fixture "+(meta==null?"unreadable":meta.packageName+" "+meta.versionName+" "+meta.versionCode+" signing="+(meta.signingInfo!=null)));
            }
            var bad=new JSONObject(release.toString()).put("sha256","0"+digest);
            if(Updates.valid(c,apk,bad))throw new AssertionError("digest mismatch accepted");
            News.merge(c,new JSONArray(),release,false);
            if(Updates.candidate(c)==null)throw new AssertionError("missing candidate "+BuildConfig.VERSION_CODE+" "+c.getPackageName());
            if(News.snapshot(c).optBoolean("ready"))throw new AssertionError("premature install");
            News.prefs(c).edit().putString("downloaded",digest).putString("transfer",digest).putString("transferState","ready").commit();
            News.release(c,true);
            var notifications=c.getSystemService(NotificationManager.class);
            PendingIntent tap=null;
            for(int i=0;i<40&&tap==null;i++){
                Thread.sleep(150);
                for(var item:notifications.getActiveNotifications()){
                    if(!"release".equals(item.getTag()))continue;
                    for(var act:item.getNotification().actions)if("Instalar".contentEquals(act.title))tap=act.actionIntent;
                }
            }
            if(tap==null)throw new AssertionError("notification action missing. Active="+notifications.getActiveNotifications().length+
                " permission="+News.permission(c)+" feed="+News.snapshot(c).optString("update")+" notice="+News.prefs(c).contains("notice"));
            IntentFilter filter=new IntentFilter(Intent.ACTION_VIEW);
            filter.addDataScheme("content");filter.addDataType("application/vnd.android.package-archive");
            ActivityMonitor monitor=addMonitor(filter,null,false);
            tap.send();
            for(int i=0;i<80&&monitor.getHits()==0;i++)Thread.sleep(200);
            if(monitor.getHits()==0)throw new AssertionError("installer intent missing. Foreground="+a.visible+" pending="+a.installer.pending()+
                " ready="+News.snapshot(c).optBoolean("ready")+" state="+News.snapshot(c).optString("transferState"));
            Thread.sleep(1500);
            out.putString("result","NEXTBOX_INSTALL_OK");
            finish(Activity.RESULT_OK,out);
        }catch(Throwable error){
            out.putString("failure",android.util.Log.getStackTraceString(error));
            finish(Activity.RESULT_CANCELED,out);
        }
    }
}
