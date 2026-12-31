package io.github.boxhibi.nyxbox;

import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.view.*;
import android.view.inputmethod.*;
import android.widget.*;
import android.provider.Settings;
import android.text.TextUtils;
import org.json.*;
import java.util.concurrent.*;

/** Only the exact bounds of an active control get a touch window. No full-screen overlay. */
final class FloatControls {
    final Deck d;
    static final int WHITE=0xffffffff;
    final Panel floating=new Panel(false),island=new Panel(true);
    final ThreadPoolExecutor worker=new ThreadPoolExecutor(2,2,20,TimeUnit.SECONDS,
        new LinkedBlockingQueue<>(2),new ThreadPoolExecutor.DiscardOldestPolicy());
    boolean outside;
    final CoverStore thumbs=new CoverStore();
    final ThreadPoolExecutor images=new ThreadPoolExecutor(2,2,10,TimeUnit.SECONDS,
        new LinkedBlockingQueue<>(24),new ThreadPoolExecutor.DiscardOldestPolicy());
    Panel preview;
    void adjust(String id,String key,int value){
        if(preview==null||preview!=panel(id)||preview.bar==null||preview.expanded)return;
        if(!key.matches("scale|opacity|x|y"))return;
        preview.temp=key;
        preview.tempValue=switch(key){
            case "scale" -> clamp(value,80,135);
            case "opacity" -> clamp(value,52,98);
            case "x" -> clamp(value,-180,180);
            default -> clamp(value,-24,100);
        };
        preview.layout(false);
        preview.temp="";
    }
    final Runnable endPreview=()->{preview=null;refresh();};
    void preview(String id){
        d.main.removeCallbacks(endPreview);
        preview=id.isEmpty()?null:panel(id);
        if(preview!=null)d.main.postDelayed(endPreview,60000);
        refresh();
    }
    int accent=0xff6df3c8;
    FloatControls(Deck service){d=service;worker.allowCoreThreadTimeOut(true);images.allowCoreThreadTimeOut(true);}
    int dp(int x){return Math.round(d.getResources().getDisplayMetrics().density*x);}
    SharedPreferences prefs(){return d.getSharedPreferences("float",0);}
    Panel panel(String id){return "island".equals(id)?island:floating;}
    boolean enabled(){return floating.active();}
    boolean lyrics(){return floating.showLyrics()||island.showLyrics();}
    static int clamp(int value,int min,int max){return Math.max(min,Math.min(value,max));}
    static String words(String text){
        return java.text.Normalizer.normalize(text,java.text.Normalizer.Form.NFD)
            .replaceAll("\\p{M}+","").toLowerCase(java.util.Locale.ROOT)
            .replaceAll("[^\\p{L}\\p{N}]+"," ").trim();
    }
    static void appendSongs(JSONArray out,java.util.Set<String> seen,JSONArray rows,String[] tokens){
        if(rows==null)return;
        for(int i=0;i<rows.length()&&out.length()<100&&!Thread.currentThread().isInterrupted();i++){
            JSONObject t=rows.optJSONObject(i);
            if(t==null||!"song".equals(t.optString("kind","song")))continue;
            String id=t.optString("id");
            if(id.isEmpty()||seen.contains(id))continue;
            if(tokens!=null){
                String value=words(t.optString("title")+" "+t.optString("artist"));
                boolean match=true;
                for(String token:tokens)if(!value.contains(token)){match=false;break;}
                if(!match)continue;
            }
            seen.add(id);out.put(t);
        }
    }
    void setEnabled(String id,boolean on){
        Panel p=panel(id);
        prefs().edit().putBoolean(p.prefix+"on",on).apply();
        refresh();
        d.notifyUi((p.camera?"Isla dinámica":"Reproductor flotante")+(on?" · Activado":" · Desactivado"));
    }
    void theme(String color){
        if(!color.matches("#[0-9a-fA-F]{6}"))return;
        int value=Color.parseColor(color);
        accent=Color.luminance(value)<.3f?0xff6df3c8:value;
    }
    void setting(String id,String k,JSONObject data){
        String prefix=panel(id).prefix;
        var edit=prefs().edit();int n=data.optInt("value");
        switch(k){
            case "auto","motion","hide","glass","below" -> edit.putBoolean(prefix+k,data.optBoolean("value"));
            case "scale" -> edit.putInt(prefix+k,clamp(n,80,135));
            case "opacity" -> edit.putInt(prefix+k,clamp(n,52,98));
            case "x" -> edit.putInt(prefix+k,clamp(n,-180,180));
            case "y" -> edit.putInt(prefix+k,clamp(n,-24,100));
            case "reset" -> {
                for(String key:new String[]{"auto","motion","hide","glass","below","scale","opacity","x","y","widex","widey","tallx","tally"})edit.remove(prefix+key);
            }
            default -> {return;}
        }
        edit.apply();panel(id).remove();refresh();
    }
    JSONObject options(){
        JSONObject out=new JSONObject();
        try{for(Panel p:new Panel[]{floating,island}){
            JSONObject o=new JSONObject().put("on",p.active());
            for(String k:new String[]{"glass","auto","motion","hide","below"})o.put(k,p.flag(k));
            for(String k:new String[]{"scale","opacity","x","y"})o.put(k,p.number(k));
            out.put(p.camera?"island":"floating",o);
        }}catch(JSONException ignored){}
        return out;
    }
    void background(boolean b){outside=b;preview("");}
    void refresh(){floating.refresh();island.refresh();}
    void close(){floating.remove();island.remove();worker.shutdownNow();images.shutdownNow();thumbs.stop();d.main.removeCallbacks(endPreview);}
    final class Panel {
        final boolean camera;
        final String prefix;
        Panel(boolean cam){camera=cam;prefix=cam?"island.":"";}
        boolean active(){return prefs().getBoolean(prefix+"on",false)&&Settings.canDrawOverlays(d);}
        boolean flag(String k){return prefs().getBoolean(prefix+k,!k.equals("hide"));}
        String temp="";
        int tempValue;
        int number(String k){return k.equals(temp)?tempValue:prefs().getInt(prefix+k,k.equals("scale")?100:k.equals("opacity")?86:0);}
        boolean showLyrics(){return bar!=null&&expanded&&mode.equals("now");}
        WindowManager.LayoutParams params;
        WindowManager wm;
        LinearLayout bar;
        boolean expanded,landscape,seeking,volOpen;
        int width,height,top,bottom,cx,cy,lens,serial,pillY;
        String mode="now";
        Cover cover;
        TextView title,artist,above,line,below,clock,percent,heart;
        ImageButton toggle,shuffle,repeat,prev,next;
        SeekBar progress,volume;
        View waves;
        Future<?> task;
        EditText query;
        ListView list;
        TextView feedback;
        String requested="";
        final Runnable autoSearch=()->search(false);
        void stopSearch(){
            d.main.removeCallbacks(autoSearch);requested="";
            serial++;if(task!=null)task.cancel(true);task=null;
        }
        void cancel(){
            stopSearch();
            if(query!=null&&bar!=null)d.getSystemService(InputMethodManager.class).hideSoftInputFromWindow(bar.getWindowToken(),0);
            query=null;list=null;feedback=null;
        }
        void remove(){
            d.main.removeCallbacks(pulse);cancel();
            if(bar!=null)try{wm.removeViewImmediate(bar);}catch(RuntimeException ignored){}
            bar=null;expanded=false;seeking=false;volOpen=false;cover=null;waves=null;mode="now";
        }
        String key(){return landscape?"wide":"tall";}
        void bounds(){
            var m=d.getResources().getDisplayMetrics();
            width=m.widthPixels;height=m.heightPixels;top=bottom=lens=0;
            if(Build.VERSION.SDK_INT>=30){
                var metrics=wm.getCurrentWindowMetrics();var insets=metrics.getWindowInsets();
                var safe=insets.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                width=metrics.getBounds().width();height=metrics.getBounds().height();
                if(camera){
                    top=safe.top;bottom=safe.bottom;
                    var cut=insets.getDisplayCutout();
                    cx=width/2;cy=Math.max(dp(18),top/2);
                    if(flag("auto")&&cut!=null&&width<=height){
                        for(Rect r:cut.getBoundingRects())if(r.top<=top&&r.bottom<dp(92)&&r.width()<width/2){
                            cx=r.centerX();cy=r.centerY();lens=r.width();break;
                        }
                    }
                }else{width-=safe.left+safe.right;height-=safe.top+safe.bottom;}
            }else{
                cx=width/2;cy=dp(20);
                if(camera){
                    int res=d.getResources().getIdentifier("status_bar_height","dimen","android");
                    top=res==0?dp(32):d.getResources().getDimensionPixelSize(res);
                }
            }
            landscape=width>height;
        }
        void relocate(){
            if(camera){
                params.x=(landscape?width/2:cx)-params.width/2+dp(number("x"));
                params.y=expanded?Math.max(top+dp(3),cy+dp(21+number("y"))):pillY;
                if(expanded&&mode.equals("search"))params.y=top;
            }else{
                params.x=prefs().getInt(key()+"x",dp(14));
                params.y=mode.equals("search")?dp(6):prefs().getInt(key()+"y",dp(170));
            }
        }
        void fit(){
            if(bar==null)return;
            params.x=clamp(params.x,0,width-params.width);
            params.y=clamp(params.y,0,height-bottom-params.height);
            if(bar.isAttachedToWindow())try{wm.updateViewLayout(bar,params);}catch(RuntimeException e){remove();}
        }
        void open(String page){
            if(bar==null)return;
            Panel other=camera?floating:island;
            if(other.expanded)other.collapse();
            expanded=true;mode=page;layout(true);d.verses.refresh();
        }
        void collapse(){
            if(bar==null||!expanded)return;
            expanded=false;mode="now";volOpen=false;layout(true);d.verses.refresh();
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
            bg.setCornerRadius(dp(radius));bg.setStroke(dp(1),0x52ffffff);return bg;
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
                if(!camera)setOnTouchListener(move);
                setOnClickListener(v->{
                    if(expanded)collapse();else open("now");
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
                if(!expanded&&!camera){
                    p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(dp(3));p.setStrokeCap(Paint.Cap.ROUND);
                    p.setColor(0x55ffffff);c.drawOval(box,p);p.setColor(accent);c.drawArc(box,-90,360*fraction,false,p);
                }
            }
        }
        LinearLayout row(LinearLayout parent,int h){
            LinearLayout r=new LinearLayout(d);r.setGravity(Gravity.CENTER_VERTICAL);parent.addView(r,-1,h);return r;
        }
        TextView text(LinearLayout parent,int size,int color,boolean bold){
            TextView v=new TextView(d);v.setTextSize(size);v.setTextColor(color);v.setSingleLine();v.setEllipsize(TextUtils.TruncateAt.END);
            v.setIncludeFontPadding(true);v.setLetterSpacing(bold?-0.018f:0f);
            v.setTypeface(Typeface.create(bold?"sans-serif-medium":"sans-serif",Typeface.NORMAL));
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
            var tint=android.content.res.ColorStateList.valueOf(accent);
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
                    }else{d.mix.change(value);percent.setText(value+" %");}
                }
                public void onStopTrackingTouch(SeekBar v){
                    if(!music)return;
                    seeking=false;
                    if(d.current().equals(track)&&d.player.getDuration()>0)command("seek",d.player.getDuration()*v.getProgress()/1000);
                }
            });return b;
        }
        TextView chip(LinearLayout parent,String label,String desc,boolean on,View.OnClickListener click){
            TextView b=text(parent,13,on?accent:WHITE,true);b.setGravity(Gravity.CENTER);
            b.setText(label);b.setContentDescription(desc);b.setOnClickListener(click);
            if(on)b.setBackground(surface(22,0x22ffffff,0x10ffffff));
            var lp=new LinearLayout.LayoutParams(0,-1,1);lp.setMargins(dp(1),dp(2),dp(1),dp(2));b.setLayoutParams(lp);
            return b;
        }
        void compact(){
            int scale=number("scale");
            if(!camera){
                params.width=params.height=dp(58*scale/100);
                bar.setBackground(null);bar.addView(cover,-1,-1);return;
            }
            // SystemUI can consume all touches above the status inset. Keep a visible
            // grip in the app area. Do not place a full-width touch window over the shade.
            int safe=Math.max(top,dp(24));
            int offset=dp(number("x"));
            int corridor=Math.min(Math.round(width*.205f),dp(100))-2*Math.abs(cx+offset-width/2);
            boolean detached=flag("below")||lens==0&&flag("auto")||landscape||corridor<Math.max(dp(62),lens+dp(45));
            int wanted=dp(82*scale/100);
            params.width=detached?Math.min(width,Math.max(dp(78),wanted)):
                Math.min(corridor,Math.max(Math.max(dp(62),lens+dp(45)),wanted));
            int h=dp(32);
            pillY=detached?safe+dp(3+Math.max(0,number("y"))):Math.max(0,cy-h/2+dp(number("y")));
            boolean grip=pillY<safe;
            params.height=grip?Math.max(h+dp(15),safe-pillY+dp(35)):dp(46);
            bar.setBackground(surface(23,0xff060609,0xff010103));
            bar.setContentDescription("Isla dinámica · abrir controles de música");
            bar.setOnClickListener(v->open("now"));
            bar.setOnLongClickListener(v->{open("now");return true;});
            var pill=row(bar,grip?h:-1);
            int side=Math.min(dp(25),(params.width-(detached?0:lens)-dp(6))/2);
            pill.setPadding(dp(3),0,dp(3),0);
            cover.setOnClickListener(null);cover.setClickable(false);
            cover.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            pill.addView(cover,side,side);
            pill.addView(new Space(d),new LinearLayout.LayoutParams(0,1,1));
            waves=new View(d){
                final Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG);
                @Override protected void onDraw(Canvas canvas){
                    ink.setColor(accent);ink.setStrokeCap(Paint.Cap.ROUND);ink.setStrokeWidth(dp(2));
                    boolean animate=d.player.isPlaying()&&flag("motion");
                    double phase=animate?android.os.SystemClock.uptimeMillis()/160.0:0;
                    for(int i=0;i<5;i++){
                        float x=(i+1)*getWidth()/6f,h=dp(2)+(d.player.isPlaying()?dp(6)*(float)Math.abs(Math.sin(phase+i*.85)):0);
                        canvas.drawLine(x,getHeight()/2f-h,x,getHeight()/2f+h,ink);
                    }
                    if(animate&&isShown())postInvalidateDelayed(65);
                }
            };
            pill.addView(waves,side,dp(26));
            if(grip){
                bar.addView(new View(d){
                    final Paint pen=new Paint(Paint.ANTI_ALIAS_FLAG);
                    @Override protected void onDraw(Canvas c){
                        float x=getWidth()/2f,y=getHeight()-dp(14);
                        pen.setColor(0xffe1e2e7);pen.setStrokeCap(Paint.Cap.ROUND);pen.setStrokeWidth(dp(2));
                        c.drawLine(x-dp(10),y,x+dp(10),y,pen);

                    }
                },-1,-1);
            }
        }
        void layout(boolean animate){
            cancel();bar.removeAllViews();seeking=false;
            bar.setOnClickListener(null);bar.setOnLongClickListener(null);
            bar.setLongClickable(false);bar.setClickable(false);bar.setContentDescription(null);
            waves=null;cover=new Cover();
            bar.setPadding(0,0,0,0);
            boolean search=mode.equals("search");
            params.flags|=WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
            if(search)params.flags&=~WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
            if(!expanded)compact();
            else{
                boolean playing=mode.equals("now");
                int usable=height-top-bottom-dp(12);
                params.width=Math.min(width,dp(372));
                params.height=Math.min(usable,dp(playing?(volOpen?410:362):(search?344:416)));
                int pad=dp(10);
                int alpha=flag("glass")?number("opacity")*255/100:255;
                int tint=Color.rgb(18+Color.red(accent)/7,20+Color.green(accent)/7,28+Color.blue(accent)/7);
                bar.setBackground(surface(29,Color.argb(alpha,Color.red(tint),Color.green(tint),Color.blue(tint)),
                    (alpha<<24)|0x10131c,(alpha<<24)|0x1e212c));
                bar.setPadding(dp(13),pad,dp(13),pad);
                int unit=Math.min(dp(46),Math.max(dp(30),(params.height-pad*2)/(playing&&volOpen?7:6)));
                var topRow=row(bar,unit+dp(10));
                int art=unit+dp(5);topRow.addView(cover,art,art);
                var names=new LinearLayout(d);names.setOrientation(LinearLayout.VERTICAL);names.setGravity(Gravity.CENTER_VERTICAL);
                names.setPadding(dp(10),0,dp(3),0);topRow.addView(names,new LinearLayout.LayoutParams(0,-1,1));
                if(!camera)names.setOnTouchListener(move);
                title=text(names,17,WHITE,true);artist=text(names,13,0xffcbd3df,false);
                artist.setPadding(0,dp(3),0,0);
                heart=chip(topRow,"♡","Favorito",false,v->{try{d.browser.toggleFavorite();update();}catch(Exception e){notice("No se pudo cambiar el favorito");}});
                heart.setTextSize(24);heart.setLayoutParams(new LinearLayout.LayoutParams(dp(42),-1));
                TextView fold=chip(topRow,"−","Minimizar",false,v->collapse());fold.setTextSize(21);fold.setLayoutParams(new LinearLayout.LayoutParams(dp(35),-1));
                if(playing)transport(unit);else library(unit);
                var tabs=row(bar,unit);
                chip(tabs,"Sonando","Reproducción",playing,v->open("now"));
                chip(tabs,"Buscar","Buscar canciones",search,v->open("search"));
                chip(tabs,"Biblioteca","Biblioteca",!playing&&!search,v->open("library"));
            }
            relocate();fit();if(bar==null)return;
            if(animate&&flag("motion")){
                bar.animate().cancel();bar.setScaleX(.93f);bar.setScaleY(.91f);bar.setAlpha(.7f);
                bar.animate().scaleX(1).scaleY(1).alpha(1).setDuration(210).setInterpolator(new android.view.animation.OvershootInterpolator(.55f)).start();
            }
            update();
        }
        void transport(int unit){
            var lyrics=new LinearLayout(d);lyrics.setOrientation(LinearLayout.VERTICAL);lyrics.setGravity(Gravity.CENTER_VERTICAL);
            lyrics.setPadding(dp(10),0,dp(10),0);
            lyrics.setBackground(surface(18,0x16ffffff,0x0dffffff));
            var lp=new LinearLayout.LayoutParams(-1,0,1);lp.setMargins(0,dp(5),0,0);bar.addView(lyrics,lp);
            int room=params.height-dp(29)-unit*(volOpen?5:4);
            boolean shortView=room<dp(102)||d.getResources().getConfiguration().fontScale>1.25f;
            above=text(lyrics,13,0xffc7c9d5,false);
            line=text(lyrics,shortView?16:18,accent,true);
            below=text(lyrics,13,0xffc7c9d5,false);
            above.setGravity(Gravity.CENTER);below.setGravity(Gravity.CENTER);line.setGravity(Gravity.CENTER);
            line.setSingleLine(false);line.setMaxLines(room<dp(54)?1:room>=dp(126)?3:2);
            line.setEllipsize(TextUtils.TruncateAt.END);line.setLineSpacing(dp(2),1);
            line.setPadding(0,dp(5),0,dp(5));line.setTypeface(Typeface.DEFAULT_BOLD);
            if(shortView){above.setVisibility(View.GONE);below.setVisibility(View.GONE);}
            LinearLayout time=row(bar,unit-dp(6));
            progress=slider(true);time.addView(progress,new LinearLayout.LayoutParams(0,-1,1));
            clock=text(time,11,WHITE,false);clock.setLayoutParams(new LinearLayout.LayoutParams(-2,-2));
            var keys=row(bar,unit);
            shuffle=control(keys,R.drawable.float_shuffle,"Aleatorio","shuffle");
            prev=control(keys,android.R.drawable.ic_media_previous,"Anterior","prev");
            toggle=control(keys,android.R.drawable.ic_media_play,"Reproducir","toggle");
            toggle.setBackground(surface(28,accent,accent));toggle.setColorFilter(0xff101820);
            next=control(keys,android.R.drawable.ic_media_next,"Siguiente","next");
            repeat=control(keys,R.drawable.repeat_off,"Repetir","repeat");
            var speaker=control(keys,android.R.drawable.ic_lock_silent_mode_off,volOpen?"Ocultar volumen":"Mostrar volumen","volume");
            speaker.setColorFilter(volOpen?accent:WHITE);
            speaker.setOnClickListener(v->{volOpen=!volOpen;layout(false);});
            if(volOpen){
                var vol=row(bar,unit);volume=slider(false);vol.addView(volume,new LinearLayout.LayoutParams(0,-1,1));
                percent=text(vol,13,WHITE,true);percent.setLayoutParams(new LinearLayout.LayoutParams(dp(48),-2));
            }
        }
        void notice(String s){Toast.makeText(d,s,Toast.LENGTH_SHORT).show();}
        void library(int unit){
            if(mode.equals("search")){
                var row=row(bar,unit);
                query=new EditText(d);query.setHint("Canción o artista");query.setTextColor(WHITE);query.setHintTextColor(0xffbdc8cd);
                query.setSingleLine(true);query.setTextSize(15);query.setImeOptions(EditorInfo.IME_ACTION_SEARCH|EditorInfo.IME_FLAG_NO_EXTRACT_UI);
                query.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
                query.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(180)});
                row.addView(query,new LinearLayout.LayoutParams(0,-1,1));
                var go=chip(row,"Buscar","Buscar",true,v->search(true));go.setLayoutParams(new LinearLayout.LayoutParams(dp(75),-1));
                query.setOnEditorActionListener((v,id,event)->{
                    if(id==EditorInfo.IME_ACTION_SEARCH||event!=null&&event.getKeyCode()==KeyEvent.KEYCODE_ENTER&&event.getAction()==KeyEvent.ACTION_DOWN){search(true);return true;}
                    return false;
                });
                EditText input=query;
                input.addTextChangedListener(new android.text.TextWatcher(){
                    public void onTextChanged(CharSequence s,int start,int before,int count){}
                    public void beforeTextChanged(CharSequence s,int start,int count,int after){}
                    public void afterTextChanged(android.text.Editable s){
                        if(query!=input||feedback==null)return;
                        stopSearch();list.setAdapter(null);
                        String value=s.toString().trim();
                        feedback.setText(value.isEmpty()?"Busca en tu música y en el catálogo":"Pulsa Buscar o sigue escribiendo");
                        if(value.length()>=2)d.main.postDelayed(autoSearch,440);
                    }
                });
                input.post(()->{if(input==query&&input.requestFocus())d.getSystemService(InputMethodManager.class).showSoftInput(input,InputMethodManager.SHOW_IMPLICIT);});
            }else{
                var groups=row(bar,unit);
                String[] modes={"library","likes","lists","queue"},labels={"Archivos","Favoritos","Listas","Cola"};
                for(int i=0;i<modes.length;i++){
                    String target=modes[i];chip(groups,labels[i],labels[i],mode.equals(target),v->open(target));
                }
            }
            feedback=text(bar,12,0xffc3d1d0,false);feedback.setGravity(Gravity.CENTER);
            feedback.setLayoutParams(new LinearLayout.LayoutParams(-1,dp(28)));
            list=new ListView(d);list.setDividerHeight(0);bar.addView(list,new LinearLayout.LayoutParams(-1,0,1));
            if(mode.equals("search"))feedback.setText("Busca en tu música y en la fuente elegida");
            else if(mode.equals("queue"))render(d.queue(),false,true);
            else load(mode,"");
        }
        void search(boolean submit){
            if(query==null)return;
            d.main.removeCallbacks(autoSearch);
            String q=query.getText().toString().trim();
            if(q.isEmpty()){feedback.setText("Escribe una canción o artista");return;}
            if(submit)d.getSystemService(InputMethodManager.class).hideSoftInputFromWindow(query.getWindowToken(),0);
            if(q.equals(requested)&&task!=null&&!task.isDone())return;
            requested=q;load("search",q);
        }
        void findSongs(int token,String q){
            String source=d.prefs.getString("voiceSource","yt");
            String norm=words(q);
            String[] terms=norm.isEmpty()?new String[]{q}:norm.split(" ");
            var found=new JSONArray();var ids=new java.util.HashSet<String>();
            try{appendSongs(found,ids,d.vault.library(),terms);}catch(Exception ignored){}
            try{appendSongs(found,ids,new JSONArray(d.prefs.getString("voiceLikes","[]")),terms);}catch(Exception ignored){}
            if(Thread.currentThread().isInterrupted())return;
            try{
                var playlists=ProfileStore.open(d).playlists();
                for(int i=0;i<playlists.length()&&!Thread.currentThread().isInterrupted();i++){
                    var p=playlists.optJSONObject(i);
                    if(p!=null)appendSongs(found,ids,p.optJSONArray("tracks"),terms);
                }
            }catch(Exception ignored){}
            if(Thread.currentThread().isInterrupted())return;
            boolean local="local".equals(source);
            if(local||found.length()>0)d.main.post(()->{
                if(token!=serial||list==null)return;
                render(found,false,false);
                if(local&&found.length()==0)feedback.setText("Sin coincidencias en tu biblioteca");
                else if(!local)feedback.setText("Tu biblioteca · Buscando también en línea…");
            });
            if(local)return;
            try{
                // Text entry is literal. Do not strip voice commands or reject negative song titles.
                var remote=Catalog.search(q,source,"song");
                if(Thread.currentThread().isInterrupted())return;
                var combined=new JSONArray();
                appendSongs(combined,ids,remote,null);
                // Keep already visible rows in the same positions while the network finishes.
                var result=new JSONArray();
                for(int i=0;i<found.length();i++)result.put(found.opt(i));
                for(int i=0;i<combined.length();i++)result.put(combined.opt(i));
                d.main.post(()->{if(token==serial&&list!=null)render(result,false,false);});
            }catch(Exception|LinkageError error){
                d.main.post(()->{
                    if(token==serial&&feedback!=null)feedback.setText(found.length()==0?
                        "Catálogo sin respuesta · Pulsa Buscar para reintentar":"Solo tu biblioteca · Catálogo sin conexión");
                });
            }
        }
        void load(String source,String q){
            if(task!=null)task.cancel(true);
            int token=++serial;
            feedback.setText(source.equals("search")?"Buscando…":"Cargando…");list.setAdapter(null);
            task=worker.submit(()->{
                try{
                    if(source.equals("search")){findSongs(token,q);return;}
                    JSONArray data=switch(source){
                        case "likes" -> new JSONArray(d.prefs.getString("voiceLikes","[]"));
                        case "lists" -> ProfileStore.open(d).playlists();
                        default -> d.vault.library();
                    };
                    d.main.post(()->{if(serial==token&&bar!=null)render(data,source.equals("lists"),false);});
                }catch(Exception e){d.main.post(()->{if(serial==token&&feedback!=null)feedback.setText("No se pudo cargar. Inténtalo de nuevo.");});}
            });
        }
        void render(JSONArray data,boolean playlists,boolean queue){
            feedback.setText(data.length()==0?"Sin resultados":playlists?"Elige una lista":queue?"Toca una pista para saltar":"Toca para escuchar · Mantén para añadir");
            list.setAdapter(new BaseAdapter(){
                public int getCount(){return data.length();}
                public JSONObject getItem(int i){return data.optJSONObject(i);}
                public long getItemId(int i){return i;}
                public View getView(int i,View recycled,ViewGroup parent){
                    LinearLayout item=(LinearLayout)recycled;
                    if(item==null){
                        item=new LinearLayout(d);item.setOrientation(LinearLayout.HORIZONTAL);item.setGravity(Gravity.CENTER_VERTICAL);
                        item.setPadding(dp(10),dp(7),dp(10),dp(7));item.setMinimumHeight(dp(54));
                        var image=new ImageView(d);image.setScaleType(ImageView.ScaleType.CENTER_CROP);
                        image.setBackground(surface(10,0xff303442,0xff232635));image.setClipToOutline(true);
                        item.addView(image,dp(46),dp(46));
                        var names=new LinearLayout(d);names.setOrientation(LinearLayout.VERTICAL);
                        names.setPadding(dp(12),0,0,0);item.addView(names,new LinearLayout.LayoutParams(0,-2,1));
                        text(names,16,WHITE,true);text(names,13,0xffc5cbd2,false).setPadding(0,dp(2),0,0);
                    }
                    var t=getItem(i);if(t==null)t=new JSONObject();
                    var names=(LinearLayout)item.getChildAt(1);
                    var name=(TextView)names.getChildAt(0);
                    var image=(ImageView)item.getChildAt(0);
                    var tracks=t.optJSONArray("tracks");
                    JSONObject song=playlists&&tracks!=null?tracks.optJSONObject(0):t;
                    String url=song==null?"":DiscordPresence.artwork(song.optString("cover"),song.optString("id"));
                    image.setTag(url);image.setImageResource(R.drawable.cat_notice);
                    if(!url.isEmpty())images.execute(()->{
                        try{
                            Bitmap bmp=thumbs.thumbnail(android.net.Uri.parse(url));
                            if(bmp!=null)d.main.post(()->{if(url.equals(image.getTag()))image.setImageBitmap(bmp);});
                        }catch(Exception ignored){}
                    });
                    name.setText(t.optString(playlists?"name":"title","Sin título"));
                    name.setTextColor(d.current().equals(t.optString("id"))?accent:WHITE);
                    ((TextView)names.getChildAt(1)).setText(playlists?(tracks==null?0:tracks.length())+" canciones":t.optString("artist"));
                    return item;
                }
            });
            list.setOnItemClickListener((parent,v,i,id)->{
                try{
                    JSONObject selected=data.getJSONObject(i);
                    if(playlists){render(selected.getJSONArray("tracks"),false,false);return;}
                    if(queue){
                        JSONObject actual=d.at(i);
                        if(actual==null||!actual.getString("id").equals(selected.getString("id"))){render(d.queue(),false,true);return;}
                        d.command("skip",new JSONObject().put("i",i));
                    }else d.command("start",new JSONObject().put("queue",data).put("i",i));
                    open("now");
                }catch(Exception e){notice("La pista ya no está disponible");}
            });
            list.setOnItemLongClickListener((parent,v,i,id)->{
                if(playlists||queue)return false;
                try{d.command("enqueue",new JSONObject().put("song",data.getJSONObject(i)).put("next",true));feedback.setText("Se reproducirá después");}
                catch(Exception e){notice("No se pudo añadir a la cola");}
                return true;
            });
        }
        void update(){
            if(bar==null)return;
            var p=d.player;long duration=p.getDuration(),pos=Math.max(0,p.getCurrentPosition());
            cover.fraction=duration>0?Math.min(1f,(float)pos/duration):0;cover.invalidate();
            if(waves!=null)waves.invalidate();if(!expanded)return;
            var meta=p.getMediaMetadata();title.setText(meta.title);artist.setText(meta.artist);
            boolean live=d.liveRadio(),play=p.getPlayWhenReady()&&p.getPlaybackState()!=androidx.media3.common.Player.STATE_ENDED;
            heart.setVisibility(live?View.GONE:View.VISIBLE);
            boolean liked=d.prefs.getStringSet("favoriteIds",java.util.Collections.emptySet()).contains(d.current());
            heart.setText(liked?"♥":"♡");heart.setTextColor(liked?accent:WHITE);
            heart.setContentDescription(liked?"Quitar de favoritos":"Añadir a favoritos");
            if(!mode.equals("now"))return;
            toggle.setContentDescription(play?"Pausar":"Reproducir");toggle.setImageResource(play?android.R.drawable.ic_media_pause:android.R.drawable.ic_media_play);
            int mode=p.getRepeatMode();repeat.setImageResource(mode==1?R.drawable.repeat_one:mode==2?R.drawable.repeat_all:R.drawable.repeat_off);
            repeat.setContentDescription(mode==1?"Repetir una":mode==2?"Repetir todas":"Repetición desactivada");
            for(var b:new ImageButton[]{prev,next,repeat,shuffle}){
                boolean show=!live&&(p.getMediaItemCount()>1||b==repeat);
                b.setVisibility(show?View.VISIBLE:View.GONE);
                b.setColorFilter((b==repeat&&mode!=0)||(b==shuffle&&p.getShuffleModeEnabled())?accent:WHITE);
            }
            progress.setVisibility(!live&&duration>0&&p.isCurrentMediaItemSeekable()?View.VISIBLE:View.GONE);
            if(!seeking){
                progress.setProgress(Math.round(cover.fraction*1000));
                clock.setText(live?"En directo":VerseWidget.Sync.time(pos)+" / "+VerseWidget.Sync.time(Math.max(0,duration)));
            }
            if(volOpen){volume.setProgress(d.mix.level());percent.setText(d.mix.level()+" %");}
            var v=d.verses;long ms=pos+v.offset;
            var active=v.lines.floorEntry(ms);
            var before=active==null?null:v.lines.lowerEntry(active.getKey());
            var after=v.lines.higherEntry(ms);
            String now=live?"En directo":active!=null?active.getValue():v.lines.isEmpty()?v.fallback:"···";
            if(!TextUtils.equals(now,line.getText())){
                line.setText(now);if(flag("motion")){line.setTranslationY(dp(6));line.setAlpha(.4f);
                line.animate().translationY(0).alpha(1).setDuration(220).start();}
            }
            above.setText(before==null?"":before.getValue());below.setText(after==null?"":after.getValue());
        }
        final Runnable pulse=new Runnable(){public void run(){
            if(bar==null)return;
            if(!active()){remove();return;}
            update();d.main.postDelayed(this,expanded?450:1250);
        }};
        void refresh(){
            if(!active()||preview!=this&&(!outside||d.current().isEmpty()||flag("hide")&&!d.player.getPlayWhenReady())){
                if(bar!=null)remove();return;
            }
            if(bar!=null){update();return;}
            wm=d.getSystemService(WindowManager.class);
            params=new WindowManager.LayoutParams(-2,-2,WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL|
                WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,PixelFormat.TRANSLUCENT);
            params.gravity=Gravity.TOP|Gravity.LEFT;
            params.softInputMode=WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE;
            if(camera){
                params.flags|=WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN;
                if(Build.VERSION.SDK_INT>=30){
                    params.setFitInsetsTypes(0);
                    params.layoutInDisplayCutoutMode=WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
                }else if(Build.VERSION.SDK_INT>=28)params.layoutInDisplayCutoutMode=WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            }
            bar=new LinearLayout(d){
                @Override protected void onConfigurationChanged(Configuration c){
                    super.onConfigurationChanged(c);
                    post(()->{if(bar==this){bounds();Panel.this.layout(false);}});
                }
                @Override public boolean dispatchTouchEvent(MotionEvent e){
                    if(e.getActionMasked()==MotionEvent.ACTION_OUTSIDE){if(expanded&&!mode.equals("search"))post(()->{if(bar==this&&!mode.equals("search"))collapse();});return false;}
                    return super.dispatchTouchEvent(e);
                }
                @Override public boolean dispatchKeyEvent(KeyEvent e){
                    if(e.getKeyCode()==KeyEvent.KEYCODE_BACK&&expanded){if(e.getAction()==KeyEvent.ACTION_UP)collapse();return true;}
                    return super.dispatchKeyEvent(e);
                }
            };
            try{
                bar.setOrientation(LinearLayout.VERTICAL);bounds();layout(false);
                wm.addView(bar,params);d.main.postDelayed(pulse,400);
            }catch(RuntimeException e){remove();d.notifyUi("Android no permitió mostrar el control flotante.");}
        }
    }
}
