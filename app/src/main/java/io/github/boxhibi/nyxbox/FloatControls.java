package io.github.boxhibi.nyxbox;

import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.widget.*;
import android.provider.Settings;
import android.text.TextUtils;
import org.json.JSONObject;

/** A single, tightly bounded touch window. Never place a transparent input layer over a game. */
final class FloatControls {
    final Deck d;
    WindowManager.LayoutParams params;
    WindowManager wm;
    LinearLayout bar;
    boolean outside,expanded,landscape,seeking;
    int width,height;
    Cover cover;
    TextView title,artist,above,line,below,clock,percent;
    ImageButton toggle,shuffle,repeat,prev,next;
    SeekBar progress,volume;
    static final int PEACH=0xffffaa95,WHITE=0xffffffff;
    FloatControls(Deck service){d=service;}
    int dp(int x){return Math.round(d.getResources().getDisplayMetrics().density*x);}
    SharedPreferences prefs(){return d.getSharedPreferences("float",0);}
    boolean enabled(){return prefs().getBoolean("on",false)&&Settings.canDrawOverlays(d);}
    boolean lyrics(){return bar!=null&&expanded;}
    void enable(boolean on){
        prefs().edit().putBoolean("on",on).apply();
        refresh();d.notifyUi(on?"Control flotante activado":"Control flotante desactivado");
    }
    void background(boolean b){outside=b;refresh();}
    void close(){
        d.main.removeCallbacks(pulse);
        if(bar!=null)try{wm.removeViewImmediate(bar);}catch(RuntimeException ignored){}
        bar=null;expanded=false;seeking=false;cover=null;
    }
    String key(){return landscape?"wide":"tall";}
    void bounds(){
        var m=d.getResources().getDisplayMetrics();
        width=m.widthPixels;height=m.heightPixels;
        if(android.os.Build.VERSION.SDK_INT>=30){
            var metrics=wm.getCurrentWindowMetrics();
            var safe=metrics.getWindowInsets().getInsetsIgnoringVisibility(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
            width=metrics.getBounds().width()-safe.left-safe.right;
            height=metrics.getBounds().height()-safe.top-safe.bottom;
        }
        landscape=width>height;
    }
    void relocate(){
        params.x=prefs().getInt(key()+"x",dp(14));
        params.y=prefs().getInt(key()+"y",dp(170));
    }
    void fit(){
        if(bar==null)return;
        params.x=Math.max(0,Math.min(width-params.width,params.x));
        params.y=Math.max(0,Math.min(height-params.height,params.y));
        if(bar.isAttachedToWindow())try{wm.updateViewLayout(bar,params);}catch(RuntimeException e){close();}
    }
    final View.OnTouchListener move=new View.OnTouchListener(){
        float x,y;int px,py;boolean dragged;
        public boolean onTouch(View v,MotionEvent e){
            if(bar==null)return true;
            switch(e.getActionMasked()){
                case MotionEvent.ACTION_DOWN -> {x=e.getRawX();y=e.getRawY();px=params.x;py=params.y;dragged=false;}
                case MotionEvent.ACTION_MOVE -> {
                    int dx=Math.round(e.getRawX()-x),dy=Math.round(e.getRawY()-y);
                    if(dragged||Math.abs(dx)+Math.abs(dy)>dp(6)){dragged=true;params.x=px+dx;params.y=py+dy;fit();}
                }
                case MotionEvent.ACTION_UP -> {
                    if(!dragged)v.performClick();
                    else prefs().edit().putInt(key()+"x",params.x).putInt(key()+"y",params.y).apply();
                }
            }
            return true;
        }
    };
    GradientDrawable surface(int radius,int... colors){
        var bg=new GradientDrawable(GradientDrawable.Orientation.TL_BR,colors);
        bg.setCornerRadius(dp(radius));bg.setStroke(dp(1),0x66ffe4d9);return bg;
    }
    final class Cover extends View {
        final Paint p=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
        final android.graphics.drawable.Drawable badge=d.getDrawable(R.drawable.cat_notice);
        final Rect source=new Rect();
        final RectF box=new RectF();
        final Path clip=new Path();
        float fraction;
        Cover(){
            super(FloatControls.this.d);
            setContentDescription(expanded?"Minimizar reproductor":"Abrir reproductor");
            setOnTouchListener(move);
            setOnClickListener(v->{
                expanded=!expanded;
                if(!expanded)relocate();
                FloatControls.this.layout(true);fit();d.verses.refresh();
            });
        }
        @Override protected void onDraw(Canvas c){
            float w=getWidth(),r=expanded?dp(13):w/2,pad=expanded?0:dp(3);
            box.set(pad,pad,w-pad,w-pad);
            clip.reset();clip.addRoundRect(box,r,r,Path.Direction.CW);
            c.save();c.clipPath(clip);c.drawColor(0xff362433);
            Bitmap b=NowWidget.art;
            p.setStyle(Paint.Style.FILL);
            if(b!=null&&!b.isRecycled()){
                int s=Math.min(b.getWidth(),b.getHeight()),x=(b.getWidth()-s)/2,y=(b.getHeight()-s)/2;
                source.set(x,y,x+s,y+s);c.drawBitmap(b,source,box,p);
            }else{
                p.setTextSize(w*.48f);p.setColor(WHITE);p.setTextAlign(Paint.Align.CENTER);c.drawText("♫",w/2,w*.66f,p);
            }
            if(expanded){
                int side=Math.round(w*.26f),a=(int)w-side-dp(4);
                p.setColor(0x99150e1c);c.drawCircle(a+side*.5f,a+side*.5f,side*.52f,p);
                badge.setBounds(a,a,a+side,a+side);badge.draw(c);
            }
            c.restore();
            if(!expanded){
                p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(dp(3));p.setStrokeCap(Paint.Cap.ROUND);
                p.setColor(0x55ffffff);c.drawOval(box,p);p.setColor(PEACH);c.drawArc(box,-90,360*fraction,false,p);
            }
        }
    }
    LinearLayout row(LinearLayout parent,int h){
        LinearLayout r=new LinearLayout(d);r.setGravity(Gravity.CENTER_VERTICAL);parent.addView(r,-1,h);return r;
    }
    TextView text(LinearLayout parent,int size,int color,boolean bold){
        TextView v=new TextView(d);v.setTextSize(size);v.setTextColor(color);v.setSingleLine();v.setEllipsize(TextUtils.TruncateAt.END);
        if(bold)v.setTypeface(Typeface.DEFAULT_BOLD);
        parent.addView(v,-1,-2);return v;
    }
    void command(String action,long value){
        try{d.command(action,new JSONObject().put("ms",value));refresh();}catch(Exception ignored){}
    }
    ImageButton control(LinearLayout parent,int res,String name,String cmd){
        var b=new ImageButton(d);b.setImageResource(res);b.setContentDescription(name);
        b.setBackgroundColor(0);b.setScaleType(ImageView.ScaleType.FIT_CENTER);
        int pad=dp(cmd.equals("toggle")?8:10);b.setPadding(pad,pad,pad,pad);
        b.setOnClickListener(v->command(cmd,0));
        parent.addView(b,new LinearLayout.LayoutParams(0,-1,1));return b;
    }
    SeekBar slider(boolean music){
        SeekBar b=new SeekBar(d);b.setMax(music?1000:100);
        b.setContentDescription(music?"Posición de la canción":"Volumen independiente de Nextbox");
        var tint=android.content.res.ColorStateList.valueOf(PEACH);
        b.setProgressTintList(tint);b.setThumbTintList(tint);
        b.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(0x55ffffff));
        b.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            String track;
            public void onStartTrackingTouch(SeekBar v){if(music){seeking=true;track=d.current();}}
            public void onProgressChanged(SeekBar v,int value,boolean user){
                if(!user)return;
                if(music){
                    long ms=Math.max(0,d.player.getDuration())*value/1000;
                    clock.setText(VerseWidget.Sync.time(ms));
                    if(!seeking)command("seek",ms);
                }else d.mix.change(value);
            }
            public void onStopTrackingTouch(SeekBar v){
                if(!music)return;
                seeking=false;
                if(d.current().equals(track)&&d.player.getDuration()>0)command("seek",d.player.getDuration()*v.getProgress()/1000);
            }
        });return b;
    }
    void layout(boolean animate){
        bar.removeAllViews();seeking=false;cover=new Cover();
        params.width=params.height=dp(58);
        bar.setPadding(0,0,0,0);bar.setBackground(null);
        if(!expanded)bar.addView(cover,-1,-1);
        else{
            params.width=Math.min(width,dp(landscape?398:348));
            params.height=Math.min(height,dp(landscape?256:338));
            int pad=dp(landscape?9:15),unit=Math.min(dp(landscape?42:48),Math.max(dp(28),(params.height-2*pad)/5));
            int hero=params.height-pad*2-unit*3;
            bar.setBackground(surface(28,0xf56a3d50,0xf522192a,0xf640263a));
            bar.setPadding(dp(14),pad,dp(14),pad);
            LinearLayout top=row(bar,hero);top.setOnTouchListener(move);
            var album=new LinearLayout(d);album.setOrientation(LinearLayout.VERTICAL);
            int side=Math.min(hero-(landscape?0:dp(44)),params.width/3);
            side=Math.max(dp(38),side);
            top.addView(album,side,hero);album.addView(cover,side,side);
            var lyrics=new LinearLayout(d);lyrics.setOrientation(LinearLayout.VERTICAL);lyrics.setGravity(Gravity.CENTER_VERTICAL);
            lyrics.setPadding(dp(13),0,0,0);top.addView(lyrics,new LinearLayout.LayoutParams(0,-1,1));
            if(landscape){
                title=text(lyrics,14,WHITE,true);artist=text(lyrics,12,0xffe4cbd1,false);
            }else{
                title=text(album,15,WHITE,true);artist=text(album,12,0xffe4cbd1,false);
            }
            above=text(lyrics,13,0xffcdbdc6,false);
            line=text(lyrics,landscape?15:17,WHITE,true);line.setSingleLine(false);line.setMaxLines(landscape?1:3);
            below=text(lyrics,13,0xffcdbdc6,false);
            if(landscape&&hero<dp(103)){above.setVisibility(View.GONE);below.setVisibility(View.GONE);}
            LinearLayout time=row(bar,unit);
            progress=slider(true);time.addView(progress,new LinearLayout.LayoutParams(0,-1,1));
            clock=text(time,11,WHITE,false);clock.setLayoutParams(new LinearLayout.LayoutParams(-2,-2));
            var keys=row(bar,unit);
            shuffle=control(keys,R.drawable.float_shuffle,"Aleatorio","shuffle");
            prev=control(keys,android.R.drawable.ic_media_previous,"Anterior","prev");
            toggle=control(keys,android.R.drawable.ic_media_play,"Reproducir","toggle");
            toggle.setBackground(surface(30,PEACH,0xffffc2aa));toggle.setColorFilter(0xff271622);
            next=control(keys,android.R.drawable.ic_media_next,"Siguiente","next");
            repeat=control(keys,R.drawable.repeat_off,"Repetir","repeat");
            var vol=row(bar,unit);var speaker=new ImageView(d);
            speaker.setImageResource(android.R.drawable.ic_lock_silent_mode_off);speaker.setColorFilter(WHITE);
            vol.addView(speaker,dp(22),dp(22));volume=slider(false);vol.addView(volume,new LinearLayout.LayoutParams(0,-1,1));
            percent=text(vol,13,WHITE,true);percent.setLayoutParams(new LinearLayout.LayoutParams(dp(48),-2));
        }
        if(animate){
            bar.animate().cancel();bar.setScaleX(.78f);bar.setScaleY(.78f);bar.setAlpha(.65f);
            bar.animate().scaleX(1).scaleY(1).alpha(1).setDuration(245).setInterpolator(new android.view.animation.OvershootInterpolator(.85f)).start();
        }
        update();
    }
    void update(){
        if(bar==null)return;
        var p=d.player;long duration=p.getDuration(),pos=Math.max(0,p.getCurrentPosition());
        cover.fraction=duration>0?Math.min(1f,(float)pos/duration):0;cover.invalidate();
        if(!expanded)return;
        var meta=p.getMediaMetadata();title.setText(meta.title);artist.setText(meta.artist);
        boolean live=d.liveRadio(),play=p.getPlayWhenReady()&&p.getPlaybackState()!=androidx.media3.common.Player.STATE_ENDED;
        toggle.setContentDescription(play?"Pausar":"Reproducir");toggle.setImageResource(play?android.R.drawable.ic_media_pause:android.R.drawable.ic_media_play);
        int mode=p.getRepeatMode();repeat.setImageResource(mode==1?R.drawable.repeat_one:mode==2?R.drawable.repeat_all:R.drawable.repeat_off);
        repeat.setContentDescription(mode==1?"Repetir una":mode==2?"Repetir todas":"Repetición desactivada");
        for(var b:new ImageButton[]{prev,next,repeat,shuffle}){
            boolean show=!live&&(p.getMediaItemCount()>1||b==repeat);
            b.setVisibility(show?View.VISIBLE:View.GONE);
            b.setColorFilter((b==repeat&&mode!=0)||(b==shuffle&&p.getShuffleModeEnabled())?PEACH:WHITE);
        }
        progress.setVisibility(!live&&duration>0&&p.isCurrentMediaItemSeekable()?View.VISIBLE:View.GONE);
        if(!seeking){
            progress.setProgress(Math.round(cover.fraction*1000));
            clock.setText(live?"En directo":VerseWidget.Sync.time(pos)+" / "+VerseWidget.Sync.time(Math.max(0,duration)));
        }
        volume.setProgress(d.mix.level());percent.setText(d.mix.level()+" %");
        var v=d.verses;long ms=pos+v.offset;
        var active=v.lines.floorEntry(ms);
        var before=active==null?null:v.lines.lowerEntry(active.getKey());
        var after=v.lines.higherEntry(ms);
        String now=live?"En directo":active!=null?active.getValue():v.lines.isEmpty()?v.fallback:"···";
        if(!TextUtils.equals(now,line.getText())){
            line.setText(now);line.setTranslationY(dp(6));line.setAlpha(.4f);
            line.animate().translationY(0).alpha(1).setDuration(220).start();
        }
        above.setText(before==null?"":before.getValue());below.setText(after==null?"":after.getValue());
    }
    final Runnable pulse=new Runnable(){public void run(){
        if(bar==null)return;
        update();d.main.postDelayed(this,expanded?350:1100);
    }};
    void refresh(){
        if(!outside||d.current().isEmpty()||!enabled()){close();return;}
        if(bar!=null){update();return;}
        wm=d.getSystemService(WindowManager.class);
        params=new WindowManager.LayoutParams(-2,-2,WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,PixelFormat.TRANSLUCENT);
        params.gravity=Gravity.TOP|Gravity.LEFT;
        bar=new LinearLayout(d){
            @Override protected void onConfigurationChanged(Configuration config){
                super.onConfigurationChanged(config);
                post(()->{if(bar==this){bounds();relocate();FloatControls.this.layout(false);fit();}});
            }
        };
        bar.setOrientation(LinearLayout.VERTICAL);bounds();relocate();layout(false);fit();
        try{wm.addView(bar,params);d.main.postDelayed(pulse,400);}catch(RuntimeException e){close();}
    }
}
