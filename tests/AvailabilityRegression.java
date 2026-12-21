package io.github.boxhibi.nyxbox;

public class AvailabilityRegression {
    public static void main(String[] args){
        assert Availability.DEFAULT.paused.isEmpty();
        var a=new Availability(" VIDEO, radio,video,delete,downloads2, ",17,17,"Hola\nNextbox");
        assert !a.outdated && a.paused.size()==2 && a.paused.contains("video") && a.paused.contains("radio");
        assert a.notice.equals("Hola Nextbox");
        var b=new Availability("",18,17,"🎧".repeat(301));
        assert b.outdated && b.paused.size()==5;
        assert b.notice.codePointCount(0,b.notice.length())==300;
        assert !b.paused.contains("local") && !b.paused.contains("library") && !b.paused.contains("export");
        assert new Availability("xy",Long.MAX_VALUE,17,"").paused.isEmpty();
        System.out.println("OKTEST service availability");
    }
}
