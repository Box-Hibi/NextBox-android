package io.github.boxhibi.nyxbox;

import com.google.firebase.messaging.*;
import org.json.*;

public final class NewsPush extends FirebaseMessagingService {
    @Override public void onNewToken(String token){
        if(News.prefs(this).getBoolean("alerts",false)&&News.permission(this))News.opt(this,true);
    }
    @Override public void onMessageReceived(RemoteMessage message){
        if(!News.prefs(this).getBoolean("alerts",false)||!("/topics/"+News.TOPIC).equals(message.getFrom()))return;
        try{News.merge(this,new JSONArray().put(new JSONObject(message.getData())),null,true);}
        catch(Exception ignored){}
        News.refresh(this);
    }
    @Override public void onDeletedMessages(){News.refresh(this);}
}
