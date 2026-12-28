package com.blossom.client;

import java.io.*;
import java.util.Base64;
import java.util.Properties;
import java.util.zip.*;

final class LayoutCode {
    static String encode(Properties props)throws IOException{
        var output=new ByteArrayOutputStream();
        try(var stream=new GZIPOutputStream(output)){props.store(stream,null);}
        return "PERCH1."+Base64.getUrlEncoder().withoutPadding().encodeToString(output.toByteArray());
    }
    static Properties decode(String code)throws IOException{
        if(code.length()>65536 || !code.startsWith("PERCH1."))throw new IOException("Unknown layout");
        byte[] raw=Base64.getUrlDecoder().decode(code.substring(7));
        try(var stream=new GZIPInputStream(new ByteArrayInputStream(raw))){
            byte[] body=stream.readNBytes(131073);
            if(body.length>131072)throw new IOException("Layout too large");
            var props=new Properties();
            props.load(new ByteArrayInputStream(body));
            return props;
        }
    }
}
