package com.sako.renderer;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.MGF1ParameterSpec;
import javax.crypto.Cipher;
import javax.crypto.spec.OAEPParameterSpec;
import javax.crypto.spec.PSource;
import android.util.Base64;
import org.json.JSONObject;
import java.util.Arrays;

final class DeviceProvisioner {
 private static final String ORIGIN="https://sako.eddieaman475.workers.dev";
 static String fetch(String cookie)throws Exception{
  if(cookie==null||!cookie.contains("__Host-sako-film="))throw new IOException("Owner session required");
  KeyPairGenerator generator=KeyPairGenerator.getInstance("RSA");generator.initialize(2048);KeyPair pair=generator.generateKeyPair();
  byte[] n=((RSAPublicKey)pair.getPublic()).getModulus().toByteArray();
  if(n.length==257&&n[0]==0)n=Arrays.copyOfRange(n,1,n.length);
  if(n.length!=256)throw new IOException("Invalid generated device key");
  String modulus=Base64.encodeToString(n,Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING);
  JSONObject jwk=new JSONObject().put("kty","RSA").put("e","AQAB").put("n",modulus);
  byte[] body=new JSONObject().put("action","provision-renderer").put("publicKey",jwk).toString().getBytes(StandardCharsets.UTF_8);
  HttpURLConnection c=(HttpURLConnection)new URL(ORIGIN+"/api/sako/film").openConnection();
  c.setInstanceFollowRedirects(false);c.setConnectTimeout(12000);c.setReadTimeout(20000);c.setUseCaches(false);c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Origin",ORIGIN);c.setRequestProperty("Cookie",cookie);c.setRequestProperty("x-sako-provision","android-v1");c.setRequestProperty("Content-Type","application/json");c.setFixedLengthStreamingMode(body.length);
  try{
   try(OutputStream out=c.getOutputStream()){out.write(body);}
   int code=c.getResponseCode();if(code!=200)throw new RelayClient.HttpError(code);
   JSONObject d;try(InputStream in=c.getInputStream()){d=new JSONObject(new String(RelayClient.readBounded(in,4096),StandardCharsets.UTF_8));}
   if(d.optInt("version")!=1||!"RSA-OAEP-256".equals(d.optString("algorithm")))throw new IOException("Unsupported pairing protocol");
   byte[] encrypted=Base64.decode(d.getString("envelope"),Base64.DEFAULT);if(encrypted.length!=256)throw new IOException("Invalid pairing envelope");
   Cipher cipher=Cipher.getInstance("RSA/ECB/OAEPPadding");cipher.init(Cipher.DECRYPT_MODE,pair.getPrivate(),new OAEPParameterSpec("SHA-256","MGF1",MGF1ParameterSpec.SHA256,PSource.PSpecified.DEFAULT));
   byte[] plain=cipher.doFinal(encrypted);try{String key=new String(plain,StandardCharsets.UTF_8);if(!key.matches("[A-Za-z0-9_-]{32,128}"))throw new IOException("Invalid renderer key");return key;}finally{Arrays.fill(plain,(byte)0);}
  }finally{c.disconnect();}
 }
}
