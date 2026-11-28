package com.sako.renderer;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.text.InputType;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.Collections;
import java.io.OutputStream;
import java.io.IOException;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import android.util.Base64;

public final class MainActivity extends Activity {
 private static final String ORIGIN="https://sako.eddieaman475.workers.dev";
 private static final int PICK_IMAGE=20,SAVE_FILE=21,NOTIFY=22;
 private static final int MAX_DOWNLOAD=12*1024*1024;
 private final Handler ui=new Handler(Looper.getMainLooper());
 private final ExecutorService io=Executors.newSingleThreadExecutor();
 private WebView web;private TextView engine,heading;private ProgressBar progress;private LinearLayout root;
 private ValueCallback<Uri[]> picker;private byte[] pendingDownload;
 private String pendingName;private boolean downloadBusy=false;
 private boolean autoAttempted=false;private long lastEngineStart=0;
 private int dp(int n){return (int)(n*getResources().getDisplayMetrics().density+.5f);}
 private TextView text(String s,int size){TextView t=new TextView(this);t.setText(s);t.setTextColor(Color.WHITE);t.setTextSize(size);t.setPadding(dp(8),dp(5),dp(8),dp(5));return t;}
 private Button button(String s,Runnable action){Button v=new Button(this);v.setText(s);v.setTextColor(Color.WHITE);v.setTextSize(12);v.setAllCaps(false);v.setMinHeight(dp(46));v.setBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.rgb(28,28,28)));v.setOnClickListener(x->action.run());return v;}
 private static boolean trusted(Uri u){return u!=null&&"https".equals(u.getScheme())&&"sako.eddieaman475.workers.dev".equalsIgnoreCase(u.getHost())&&(u.getPort()==-1||u.getPort()==443)&&u.getUserInfo()==null;}
 private void toast(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
 private final Runnable refresh=new Runnable(){public void run(){if(isFinishing())return;android.content.SharedPreferences p=getSharedPreferences("runtime",0);long updated=p.getLong("updated",0);String s=p.getString("status","Production engine stopped");if(updated>0&&System.currentTimeMillis()-updated>120000)s="Engine status expired · reconnect";engine.setText(s);ui.postDelayed(this,2000);}};
 private void navigate(String path,String title){heading.setText(title);web.loadUrl(ORIGIN+path);}
 @Override public void onCreate(Bundle state){super.onCreate(state);getWindow().setStatusBarColor(Color.BLACK);getWindow().setNavigationBarColor(Color.BLACK);
  root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(Color.rgb(8,8,8));
  root.setOnApplyWindowInsetsListener((v,insets)->{if(Build.VERSION.SDK_INT>=30){android.graphics.Insets i=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());android.graphics.Insets k=insets.getInsets(WindowInsets.Type.ime());v.setPadding(i.left,i.top,i.right,Math.max(i.bottom,k.bottom));}else v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());return insets;});
  setContentView(root);
  LinearLayout top=new LinearLayout(this);top.setGravity(Gravity.CENTER_VERTICAL);top.setPadding(dp(10),0,dp(10),0);heading=text("SAKO",22);top.addView(heading,new LinearLayout.LayoutParams(0,dp(50),1));top.addView(button("Engine",this::engineSettings));root.addView(top);
  engine=text("Production engine stopped",11);engine.setTextColor(Color.LTGRAY);engine.setOnClickListener(v->engineSettings());root.addView(engine);
  progress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);progress.setMax(100);progress.setProgressTintList(android.content.res.ColorStateList.valueOf(Color.WHITE));root.addView(progress,new LinearLayout.LayoutParams(-1,dp(2)));
  web=new WebView(this);web.setBackgroundColor(Color.rgb(8,8,8));root.addView(web,new LinearLayout.LayoutParams(-1,0,1));
  WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setAllowFileAccessFromFileURLs(false);s.setAllowUniversalAccessFromFileURLs(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setJavaScriptCanOpenWindowsAutomatically(false);s.setSupportMultipleWindows(false);s.setSafeBrowsingEnabled(true);CookieManager.getInstance().setAcceptCookie(true);CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
  web.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest r){Uri u=r.getUrl();if(trusted(u))return false;if(r.isForMainFrame()&&r.hasGesture()&&"https".equals(u.getScheme())){try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception e){toast("Cannot open link");}}return true;}
   @Override public void onPageFinished(WebView v,String url){CookieManager.getInstance().flush();}
   @Override public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){if(r.isForMainFrame())toast("Connection unavailable. Use Home to retry.");}
  });
  web.setWebChromeClient(new WebChromeClient(){
   @Override public void onProgressChanged(WebView v,int p){progress.setProgress(p);progress.setVisibility(p==100?View.GONE:View.VISIBLE);}
   @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams params){if(!trusted(Uri.parse(v.getUrl()==null?"":v.getUrl()))){cb.onReceiveValue(null);return false;}if(picker!=null)picker.onReceiveValue(null);picker=cb;Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.addCategory(Intent.CATEGORY_OPENABLE);i.setType("image/*");i.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"image/jpeg","image/png","image/webp"});try{startActivityForResult(i,PICK_IMAGE);}catch(Exception e){picker.onReceiveValue(null);picker=null;toast("Image picker unavailable");}return true;}
  });
  // Origin-bound, main-frame-only export channel. No arbitrary URL fetching or file paths.
  if(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){
   WebViewCompat.addWebMessageListener(web,"SakoExport",Collections.singleton(ORIGIN),(view,message,origin,isMainFrame,reply)->{if(!isMainFrame||!trusted(origin)||!trusted(Uri.parse(view.getUrl()==null?"":view.getUrl())))return;try{String raw=message.getData();if(raw==null||raw.length()>MAX_DOWNLOAD*4L/3+4096)throw new IOException();org.json.JSONObject d=new org.json.JSONObject(raw);String payload=d.optString("data","");String name=d.optString("name","sako-output");if(payload.isEmpty()){toast("Unable to export this file");downloadBusy=false;return;}acceptExport(payload,name);}catch(Exception e){downloadBusy=false;toast("Export rejected or too large");}});
  }
  web.setDownloadListener((url,agent,disposition,mime,length)->{if(!trusted(Uri.parse(web.getUrl()==null?"":web.getUrl())))return;if(downloadBusy){toast("An export is already in progress");return;}if(url==null)return;String name=URLUtil.guessFileName(url,disposition,mime);if(url.startsWith("data:")){try{acceptExport(url,name);}catch(Exception e){toast("Export rejected");}return;}
   if(url.startsWith("blob:"+ORIGIN+"/")&&WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){downloadBusy=true;String target=org.json.JSONObject.quote(url),file=org.json.JSONObject.quote(name);web.evaluateJavascript("(async()=>{try{const r=await fetch("+target+");const b=await r.blob();if(b.size>12582912)throw Error();const f=new FileReader();f.onload=()=>SakoExport.postMessage(JSON.stringify({data:f.result,name:"+file+"}));f.onerror=()=>SakoExport.postMessage(JSON.stringify({data:''}));f.readAsDataURL(b)}catch(e){SakoExport.postMessage(JSON.stringify({data:''}))}})()",null);ui.postDelayed(()->{if(pendingDownload==null)downloadBusy=false;},30000);return;}
   toast("Use the studio download action to export your creation.");
  });
  LinearLayout tabs=new LinearLayout(this);tabs.setGravity(Gravity.CENTER);tabs.setPadding(dp(4),dp(2),dp(4),dp(2));
  String[] names={"Home","Images","AI writing","Film","Voice"},paths={"/sako-home.html","/sako-create.html","/sako-creative.html","/sako-film.html?mode=videos","/sako-film.html?mode=audio"};
  for(int i=0;i<names.length;i++){final int n=i;Button tab=button(names[i],()->navigate(paths[n],names[n].equals("Home")?"SAKO":names[n]));tab.setPadding(0,0,0,0);tabs.addView(tab,new LinearLayout.LayoutParams(0,dp(50),1));}root.addView(tabs);
  if(state==null||web.restoreState(state)==null)navigate("/sako-home.html","SAKO");
 }
 private void acceptExport(String data,String name)throws Exception{if(pendingDownload!=null)throw new IOException("Export already pending");int split=data.indexOf(',');if(split<0||!data.substring(0,split).endsWith(";base64")||data.length()>MAX_DOWNLOAD*4L/3+4096)throw new IOException();
  String mime=data.substring(5,split-7).toLowerCase(java.util.Locale.ROOT);String ext;switch(mime){case "image/jpeg":ext=".jpg";break;case "image/png":ext=".png";break;case "image/webp":ext=".webp";break;case "video/mp4":ext=".mp4";break;case "audio/mpeg":ext=".mp3";break;case "application/x-subrip":ext=".srt";break;case "text/plain":ext=".txt";break;case "application/octet-stream":ext=".bin";break;default:throw new IOException();}
  byte[] bytes=Base64.decode(data.substring(split+1),Base64.DEFAULT);if(bytes.length==0||bytes.length>MAX_DOWNLOAD)throw new IOException();pendingDownload=bytes;downloadBusy=true;pendingName="sako-"+System.currentTimeMillis()+ext;Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT);i.addCategory(Intent.CATEGORY_OPENABLE);i.setType(mime);i.putExtra(Intent.EXTRA_TITLE,pendingName);try{startActivityForResult(i,SAVE_FILE);}catch(Exception e){pendingDownload=null;downloadBusy=false;throw e;}
 }
 private void engineSettings(){LinearLayout col=new LinearLayout(this);col.setOrientation(LinearLayout.VERTICAL);col.setPadding(dp(18),dp(12),dp(18),dp(12));TextView info=text("Private production engine. Pair once with your existing renderer key. The current build still uses the local Termux encoder; stop the Python cloud agent before enabling this engine.",14);col.addView(info);
  EditText input=new EditText(this);input.setSingleLine(true);input.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);input.setHint("Renderer key · not owner access code");col.addView(input);
  Switch auto=new Switch(this);auto.setText("Connect automatically when SAKO opens");auto.setChecked(getSharedPreferences("runtime",0).getBoolean("auto",false));col.addView(auto);
  col.addView(button("Save pairing and connect",()->{try{String k=input.getText().toString().trim();if(!k.isEmpty())SecretStore.save(this,k);if(SecretStore.read(this).isEmpty()){toast("Enter the renderer key first");return;}input.setText("");getSharedPreferences("runtime",0).edit().putBoolean("auto",auto.isChecked()).apply();connect();info.setText("Pairing saved. Connection status is displayed at the top of SAKO.");}catch(Exception e){toast("Pairing failed. Check the renderer key.");}}));
  col.addView(button("Stop engine",()->{getSharedPreferences("runtime",0).edit().putBoolean("auto",false).apply();auto.setChecked(false);stopService(new Intent(this,RendererService.class));}));
  col.addView(button("Forget renderer pairing",()->{stopService(new Intent(this,RendererService.class));SecretStore.clear(this);getSharedPreferences("runtime",0).edit().putBoolean("auto",false).apply();auto.setChecked(false);input.setText("");toast("Renderer pairing removed");}));
  col.addView(button("Android battery settings",()->{try{startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));}catch(Exception e){toast("Open Android settings manually");}}));
  ScrollView scroll=new ScrollView(this);scroll.addView(col);new AlertDialog.Builder(this).setTitle("Production engine").setView(scroll).setPositiveButton("Done",null).show();
 }
 private void connect(){try{if(SecretStore.read(this).isEmpty())return;if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},NOTIFY);return;}lastEngineStart=System.currentTimeMillis();startForegroundService(new Intent(this,RendererService.class));}catch(Exception e){toast("Could not start production engine");}}
 @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grants){super.onRequestPermissionsResult(request,permissions,grants);if(request==NOTIFY&&grants.length>0&&grants[0]==PackageManager.PERMISSION_GRANTED)connect();}
 @Override protected void onActivityResult(int request,int result,Intent data){super.onActivityResult(request,result,data);if(request==PICK_IMAGE){if(picker!=null){picker.onReceiveValue(result==RESULT_OK&&data!=null&&data.getData()!=null?new Uri[]{data.getData()}:null);picker=null;}}else if(request==SAVE_FILE){byte[] bytes=pendingDownload;pendingDownload=null;downloadBusy=false;if(result==RESULT_OK&&data!=null&&data.getData()!=null&&bytes!=null){Uri dest=data.getData();io.execute(()->{try(OutputStream out=getContentResolver().openOutputStream(dest,"w")){if(out==null)throw new IOException();out.write(bytes);runOnUiThread(()->toast("Creation saved"));}catch(Exception e){runOnUiThread(()->toast("Save failed"));}});}}}
 @Override protected void onResume(){super.onResume();ui.removeCallbacks(refresh);ui.post(refresh);if(!autoAttempted&&getSharedPreferences("runtime",0).getBoolean("auto",false)){autoAttempted=true;connect();}}
 @Override protected void onPause(){ui.removeCallbacks(refresh);super.onPause();}
 @Override public void onBackPressed(){if(web!=null&&web.canGoBack())web.goBack();else super.onBackPressed();}
 @Override protected void onSaveInstanceState(Bundle out){super.onSaveInstanceState(out);if(web!=null)web.saveState(out);}
 @Override protected void onDestroy(){ui.removeCallbacksAndMessages(null);if(picker!=null)picker.onReceiveValue(null);if(web!=null){web.stopLoading();web.destroy();}io.shutdown();super.onDestroy();}
}
