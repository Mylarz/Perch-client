package com.blossom.client;

import java.util.HashSet;

public final class CatalogChecks {
    public static void main(String[] args) throws Exception {
        HudLayout.change(2,5,6);
        assert HudLayout.option(2,5)==6;
        HudLayout.change(2,5,7);
        assert HudLayout.option(2,5)==0;
        var sample=new java.util.Properties();
        sample.setProperty("fps.x","37");
        assert LayoutCode.decode(LayoutCode.encode(sample)).equals(sample);
        sample.setProperty("large","a".repeat(140000));
        try{ LayoutCode.decode(LayoutCode.encode(sample));throw new AssertionError(); }
        catch(java.io.IOException expected){}
        if (!CatalogChecks.class.desiredAssertionStatus()) throw new IllegalStateException("Use -ea");
        for(int id:new int[]{38,40,41,46,47,59,61,62,99,100}) assert HudCatalog.restricted(HudCatalog.slot(id));
        assert HudCatalog.restricted(3) && HudCatalog.restricted(70);
        assert !HudCatalog.restricted(0) && !HudCatalog.restricted(HudCatalog.slot(53));
        String[] before = new String[80];
        before[0] = "fps";
        before[79] = "date";
        String[] keys = HudCatalog.append(before,true);
        String[] names = HudCatalog.append(before,false);
        assert keys.length == 260 && names.length == keys.length;
        assert keys[0].equals("fps") && keys[79].equals("date");
        var ids = new HashSet<String>();
        int[] sources = new int[4];
        int[] categories = new int[10];
        for (int i=80;i<keys.length;i++) {
            var entry = HudCatalog.entry(i);
            assert HudCatalog.slot(entry.number())==i;
            assert names[i].equals(entry.name()) && !entry.name().isBlank();
            assert ids.add(keys[i]);
            sources[entry.source()]++;
            categories[entry.group()]++;
        }
        for(int count:categories)assert count>0;
        assert HudCatalog.slot(-1)==-1 && HudCatalog.slot(266)==-1;
        assert sources[0]==143 && sources[1]==23 && sources[2]==3 && sources[3]==11;
        System.out.println("180 library IDs and all ten categories passed");
    }
}
