package io.github.boxhibi.nyxbox;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.zip.*;

/** The fragment stays with the recipient. No per-list objects are published. */
final class SharePayload {
    static final String PAGE="https://box-hibi.github.io/nextbox/#";
    static final int LIMIT=1900, MAX_BYTES=240000;
    static String pack(String data)throws IOException{
        byte[] plain=data.getBytes(StandardCharsets.UTF_8);
        if(plain.length>MAX_BYTES)throw new IOException();
        ByteArrayOutputStream buf=new ByteArrayOutputStream();
        try(DeflaterOutputStream zip=new DeflaterOutputStream(buf)){zip.write(plain);}
        String id="v1_"+Base64.getUrlEncoder().withoutPadding().encodeToString(buf.toByteArray());
        return id.length()>LIMIT?null:id;
    }
    static boolean valid(String id){return id.matches("v1_[a-zA-Z0-9_-]{8,1897}");}
    static String unpack(String id)throws IOException{
        if(!valid(id))throw new IOException();
        byte[] raw=Base64.getUrlDecoder().decode(id.substring(3));
        ByteArrayOutputStream data=new ByteArrayOutputStream();
        try(InputStream zip=new InflaterInputStream(new ByteArrayInputStream(raw))){
            byte[] b=new byte[4096];int n;
            while((n=zip.read(b))!=-1){
                if(data.size()+n>MAX_BYTES)throw new IOException();
                data.write(b,0,n);
            }
        }
        return data.toString("UTF-8");
    }
}
