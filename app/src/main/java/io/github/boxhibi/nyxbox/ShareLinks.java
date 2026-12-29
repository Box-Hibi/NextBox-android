package io.github.boxhibi.nyxbox;

import android.content.*;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.util.Base64;
import android.webkit.WebResourceResponse;
import java.io.*;
import java.net.HttpURLConnection;

import java.util.Locale;
import org.json.JSONObject;

/** No profile, private URI, local cover or playback state is sent to the public endpoint. */
final class ShareLinks {
    static final String HOST="nextbox.boxhibi-bankai.workers.dev";
    static final String BASE="https://"+HOST;
    static String parse(Uri uri){
        if(uri==null)return null;
        String s=uri.toString();
        if(s.length()>2048)return null;
        for(String base:new String[]{SharePayload.PAGE,BASE+"/s/","nextbox://open/"}){
            if(!s.startsWith(base))continue;
            String id=s.substring(base.length()).split("[?#]",2)[0];
            if(!base.startsWith(BASE)&&SharePayload.valid(id))return id;
            if(!base.equals(SharePayload.PAGE)&&id.matches("[a-f0-9]{32}"))return id;
        }
        return null;
    }
    static void exchange(MainActivity h,JSONObject a,boolean create){
        int token=a.optInt("token");
        String id=a.optString("id");
        if(!create&&!SharePayload.valid(id)&&!id.matches("[a-f0-9]{32}"))return;
        h.io.execute(()->{
            HttpURLConnection c=null;
            JSONObject answer=new JSONObject();
            try{
                answer.put("token",token);
                if(create){
                    String key=SharePayload.pack(a.getJSONObject("selection").toString());
                    if(key==null)answer.put("fileRequired",true);
                    else answer.put("link",SharePayload.PAGE+key);
                }else if(SharePayload.valid(id)){
                    answer.put("selection",new JSONObject(SharePayload.unpack(id)));
                }else{
                    // Legacy links from beta 22 are read-only.
                    c=Catalog.open(BASE+"/v1/item/"+id);
                    c.setInstanceFollowRedirects(false);
                    if(c.getResponseCode()!=200)throw new IOException();
                    answer.put("selection",new JSONObject(Catalog.text(c.getInputStream(),650000)));
                }
            }catch(Exception ignored){}finally{if(c!=null)c.disconnect();}
            h.main.post(()->h.event(create?"publishedLink":"openedLink",answer));
        });
    }
    static void publish(MainActivity h,JSONObject args){
        h.io.execute(()->{
            HttpURLConnection c=null;
            try{
                byte[] body=args.getJSONObject("data").toString().getBytes(java.nio.charset.StandardCharsets.UTF_8);
                if(body.length>500000)throw new IOException();
                c=(HttpURLConnection)new java.net.URL(BASE+"/v2/list").openConnection();
                c.setConnectTimeout(8000);c.setReadTimeout(10000);c.setInstanceFollowRedirects(false);
                c.setRequestMethod("POST");c.setDoOutput(true);c.setFixedLengthStreamingMode(body.length);
                c.setRequestProperty("Content-Type","application/json");
                try(OutputStream out=c.getOutputStream()){out.write(body);}
                if(c.getResponseCode()!=201)throw new IOException();
                String id=new JSONObject(Catalog.text(c.getInputStream(),1024)).getString("id");
                if(!id.matches("[a-f0-9]{32}"))throw new IOException();
                h.main.post(()->{
                    if(h.isDestroyed())return;
                    h.getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Nextbox",BASE+"/s/"+id));
                    h.event("toast","Enlace copiado. Caduca en 7 días.");
                });
            }catch(Exception e){h.main.post(()->h.event("toast","No se pudo publicar. Comparte el archivo .nextbox."));}
            finally{if(c!=null)c.disconnect();}
        });
    }
    // Decode approved public thumbnails via the app origin so canvas exports are not tainted.
    static WebResourceResponse cover(String encoded)throws IOException{
        String src=Uri.decode(encoded);
        Uri u=Uri.parse(src);
        String host=u.getHost();
        if(src.length()>2048||!src.startsWith("https://")||host==null||!host.equals(u.getEncodedAuthority())||
           !host.toLowerCase(Locale.ROOT).matches("([a-z0-9.-]+\\.)?(ytimg\\.com|googleusercontent\\.com|ggpht\\.com|sndcdn\\.com|bcbits\\.com)"))throw new IOException();
        HttpURLConnection c=Catalog.open(src);
        try{
            c.setInstanceFollowRedirects(false);
            if(!host.equalsIgnoreCase(c.getURL().getHost())||c.getResponseCode()!=200)throw new IOException();
            try(InputStream in=c.getInputStream();ByteArrayOutputStream buf=new ByteArrayOutputStream()){
                byte[] block=new byte[8192];int n;
                while((n=in.read(block))>0){if(buf.size()+n>4200000)throw new IOException();buf.write(block,0,n);}
                byte[] bytes=buf.toByteArray();
                BitmapFactory.Options op=new BitmapFactory.Options();op.inJustDecodeBounds=true;
                BitmapFactory.decodeByteArray(bytes,0,bytes.length,op);
                if(op.outWidth<1||op.outHeight<1||op.outWidth>4096||op.outHeight>4096||op.outMimeType==null||
                    !op.outMimeType.matches("image/(jpeg|png|webp)"))throw new IOException();
                return new WebResourceResponse(op.outMimeType,null,new ByteArrayInputStream(bytes));
            }
        }finally{c.disconnect();}
    }
    static String appPackage(String target){
        return switch(target){
            case "whatsapp" -> "com.whatsapp";
            case "instagram" -> "com.instagram.android";
            case "discord" -> "com.discord";
            default -> null;
        };
    }
    static WebResourceResponse appIcon(Context app,String target)throws Exception{
        String pkg=appPackage(target);
        if(pkg==null)throw new IOException();
        android.graphics.drawable.Drawable icon=app.getPackageManager().getApplicationIcon(pkg);
        android.graphics.Bitmap bmp=android.graphics.Bitmap.createBitmap(144,144,android.graphics.Bitmap.Config.ARGB_8888);
        icon.setBounds(0,0,144,144);icon.draw(new android.graphics.Canvas(bmp));
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        bmp.compress(android.graphics.Bitmap.CompressFormat.PNG,100,out);bmp.recycle();
        return new WebResourceResponse("image/png",null,new ByteArrayInputStream(out.toByteArray()));
    }
    static void send(MainActivity h,JSONObject a)throws Exception{
        String url=a.getString("link");
        boolean recap="replay".equals(a.optString("target"))&&url.isEmpty()&&!a.optString("image").isEmpty();
        if(!recap&&(!url.startsWith(SharePayload.PAGE)||parse(Uri.parse(url))==null))return;
        String target=a.optString("target");
        if(target.equals("copy")){
            h.getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Nextbox",url));
            h.event("toast","Enlace copiado");return;
        }
        String image=a.optString("image");
        if(image.isEmpty()){
            h.startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,url),"Compartir enlace"));
            return;
        }
        if(image.length()>3200000)throw new IOException();
        h.io.execute(()->{
            try{
                byte[] bytes=Base64.decode(image,Base64.DEFAULT);
                BitmapFactory.Options opts=new BitmapFactory.Options();opts.inJustDecodeBounds=true;
                BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);
                if(!"image/jpeg".equals(opts.outMimeType)||opts.outWidth!=900||opts.outHeight>1600||opts.outHeight<900)throw new IOException();
                Uri file=ShareExport.write(h,bytes,".jpg");
                h.main.post(()->{
                    if(h.isDestroyed()||h.isFinishing())return;
                    Intent send=new Intent(Intent.ACTION_SEND).setType("image/jpeg").putExtra(Intent.EXTRA_STREAM,file)
                        .putExtra(Intent.EXTRA_TEXT,url).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    send.setClipData(ClipData.newUri(h.getContentResolver(),"Nextbox",file));
                    String pkg=appPackage(target);
                    if(pkg!=null){
                        send.setPackage(pkg);
                        try{h.startActivity(send);return;}catch(ActivityNotFoundException e){send.setPackage(null);}
                    }
                    h.startActivity(Intent.createChooser(send,"Compartir tarjeta"));
                });
            }catch(Exception e){h.main.post(()->h.event("toast","No se pudo preparar la imagen. Prueba copiar el enlace."));}
        });
    }
}
