package io.github.boxhibi.nyxbox;
import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.util.*;

public class TransferRegression {
    static byte[] song=new byte[4096];
    static boolean cut,ignore;
    static int requested;
    static HttpURLConnection server(String unused)throws IOException{
        return new HttpURLConnection(new URL("https://example.invalid")){
            int start;
            public int getResponseCode(){
                String range=getRequestProperty("Range");
                requested=range==null?0:Integer.parseInt(range.substring(6,range.length()-1));
                start=ignore?0:requested;return start>0?206:200;
            }
            public String getContentType(){return "audio/mp4";}
            public long getContentLengthLong(){return song.length-start;}
            public String getHeaderField(String k){return "bytes "+start+"-4095/4096";}
            public InputStream getInputStream(){return new ByteArrayInputStream(song,start,cut?1300:song.length-start);}
            public void connect(){} public boolean usingProxy(){return false;} public void disconnect(){}
        };
    }
    public static void main(String[] args)throws Exception{
        AudioTransfer.requireSpace(AudioTransfer.RESERVE+2048,2048);
        for(long free:new long[]{0,AudioTransfer.RESERVE-1,AudioTransfer.RESERVE+1999}){
            try{AudioTransfer.requireSpace(free,2000);throw new AssertionError("reserve");}
            catch(AudioTransfer.LowSpace expected){}
        }
        System.out.println("OK storage reserve and resume budget");
        new Random(9).nextBytes(song);
        for(int n=0;n<4;n++){
            File tmp=Files.createTempFile("test",".part").toFile();
            String rev=n==3?"":"id|A|4096";cut=true;ignore=false;
            try{AudioTransfer.transfer("",tmp,TransferRegression::server,(x,y)->{},rev);throw new AssertionError();}
            catch(IOException truncated){assert tmp.length()==1300;}
            cut=false;ignore=n==1;
            if(n==2)rev="id|B|4096";
            AudioTransfer.transfer("",tmp,TransferRegression::server,(x,y)->{},rev);
            assert requested==(n<=1?1300:0);
            assert Arrays.equals(song,Files.readAllBytes(tmp.toPath()));
            tmp.delete();new File(tmp+".meta").delete();
        }
        System.out.println("OK resume, Range ignored, changed revision, unknown revision");
    }
}