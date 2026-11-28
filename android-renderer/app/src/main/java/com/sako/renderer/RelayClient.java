package com.sako.renderer;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
final class RelayClient {
 static final String CLOUD="https://sako-render-agent.eddieaman475.workers.dev", LOCAL="http://127.0.0.1:8080/api/v1/";
 final String key,agent;
 RelayClient(String key)throws Exception{this.key=key;agent=Protocol.agentKey(key);}
 static final class HttpError extends IOException {final int status;HttpError(int s){super("HTTP "+s);status=s;}}
 private HttpURLConnection open(String url,String credential,String method)throws IOException{
  HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();c.setInstanceFollowRedirects(false);c.setConnectTimeout(12000);c.setReadTimeout(25000);c.setRequestMethod(method);c.setRequestProperty("x-api-key",credential);c.setRequestProperty("User-Agent","SAKO-Android-Renderer/0.1");return c;
 }
 private JSONObject json(String url,String credential,String method,byte[] body,String type,long total)throws Exception{
  HttpURLConnection c=open(url,credential,method);
  try{if(body!=null){c.setDoOutput(true);c.setFixedLengthStreamingMode(body.length);c.setRequestProperty("Content-Type",type);if(total>0)c.setRequestProperty("x-file-size",Long.toString(total));try(OutputStream out=c.getOutputStream()){out.write(body);}}
   int code=c.getResponseCode();if(code!=200)throw new HttpError(code);
   try(InputStream in=c.getInputStream()){JSONObject env=new JSONObject(new String(readBounded(in,512*1024),StandardCharsets.UTF_8));if(env.getInt("status")!=200)throw new IOException("Invalid response");return env.getJSONObject("data");}
  }finally{c.disconnect();}
 }
 static byte[] readBounded(InputStream in,int max)throws IOException{ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buf=new byte[8192];int n;while((n=in.read(buf))!=-1){if(out.size()+n>max)throw new IOException("Response exceeds limit");out.write(buf,0,n);}return out.toByteArray();}
 private JSONObject jsonBody(String url,String credential,JSONObject body)throws Exception{return json(url,credential,body==null?"GET":"POST",body==null?null:body.toString().getBytes(StandardCharsets.UTF_8),"application/json",0);}
 JSONObject local(String path,JSONObject body)throws Exception{return jsonBody(LOCAL+path,key,body);}
 JSONObject cloud(String path,JSONObject body)throws Exception{return jsonBody(CLOUD+"/agent/"+path,agent,body);}
 JSONObject task(String id)throws Exception{if(!Protocol.validId(id))throw new IOException("Invalid task ID");return jsonBody(CLOUD+"/api/v1/tasks/"+id,key,null);}
 void chunk(String id,String file,int i,byte[] data,long total)throws Exception{json(CLOUD+"/agent/jobs/"+id+"/files/"+file+"/"+i,agent,"PUT",data,"application/octet-stream",total);}
 long download(String id,String file,File destination,long max)throws Exception{
  if(!Protocol.validId(id))throw new IOException("Invalid local ID");HttpURLConnection c=open(LOCAL+"download/"+id+"/"+file,key,"GET");
  try{int code=c.getResponseCode();if(code!=200)throw new HttpError(code);long size=c.getContentLengthLong();if(size<=0||size>max)throw new IOException("Output exceeds remaining 12 MiB limit");
   long n=0;try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(destination)){byte[] buf=new byte[32768];int got;while((got=in.read(buf))!=-1){n+=got;if(n>size)throw new IOException("Unexpected output size");out.write(buf,0,got);}}if(n!=size)throw new IOException("Incomplete output");return n;
  }finally{c.disconnect();}
 }
}
