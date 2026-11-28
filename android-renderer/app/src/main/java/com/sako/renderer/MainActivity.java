package com.sako.renderer;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.content.res.ColorStateList;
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
 private WebView web;private TextView engine,heading;private ProgressBar progress;private LinearLayout root,tabs;
 private final String[] names={"Home","Images","Assistant","Film","Voice"},paths={"/sako-home.html","/sako-create.html","/sako-creative.html","/sako-film.html?mode=videos","/sako-film.html?mode=audio"};
 private final int[] tabIcons={R.drawable.ic_home,R.drawable.ic_image,R.drawable.ic_spark,R.drawable.ic_film,R.drawable.ic_voice};
 private final LinearLayout[] tabViews=new LinearLayout[5];private final TextView[] tabLabels=new TextView[5];private final ImageView[] tabImages=new ImageView[5];
 private ValueCallback<Uri[]> picker;private byte[] pendingDownload;
 private String pendingName;private boolean downloadBusy=false;
 private boolean autoAttempted=false,provisioning=false,resumed=false,notificationRequested=false;private long lastEngineStart=0,lastProvisionAttempt=0;private int pairingEpoch=0;private String pairingStatus="";
 private int dp(int n){return (int)(n*getResources().getDisplayMetrics().density+.5f);}
 private TextView text(String s,int size){TextView t=new TextView(this);t.setText(s);t.setTextColor(Color.WHITE);t.setTextSize(size);t.setPadding(dp(8),dp(5),dp(8),dp(5));return t;}
 private GradientDrawable shape(int color,int radius,int stroke){GradientDrawable g=new GradientDrawable();g.setColor(color);g.setCornerRadius(dp(radius));if(stroke!=0)g.setStroke(dp(1),stroke);return g;}
 private RippleDrawable surface(int color,int radius,int stroke){return new RippleDrawable(ColorStateList.valueOf(0x22FFFFFF),shape(color,radius,stroke),shape(Color.WHITE,radius,0));}
 private void touch(View v,Runnable action){v.setOnClickListener(x->{x.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);action.run();});}
 private Button button(String s,Runnable action){Button v=new Button(this);v.setText(s);v.setTextColor(Color.WHITE);v.setTextSize(14);v.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));v.setAllCaps(false);v.setMinHeight(dp(52));v.setPadding(dp(16),dp(10),dp(16),dp(10));v.setBackground(surface(0xFF202020,14,0xFF383838));touch(v,action);return v;}
 private void primary(Button v){v.setTextColor(Color.BLACK);v.setBackground(new RippleDrawable(ColorStateList.valueOf(0x22000000),shape(Color.WHITE,14,0),shape(Color.WHITE,14,0)));}
 private ImageView icon(int res,int color){ImageView v=new ImageView(this);v.setImageResource(res);v.setColorFilter(color);v.setScaleType(ImageView.ScaleType.CENTER_INSIDE);return v;}
 private ImageView iconButton(int res,String label,Runnable action){ImageView v=icon(res,Color.WHITE);v.setPadding(dp(12),dp(12),dp(12),dp(12));v.setContentDescription(label);v.setFocusable(true);v.setBackground(surface(0xFF171717,15,0xFF303030));touch(v,action);return v;}
 private void selectTab(int index){for(int i=0;i<tabViews.length;i++){if(tabViews[i]==null)continue;boolean active=i==index;tabViews[i].setSelected(active);tabViews[i].setBackground(surface(active?0xFF292929:0xFF101010,14,0));tabImages[i].setColorFilter(active?Color.WHITE:0xFFA8A8A8);tabLabels[i].setTextColor(active?Color.WHITE:0xFFA8A8A8);}}
 private void syncPage(String url){if(url==null)return;Uri u=Uri.parse(url);if(!trusted(u))return;String p=u.getPath();int i="/sako-create.html".equals(p)?1:"/sako-creative.html".equals(p)?2:"/sako-film.html".equals(p)?("audio".equals(u.getQueryParameter("mode"))?4:3):0;heading.setText(i==0?"SAKO":names[i]);selectTab(i);}
 private void menu(View anchor){PopupMenu p=new PopupMenu(this,anchor);String[] labels={"Home","Image Lab","Creative Assistant","Film Studio","Voice Studio","Subtitle Studio","Production engine","Refresh studio","About SAKO"};for(int i=0;i<labels.length;i++)p.getMenu().add(0,i,i,labels[i]);p.setOnMenuItemClickListener(item->{int id=item.getItemId();if(id<5)navigate(paths[id],id==0?"SAKO":names[id]);else if(id==5)navigate("/sako-film.html?mode=subtitle","Subtitles");else if(id==6)engineSettings();else if(id==7)web.reload();else new AlertDialog.Builder(this).setTitle("SAKO 0.4.0").setMessage("Creative intelligence studio. Private owner workspace with an integrated production connection.").setPositiveButton("Done",null).show();return true;});p.show();}
 private void injectDesign(WebView v,String url){if(!trusted(Uri.parse(url==null?"":url)))return;String p=Uri.parse(url).getPath();if(!java.util.Arrays.asList("/sako-home.html","/sako-create.html","/sako-creative.html","/sako-film.html").contains(p))return;try(java.io.InputStream in=getAssets().open("studio-signature.css")){String css=new String(RelayClient.readBounded(in,32000),java.nio.charset.StandardCharsets.UTF_8);v.evaluateJavascript("(function(){let s=document.getElementById('sako-native-signature');if(!s){s=document.createElement('style');s.id='sako-native-signature';document.head.appendChild(s);}s.textContent="+org.json.JSONObject.quote(css)+";})()",null);}catch(IOException ignored){}}

 private static boolean trusted(Uri u){return u!=null&&"https".equals(u.getScheme())&&"sako.eddieaman475.workers.dev".equalsIgnoreCase(u.getHost())&&(u.getPort()==-1||u.getPort()==443)&&u.getUserInfo()==null;}
 private void toast(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
 private final Runnable refresh=new Runnable(){public void run(){if(isFinishing())return;android.content.SharedPreferences p=getSharedPreferences("runtime",0);long updated=p.getLong("updated",0);String s=p.getString("status","Production engine stopped");if(updated>0&&System.currentTimeMillis()-updated>120000)s="Engine status expired · reconnect";engine.setText(pairingStatus.isEmpty()?s:pairingStatus);maybeAutoPair();ui.postDelayed(this,2000);}};
 private void navigate(String path,String title){heading.setText(title);syncPage(ORIGIN+path);web.loadUrl(ORIGIN+path);}
 @Override public void onCreate(Bundle state){super.onCreate(state);getWindow().setStatusBarColor(Color.BLACK);getWindow().setNavigationBarColor(Color.BLACK);
  root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(Color.rgb(8,8,8));
  root.setOnApplyWindowInsetsListener((v,insets)->{if(Build.VERSION.SDK_INT>=30){android.graphics.Insets i=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());android.graphics.Insets k=insets.getInsets(WindowInsets.Type.ime());v.setPadding(i.left,i.top,i.right,Math.max(i.bottom,k.bottom));}else v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());return insets;});
  setContentView(root);
  LinearLayout top=new LinearLayout(this);top.setGravity(Gravity.CENTER_VERTICAL);top.setPadding(dp(14),dp(8),dp(14),dp(6));ImageView hamburger=icon(R.drawable.ic_menu,Color.WHITE);hamburger.setPadding(dp(12),dp(12),dp(12),dp(12));hamburger.setBackground(surface(0xFF171717,15,0xFF303030));hamburger.setContentDescription("Open navigation menu");hamburger.setFocusable(true);touch(hamburger,()->menu(hamburger));top.addView(hamburger,new LinearLayout.LayoutParams(dp(48),dp(48)));heading=text("SAKO",23);heading.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));heading.setGravity(Gravity.CENTER_VERTICAL);heading.setPadding(dp(14),0,dp(8),0);top.addView(heading,new LinearLayout.LayoutParams(0,dp(52),1));top.addView(iconButton(R.drawable.ic_settings,"Production settings",this::engineSettings),new LinearLayout.LayoutParams(dp(48),dp(48)));root.addView(top);
  LinearLayout connection=new LinearLayout(this);connection.setGravity(Gravity.CENTER_VERTICAL);connection.setPadding(dp(12),dp(6),dp(10),dp(6));connection.setBackground(surface(0xFF161616,13,0xFF303030));connection.setContentDescription("Production engine settings");connection.setFocusable(true);connection.addView(icon(R.drawable.ic_activity,0xFFB8B8B8),new LinearLayout.LayoutParams(dp(19),dp(19)));engine=text("Production engine stopped",12);engine.setTextColor(0xFFCBCBCB);engine.setMaxLines(2);connection.addView(engine,new LinearLayout.LayoutParams(0,-2,1));connection.addView(icon(R.drawable.ic_chevron,0xFFB8B8B8),new LinearLayout.LayoutParams(dp(18),dp(18)));LinearLayout.LayoutParams ep=new LinearLayout.LayoutParams(-1,-2);ep.setMargins(dp(14),0,dp(14),dp(8));root.addView(connection,ep);touch(connection,this::engineSettings);
  progress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);progress.setMax(100);progress.setProgressTintList(android.content.res.ColorStateList.valueOf(Color.WHITE));root.addView(progress,new LinearLayout.LayoutParams(-1,dp(2)));
  web=new WebView(this);web.setBackgroundColor(Color.rgb(8,8,8));root.addView(web,new LinearLayout.LayoutParams(-1,0,1));
  WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setAllowFileAccessFromFileURLs(false);s.setAllowUniversalAccessFromFileURLs(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setJavaScriptCanOpenWindowsAutomatically(false);s.setSupportMultipleWindows(false);s.setSafeBrowsingEnabled(true);CookieManager.getInstance().setAcceptCookie(true);CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
  web.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest r){Uri u=r.getUrl();if(trusted(u))return false;if(r.isForMainFrame()&&r.hasGesture()&&"https".equals(u.getScheme())){try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception e){toast("Cannot open link");}}return true;}
   @Override public void onPageFinished(WebView v,String url){CookieManager.getInstance().flush();syncPage(url);injectDesign(v,url);}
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
  tabs=new LinearLayout(this);tabs.setGravity(Gravity.CENTER);tabs.setPadding(dp(5),dp(5),dp(5),dp(5));tabs.setBackground(shape(0xFF101010,20,0xFF303030));
  for(int i=0;i<names.length;i++){final int n=i;LinearLayout tab=new LinearLayout(this);tab.setOrientation(LinearLayout.VERTICAL);tab.setGravity(Gravity.CENTER);tab.setContentDescription(names[i]);tab.setFocusable(true);ImageView glyph=icon(tabIcons[i],0xFFA8A8A8);TextView label=text(names[i],10);label.setPadding(0,dp(4),0,0);label.setGravity(Gravity.CENTER);label.setMaxLines(1);tab.addView(glyph,new LinearLayout.LayoutParams(dp(23),dp(23)));tab.addView(label);tabViews[i]=tab;tabImages[i]=glyph;tabLabels[i]=label;touch(tab,()->navigate(paths[n],n==0?"SAKO":names[n]));LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,dp(58),1);lp.setMargins(dp(2),0,dp(2),0);tabs.addView(tab,lp);}
  LinearLayout.LayoutParams navParams=new LinearLayout.LayoutParams(-1,-2);navParams.setMargins(dp(10),dp(6),dp(10),dp(8));root.addView(tabs,navParams);selectTab(0);
  root.getViewTreeObserver().addOnGlobalLayoutListener(()->{if(Build.VERSION.SDK_INT>=30&&root.getRootWindowInsets()!=null){boolean keyboard=root.getRootWindowInsets().isVisible(WindowInsets.Type.ime());int visibility=keyboard?View.GONE:View.VISIBLE;if(tabs.getVisibility()!=visibility)tabs.setVisibility(visibility);}});
  if(state==null||web.restoreState(state)==null)navigate("/sako-home.html","SAKO");
 }
 private void acceptExport(String data,String name)throws Exception{if(pendingDownload!=null)throw new IOException("Export already pending");int split=data.indexOf(',');if(split<0||!data.substring(0,split).endsWith(";base64")||data.length()>MAX_DOWNLOAD*4L/3+4096)throw new IOException();
  if(!data.startsWith("data:")||split<12)throw new IOException();String mime=data.substring(5,split-7).toLowerCase(java.util.Locale.ROOT);String ext;switch(mime){case "image/jpeg":ext=".jpg";break;case "image/png":ext=".png";break;case "image/webp":ext=".webp";break;case "video/mp4":ext=".mp4";break;case "audio/mpeg":ext=".mp3";break;case "application/x-subrip":ext=".srt";break;case "text/plain":ext=".txt";break;case "application/octet-stream":ext=".bin";break;default:throw new IOException();}
  byte[] bytes=Base64.decode(data.substring(split+1),Base64.DEFAULT);if(bytes.length==0||bytes.length>MAX_DOWNLOAD)throw new IOException();pendingDownload=bytes;downloadBusy=true;pendingName="sako-"+System.currentTimeMillis()+ext;Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT);i.addCategory(Intent.CATEGORY_OPENABLE);i.setType(mime);i.putExtra(Intent.EXTRA_TITLE,pendingName);try{startActivityForResult(i,SAVE_FILE);}catch(Exception e){pendingDownload=null;downloadBusy=false;throw e;}
 }
 private boolean autoEnabled(){return getSharedPreferences("runtime",0).getBoolean("auto",true);}
 private String ownerCookie(){String cookies=CookieManager.getInstance().getCookie(ORIGIN+"/api/sako/film");if(cookies==null)return "";for(String part:cookies.split(";")){String v=part.trim();if(v.startsWith("__Host-sako-film=")&&v.length()>40)return v;}return "";}
 private void maybeAutoPair(){if(!resumed||!autoEnabled()||provisioning)return;String cookie=ownerCookie();if(cookie.isEmpty()){if(autoAttempted){stopService(new Intent(this,RendererService.class));autoAttempted=false;}pairingStatus="Sign in to connect the production engine";return;}if(autoAttempted)return;try{if(!SecretStore.read(this).isEmpty()){pairingStatus="";autoAttempted=true;connect();return;}}catch(Exception e){SecretStore.clear(this);}if(System.currentTimeMillis()-lastProvisionAttempt>=30000)provision(false);}
 private void provision(boolean manual){if(provisioning)return;String cookie=ownerCookie();if(cookie.isEmpty()){pairingStatus="Sign in to SAKO first";if(manual){toast("Sign in with your existing SAKO owner access code.");navigate("/sako-film.html?mode=videos","Film");}return;}
  provisioning=true;lastProvisionAttempt=System.currentTimeMillis();pairingStatus="Pairing securely with SAKO…";int epoch=pairingEpoch;
  io.execute(()->{String key=null;String failure=null;try{key=DeviceProvisioner.fetch(cookie);}catch(RelayClient.HttpError e){failure=e.status==401?"Owner session expired · sign in again":"Secure pairing unavailable (HTTP "+e.status+")";}catch(Exception e){failure="Secure pairing unavailable · retry";}final String result=key,error=failure;runOnUiThread(()->{provisioning=false;if(isFinishing()||isDestroyed()||epoch!=pairingEpoch||!cookie.equals(ownerCookie()))return;if(result==null){pairingStatus=error;if(manual)toast(error);return;}try{SecretStore.save(this,result);pairingStatus="";autoAttempted=true;if(resumed)connect();else autoAttempted=false;if(manual)toast("Secure pairing complete");}catch(Exception e){pairingStatus="Unable to save secure pairing";}});});
 }
 private void engineSettings(){LinearLayout col=new LinearLayout(this);col.setOrientation(LinearLayout.VERTICAL);col.setPadding(dp(18),dp(12),dp(18),dp(12));TextView info=text("Your private production engine pairs automatically after owner sign-in. No renderer key entry required. The local Termux encoder must still be running; stop the old Python cloud agent before connecting.",14);col.addView(info);
  Switch auto=new Switch(this);auto.setText("Connect automatically when SAKO opens");auto.setChecked(autoEnabled());col.addView(auto);
  auto.setOnCheckedChangeListener((v,enabled)->{getSharedPreferences("runtime",0).edit().putBoolean("auto",enabled).apply();if(!enabled){pairingEpoch++;autoAttempted=false;pairingStatus="";stopService(new Intent(this,RendererService.class));}else{autoAttempted=false;lastProvisionAttempt=0;maybeAutoPair();}});
  Button connectButton=button("Connect securely",()->{getSharedPreferences("runtime",0).edit().putBoolean("auto",true).apply();auto.setChecked(true);try{if(!SecretStore.read(this).isEmpty()){autoAttempted=true;pairingStatus="";connect();return;}}catch(Exception e){SecretStore.clear(this);}provision(true);});primary(connectButton);col.addView(connectButton);
  col.addView(button("Refresh secure pairing",()->{pairingEpoch++;stopService(new Intent(this,RendererService.class));SecretStore.clear(this);autoAttempted=false;lastProvisionAttempt=0;provision(true);}));
  col.addView(button("Stop engine",()->{pairingEpoch++;getSharedPreferences("runtime",0).edit().putBoolean("auto",false).apply();auto.setChecked(false);autoAttempted=false;pairingStatus="";stopService(new Intent(this,RendererService.class));}));
  col.addView(button("Forget renderer pairing",()->{pairingEpoch++;stopService(new Intent(this,RendererService.class));SecretStore.clear(this);getSharedPreferences("runtime",0).edit().putBoolean("auto",false).apply();auto.setChecked(false);autoAttempted=false;pairingStatus="";toast("Renderer pairing removed");}));
  col.addView(button("Android battery settings",()->{try{startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));}catch(Exception e){toast("Open Android settings manually");}}));
  ScrollView scroll=new ScrollView(this);scroll.addView(col);AlertDialog dialog=new AlertDialog.Builder(this).setTitle("Production engine").setView(scroll).setPositiveButton("Done",null).create();dialog.show();if(dialog.getWindow()!=null)dialog.getWindow().setBackgroundDrawable(shape(0xFF161616,22,0xFF303030));
 }
 private void connect(){try{if(SecretStore.read(this).isEmpty())return;if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){pairingStatus="Allow notifications to connect the engine";if(!notificationRequested){notificationRequested=true;requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},NOTIFY);}return;}lastEngineStart=System.currentTimeMillis();startForegroundService(new Intent(this,RendererService.class));}catch(Exception e){toast("Could not start production engine");}}
 @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grants){super.onRequestPermissionsResult(request,permissions,grants);if(request==NOTIFY&&grants.length>0&&grants[0]==PackageManager.PERMISSION_GRANTED){pairingStatus="";connect();}}
 @Override protected void onActivityResult(int request,int result,Intent data){super.onActivityResult(request,result,data);if(request==PICK_IMAGE){if(picker!=null){picker.onReceiveValue(result==RESULT_OK&&data!=null&&data.getData()!=null?new Uri[]{data.getData()}:null);picker=null;}}else if(request==SAVE_FILE){byte[] bytes=pendingDownload;pendingDownload=null;downloadBusy=false;if(result==RESULT_OK&&data!=null&&data.getData()!=null&&bytes!=null){Uri dest=data.getData();io.execute(()->{try(OutputStream out=getContentResolver().openOutputStream(dest,"w")){if(out==null)throw new IOException();out.write(bytes);runOnUiThread(()->toast("Creation saved"));}catch(Exception e){runOnUiThread(()->toast("Save failed"));}});}}}
 @Override protected void onResume(){super.onResume();resumed=true;ui.removeCallbacks(refresh);ui.post(refresh);}
 @Override protected void onPause(){resumed=false;ui.removeCallbacks(refresh);super.onPause();}
 @Override public void onBackPressed(){if(web!=null&&web.canGoBack())web.goBack();else super.onBackPressed();}
 @Override protected void onSaveInstanceState(Bundle out){super.onSaveInstanceState(out);if(web!=null)web.saveState(out);}
 @Override protected void onDestroy(){ui.removeCallbacksAndMessages(null);if(picker!=null)picker.onReceiveValue(null);if(web!=null){web.stopLoading();web.destroy();}io.shutdown();super.onDestroy();}
}
