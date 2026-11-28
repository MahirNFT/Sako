package com.sako.renderer;
import java.security.MessageDigest;
import java.nio.charset.StandardCharsets;
final class Protocol {
 static final int CHUNK=128*1024,LIMIT=12*1024*1024;
 static boolean validId(String id){return id!=null&&id.matches("[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}");}
 static String agentKey(String key)throws Exception{byte[] b=MessageDigest.getInstance("SHA-256").digest(("sako-agent-v1:"+key).getBytes(StandardCharsets.UTF_8));StringBuilder s=new StringBuilder();for(byte v:b)s.append(String.format(java.util.Locale.ROOT,"%02x",v&255));return s.toString();}
 static String[] files(String mode){switch(mode){case "audio":return new String[]{"narration.mp3"};case "subtitle":return new String[]{"captions.srt"};case "videos":return new String[]{"video.mp4","narration.mp3","captions.srt"};default:throw new IllegalArgumentException("Unsupported mode");}}
}
