package io.github.boxhibi.nyxbox;

import android.media.MediaPlayer;
import org.json.JSONObject;

/** Per-player gain. The game, other apps and the system media stream are never modified. */
final class Mixer {
    private final Deck deck;
    private int normal,game,bed,voiceLevel;
    private boolean gaming,keys;
    private float speech=1f,mic=1f,ending=1f,sleepGain=1f;
    int fade;
    private float progress;
    private androidx.media3.common.Player second;
    void overlap(androidx.media3.common.Player other,float amount){
        second=other;progress=amount;apply();
    }
    MediaPlayer speaker;
    Mixer(Deck deck){
        this.deck=deck;
        voiceLevel=clip(deck.prefs.getInt("voiceLevel",100));
        fade=deck.prefs.getInt("fadeSeconds",0);
        normal=clip(deck.prefs.getInt("level",100));
        game=clip(deck.prefs.getInt("gameLevel",25));
        bed=clip(deck.prefs.getInt("musicBed",11));
        gaming=deck.prefs.getBoolean("gaming",false);
        keys=deck.prefs.getBoolean("localKeys",false);
        apply();
    }
    private static int clip(int value){return Math.max(0,Math.min(100,value));}
    int level(){return gaming?game:normal;}
    boolean localKeys(){return keys;}
    JSONObject state()throws Exception{
        return new JSONObject().put("level",level()).put("game",gaming).put("bed",bed).put("voice",voiceLevel).put("keys",keys).put("fade",fade);
    }
    void adjust(int delta){
        change(clip(level()+delta));
        deck.notifyUi("Nextbox · "+level()+" %");
    }
    private void change(int value){
        if(gaming)game=value;else normal=value;
        deck.prefs.edit().putInt(gaming?"gameLevel":"level",value).apply();
        apply();notifyLevel();
    }
    void update(JSONObject data){
        if(data.has("level")){change(clip(data.optInt("level",level())));return;}
        if(data.has("fade")){
            fade=Math.max(0,Math.min(8,data.optInt("fade")));
            deck.prefs.edit().putInt("fadeSeconds",fade).apply();deck.crossfade.schedule();
        }
        gaming=data.optBoolean("game",gaming);
        keys=data.optBoolean("keys",keys);
        voiceLevel=clip(data.optInt("voice",voiceLevel));
        bed=Math.min(55,clip(data.optInt("bed",bed)));
        deck.prefs.edit().putBoolean("gaming",gaming).putBoolean("localKeys",keys).putInt("musicBed",bed).putInt("voiceLevel",voiceLevel).apply();
        apply();notifyLevel();
    }
    private void notifyLevel(){
        deck.bubble.refresh();
        try{if(deck.ui!=null)deck.ui.event("mixer",state());}catch(Exception ignored){}
    }
    void speech(float fraction){speech=fraction;apply();}
    void sleep(float fraction){
        float value=Math.max(0f,Math.min(1f,fraction));
        if(sleepGain!=value){sleepGain=value;apply();}
    }
    void finish(float fraction){ending=fraction;apply();}
    void capture(float fraction){mic=fraction;apply();}
    void attach(MediaPlayer voice){speaker=voice;apply();}
    void detach(MediaPlayer voice){if(speaker==voice)speaker=null;}
    private float trim=1f;
    void headroom(int db){trim=(float)Math.pow(10,-db/20.0);apply();}
    private void apply(){
        float gain=level()/100f*sleepGain;
        float base=trim*gain*mic*(bed/100f+(1-bed/100f)*speech);
        deck.player.setVolume(second==null?base*ending:base*(float)Math.cos(progress*Math.PI/2));
        if(second!=null)second.setVolume(base*(float)Math.sin(progress*Math.PI/2));
        if(speaker!=null)try{float volume=gain*voiceLevel/100f;speaker.setVolume(volume,volume);}catch(IllegalStateException ignored){}
    }
}
