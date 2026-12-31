package io.github.boxhibi.nyxbox;

import android.net.nsd.*;
import org.json.*;
import java.util.ArrayDeque;
import java.util.HashSet;

// Discovery provides addresses only. Never trust a certificate or token from DNS.
final class PcDiscovery implements NsdManager.DiscoveryListener {
    private final MainActivity host;
    private final NsdManager nsd;
    private final ArrayDeque<NsdServiceInfo> queue=new ArrayDeque<>();
    private final HashSet<String> names=new HashSet<>();
    private boolean running,resolving;
    private final Runnable finish=()->stop(true);
    PcDiscovery(MainActivity host){
        this.host=host;
        nsd=host.getSystemService(NsdManager.class);
    }
    void start(){
        running=true;
        try{
            nsd.discoverServices("_nextbox._tcp.",NsdManager.PROTOCOL_DNS_SD,this);
            host.main.postDelayed(finish,8500);
        }catch(RuntimeException ex){stop(true);}
    }
    void stop(boolean notify){
        if(!running)return;
        running=false;
        host.main.removeCallbacks(finish);
        try{nsd.stopServiceDiscovery(this);}catch(RuntimeException ignored){}
        if(notify)try{host.event("pc",new JSONObject().put("type","scanDone"));}catch(JSONException ignored){}
    }
    public void onDiscoveryStarted(String t){}
    public void onDiscoveryStopped(String t){}
    public void onStartDiscoveryFailed(String t,int error){host.main.post(finish);}
    public void onStopDiscoveryFailed(String t,int error){}
    public void onServiceLost(NsdServiceInfo s){}
    public void onServiceFound(NsdServiceInfo s){
        host.main.post(()->{
            if(!running||names.size()>=16||!names.add(s.getServiceName()))return;
            queue.add(s);next();
        });
    }
    private void next(){
        if(!running||resolving||queue.isEmpty())return;
        resolving=true;
        try{
            nsd.resolveService(queue.remove(),new NsdManager.ResolveListener(){
                public void onResolveFailed(NsdServiceInfo s,int error){host.main.post(()->done(null));}
                public void onServiceResolved(NsdServiceInfo s){host.main.post(()->done(s));}
            });
        }catch(RuntimeException e){done(null);}
    }
    private void done(NsdServiceInfo s){
        if(!running)return;
        resolving=false;
        if(s!=null&&s.getHost() instanceof java.net.Inet4Address addr&&addr.isSiteLocalAddress()&&s.getPort()>=1024){
            try{host.event("pc",new JSONObject().put("type","nearby").put("name",s.getServiceName())
                .put("ip",addr.getHostAddress()).put("port",s.getPort()));}catch(JSONException ignored){}
        }
        next();
    }
}
