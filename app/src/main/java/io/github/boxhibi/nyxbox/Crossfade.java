package io.github.boxhibi.nyxbox;

import android.net.ConnectivityManager;
import androidx.media3.common.*;
import androidx.media3.datasource.DataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;

/** The primary player owns audio focus, the session and the queue throughout. */
final class Crossfade implements Player.Listener {
    private final Deck deck;
    private final ExoPlayer primary;
    private final DataSource.Factory sources;
    private ExoPlayer incoming;
    private int next=-1;
    private String target="";
    private long window;
    private boolean started,remote;
    void metered(){if(remote&&(deck.warmCount==0||!deck.allowWarm(deck.getSystemService(ConnectivityManager.class))))cancel();}
    private final Runnable timer=this::step;
    Crossfade(Deck deck,DataSource.Factory sources){
        this.deck=deck;this.sources=sources;primary=deck.player;
        primary.addListener(this);
    }
    private boolean eligible(){
        return deck.mix.fade>0&&!deck.liveRadio()&&!deck.endTrack&&!deck.videoOpen()&&primary.isPlaying()
            &&primary.getRepeatMode()!=Player.REPEAT_MODE_ONE&&!primary.getSkipSilenceEnabled()
            &&primary.getPlaybackParameters().speed==1f&&primary.getDuration()>deck.mix.fade*1000L+2000
            &&!deck.current().startsWith("live:")&&primary.getNextMediaItemIndex()!=C.INDEX_UNSET;
    }
    void schedule(){
        cancel();if(eligible())deck.main.post(timer);
    }
    void cancel(){
        deck.main.removeCallbacks(timer);
        ExoPlayer old=incoming;
        incoming=null;started=false;remote=false;target="";next=-1;
        if(old!=null){old.setVolume(0);old.release();deck.mix.overlap(null,0);}
    }
    boolean mixing(){return started&&incoming!=null&&incoming.isPlaying()&&incoming.getVolume()>0;}
    void release(){primary.removeListener(this);cancel();}
    private void step(){
        if(!eligible()){cancel();return;}
        long left=primary.getDuration()-primary.getCurrentPosition();
        long fade=deck.mix.fade*1000L;
        // Leave enough time for a cold stream lookup. Only prepare one extra decoder.
        if(left>fade+12000){deck.main.postDelayed(timer,left-fade-12000);return;}
        if(incoming==null){
            if(left<700)return;
            next=primary.getNextMediaItemIndex();
            MediaItem item=primary.getMediaItemAt(next);
            target=item.mediaId;
            if(target.equals(deck.current()))return;
            remote=target.startsWith("https:")&&!deck.vault.audio(target).isFile();
            if(remote){
                ConnectivityManager cm=deck.getSystemService(ConnectivityManager.class);
                if(deck.warmCount==0)return;
                if(!deck.allowWarm(cm)){
                    if(left>1000)deck.main.postDelayed(timer,900);
                    return;
                }
            }
            try{
                var buffer=new androidx.media3.exoplayer.DefaultLoadControl.Builder()
                    .setBufferDurationsMs(4000,12000,1100,2000).build();
                incoming=new ExoPlayer.Builder(deck).setLoadControl(buffer)
                    .setMediaSourceFactory(new DefaultMediaSourceFactory(sources))
                    .setAudioAttributes(AudioAttributes.DEFAULT,false).build();
                incoming.setVolume(0);
                incoming.setTrackSelectionParameters(incoming.getTrackSelectionParameters().buildUpon()
                    .setTrackTypeDisabled(C.TRACK_TYPE_VIDEO,true).build());
                incoming.setMediaItem(item);incoming.prepare();
            }catch(RuntimeException unavailable){cancel();return;}
        }
        if(primary.getNextMediaItemIndex()!=next||!target.equals(primary.getMediaItemAt(next).mediaId)
            ||incoming.getPlayerError()!=null||incoming.getPlaybackState()==Player.STATE_ENDED){cancel();return;}
        if(left<=fade&&!started&&incoming.getPlaybackState()==Player.STATE_READY){
            if(left<500||incoming.getDuration()<=fade+2000){cancel();return;}
            started=true;window=left;incoming.play();
        }
        if(started){
            if(incoming.getPlaybackState()!=Player.STATE_READY){cancel();return;}
            if(incoming.isPlaying())deck.mix.overlap(incoming,Math.max(0f,Math.min(1f,1-left/(float)window)));
        }
        deck.main.postDelayed(timer,left>fade?Math.min(250,left-fade):40);
    }
    @Override public void onMediaItemTransition(MediaItem item,int reason){
        long consumed=started&&reason==Player.MEDIA_ITEM_TRANSITION_REASON_AUTO&&item!=null
            &&primary.getCurrentMediaItemIndex()==next&&target.equals(item.mediaId)?incoming.getCurrentPosition():0;
        cancel();
        if(consumed>0&&primary.getCurrentPosition()<consumed)primary.seekTo(consumed);
    }
    @Override public void onEvents(Player player,Player.Events events){
        // Metadata updates while buffering must not release a prepared second player.
        if(incoming!=null&&eligible()&&next==primary.getNextMediaItemIndex()
            &&target.equals(primary.getMediaItemAt(next).mediaId)
            &&!events.containsAny(Player.EVENT_POSITION_DISCONTINUITY,Player.EVENT_MEDIA_ITEM_TRANSITION))return;
        if(events.containsAny(Player.EVENT_IS_PLAYING_CHANGED,Player.EVENT_MEDIA_ITEM_TRANSITION,
            Player.EVENT_POSITION_DISCONTINUITY,Player.EVENT_SHUFFLE_MODE_ENABLED_CHANGED,
            Player.EVENT_REPEAT_MODE_CHANGED,Player.EVENT_PLAYBACK_PARAMETERS_CHANGED,
            Player.EVENT_SKIP_SILENCE_ENABLED_CHANGED,Player.EVENT_TIMELINE_CHANGED))schedule();
    }
}
