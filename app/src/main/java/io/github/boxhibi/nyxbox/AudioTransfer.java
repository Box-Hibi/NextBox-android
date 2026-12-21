package io.github.boxhibi.nyxbox;

import java.io.*;
import java.net.HttpURLConnection;
import java.nio.file.Files;
import java.util.Locale;

final class AudioTransfer {
    interface Progress {void update(long received,long total);}
    interface Fetch {HttpURLConnection open(String url) throws IOException;}
    static final long CAP=350_000_000;
    static final long RESERVE=32L*1024*1024;
    static final class LowSpace extends IOException {
        LowSpace(){super("Espacio insuficiente");}
    }
    static void requireSpace(long available,long remaining)throws LowSpace{
        if(available<RESERVE||remaining>available-RESERVE)throw new LowSpace();
    }
    static final java.util.regex.Pattern RANGE=java.util.regex.Pattern.compile("bytes (\\d+)-(\\d+)/(\\d+)");
    // A 206 can describe only part of a song even if Content-Length matches the response.
    static long transfer(String url,File tmp,Fetch fetch,Progress progress,String revision)throws IOException {
        File marker=new File(tmp+".meta");
        long total=-1,last=0;
        try{total=Long.parseLong(revision.substring(revision.lastIndexOf('|')+1));}
        catch(NumberFormatException ignored){}
        if(total>CAP)throw new IOException("Más de 350 MB");
        boolean stable=total>=1024;
        boolean same=stable&&marker.isFile()&&marker.length()<8192&&revision.equals(new String(Files.readAllBytes(marker.toPath()),"UTF-8"));
        try(RandomAccessFile out=new RandomAccessFile(tmp,"rw")){
            if(!same||out.length()>total){
                out.setLength(0);
                if(stable)Files.write(marker.toPath(),revision.getBytes("UTF-8"));
                else Files.deleteIfExists(marker.toPath());
            }
            long written=out.length();
            if(written==total&&written>=1024)return written;
            requireSpace(tmp.getUsableSpace(),Math.max(0,total-written));
            out.seek(written);
            if(written>0)progress.update(written,total);
            boolean restarted=false;
            for(int part=0;part<384;part++){
                if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                HttpURLConnection c=fetch.open(url);
                try{
                    c.setRequestProperty("Accept-Encoding","identity");
                    if(written!=0)c.setRequestProperty("Range","bytes="+written+"-");
                    int code=c.getResponseCode();
                    if(code==416&&written>0&&!restarted){
                        restarted=true;written=0;out.setLength(0);out.seek(0);continue;
                    }
                    String mime=String.valueOf(c.getContentType()).toLowerCase(Locale.ROOT);
                    if((code!=200 && code!=206)||mime.startsWith("text/")||mime.contains("json")||mime.contains("mpegurl"))
                        throw new IOException("Formato no disponible");
                    long end;
                    if(code==206){
                        var m=RANGE.matcher(String.valueOf(c.getHeaderField("Content-Range")));
                        if(!m.matches()||Long.parseLong(m.group(1))!=written)throw new IOException("Intervalo incorrecto");
                        long size=Long.parseLong(m.group(3));end=Long.parseLong(m.group(2))+1;
                        if(end<=written || end>size || (total!=-1&&size!=total))throw new IOException("Tamaño incorrecto");
                        total=size;
                    }else{
                        if(written>0){
                            if(restarted)throw new IOException("No se pudo continuar");
                            restarted=true;written=0;out.setLength(0);out.seek(0);
                        }
                        long declared=c.getContentLengthLong();
                        if(total>0&&declared>=0&&declared!=total)throw new IOException("Cambió el tamaño");
                        if(total<=0)total=declared;
                        end=total;
                    }
                    if(total>CAP)throw new IOException("Más de 350 MB");
                    requireSpace(tmp.getUsableSpace(),Math.max(0,total-written));
                    long nextCheck=written+1048576;
                    try(InputStream in=c.getInputStream()){
                        byte[] buf=new byte[65536];int n;
                        while((n=in.read(buf))!=-1){
                            if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                            if(written+n>=nextCheck){
                                requireSpace(tmp.getUsableSpace(),Math.max(n,total-written));
                                nextCheck=written+1048576;
                            }
                            written+=n;
                            if(written>CAP || (end>=0&&written>end))throw new IOException("Tamaño excedido");
                            out.write(buf,0,n);
                            long now=System.nanoTime()/1000000L;
                            if(now-last>300){progress.update(written,total);last=now;}
                        }
                    }
                    if(end>=0 && end!=written)throw new IOException("Audio incompleto");
                    if(written==total||code==200){
                        if(written<1024)throw new IOException("Audio vacío");
                        return written;
                    }
                }finally{c.disconnect();}
            }
            throw new IOException("Demasiados fragmentos");
        }
    }
}
