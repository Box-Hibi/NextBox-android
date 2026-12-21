package io.github.boxhibi.nyxbox;

import java.util.*;

/** Plain values only. No remote commands or arbitrary endpoints. */
final class Availability {
    static final List<String> KNOWN=Collections.unmodifiableList(Arrays.asList(
        "streaming","downloads","video","radio","lyrics"));
    static final Availability DEFAULT=new Availability("",0,0,"");
    final Set<String> paused;
    final boolean outdated;
    final String notice;
    Availability(String csv,long minimum,int installed,String message){
        Set<String> keys=new LinkedHashSet<>();
        for(String s:csv.split(",")){
            String k=s.trim().toLowerCase(Locale.ROOT);
            if(KNOWN.contains(k))keys.add(k);
        }
        outdated=minimum>0 && minimum<=Integer.MAX_VALUE && minimum>installed;
        if(outdated)keys.addAll(KNOWN);
        paused=Collections.unmodifiableSet(keys);
        String clean=message.replaceAll("[\\p{Cntrl}\\p{Cf}]+"," ").trim();
        notice=clean.substring(0,clean.offsetByCodePoints(0,Math.min(300,clean.codePointCount(0,clean.length()))));
    }
}
