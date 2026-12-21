package io.github.boxhibi.nyxbox;

import com.google.firebase.remoteconfig.FirebaseRemoteConfig;
import com.google.firebase.remoteconfig.FirebaseRemoteConfigSettings;
import android.os.SystemClock;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.concurrent.TimeUnit;

/** Configuración de disponibilidad. Las decisiones se aplican en el hilo del servicio. */
final class FeaturePolicy {
    private static volatile Availability active=Availability.DEFAULT;
    static boolean blocked(String name){return active.paused.contains(name);}
    private FirebaseRemoteConfig remote;
    private Deck owner;
    private long checked, next;
    private boolean loading, failed;
    void attach(Deck deck){
        owner=deck;
        try{
            if(!News.firebase(deck))return;
            remote=FirebaseRemoteConfig.getInstance();
            read();
            remote.setConfigSettingsAsync(new FirebaseRemoteConfigSettings.Builder()
                .setFetchTimeoutInSeconds(10).setMinimumFetchIntervalInSeconds(3600).build())
                .addOnCompleteListener(t->refresh());
        }catch(RuntimeException | LinkageError unavailable){remote=null;}
    }
    private void read(){
        Availability values=new Availability(remote.getString("nextbox_paused_features"),
            remote.getLong("nextbox_min_online_version"),BuildConfig.VERSION_CODE,remote.getString("nextbox_notice"));
        checked=remote.getInfo().getFetchTimeMillis();
        active=values;
    }
    JSONObject snapshot(){
        JSONObject o=new JSONObject();
        Availability policy=active;
        try{o.put("paused",new JSONArray(policy.paused)).put("notice",policy.notice)
            .put("outdated",policy.outdated).put("checked",checked).put("enabled",remote!=null)
            .put("loading",loading).put("failed",failed);}catch(Exception ignored){}
        return o;
    }
    private void update(){
        if(owner!=null && owner.ui!=null)owner.ui.event("availability",snapshot());
    }
    void refresh(){
        if(owner==null||remote==null||loading||SystemClock.elapsedRealtime()<next)return;
        loading=true;
        update();
        try{
            remote.fetchAndActivate().addOnCompleteListener(t->finish(t.isSuccessful()));
        }catch(RuntimeException e){finish(false);}
    }
    private void finish(boolean ok){
        if(owner==null)return;
        loading=false;
        Availability before=active;
        if(ok){
            try{read();}catch(RuntimeException e){ok=false;}
        }
        failed=!ok;
        next=SystemClock.elapsedRealtime()+TimeUnit.MINUTES.toMillis(ok?60:5);
        if(!before.paused.equals(active.paused))owner.applyAvailability();
        update();
    }
    void detach(){owner=null;}
}
