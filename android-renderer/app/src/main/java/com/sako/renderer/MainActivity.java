package com.sako.renderer;
import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.*;
import android.text.InputType;
import android.view.*;
import android.widget.*;
public final class MainActivity extends Activity {
 private TextView status,detail;private EditText key;private final Handler ui=new Handler(Looper.getMainLooper());
 private int dp(int n){return (int)(n*getResources().getDisplayMetrics().density+.5f);}
 private TextView text(String s,int size){TextView t=new TextView(this);t.setText(s);t.setTextColor(Color.WHITE);t.setTextSize(size);t.setPadding(0,dp(8),0,dp(8));return t;}
 private Button button(String s,Runnable r){Button b=new Button(this);b.setText(s);b.setAllCaps(false);b.setTextColor(Color.BLACK);b.setBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.WHITE));b.setOnClickListener(v->r.run());return b;}
 private final Runnable refresh=new Runnable(){public void run(){android.content.SharedPreferences p=getSharedPreferences("runtime",0);long updated=p.getLong("updated",0);String s=p.getString("status","Not started");status.setText(updated>0&&System.currentTimeMillis()-updated>120000?"No recent connection status":s);ui.postDelayed(this,2000);}};
 @Override public void onCreate(Bundle b){super.onCreate(b);getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);getWindow().setStatusBarColor(Color.BLACK);getWindow().setNavigationBarColor(Color.BLACK);
  ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);LinearLayout col=new LinearLayout(this);col.setOrientation(LinearLayout.VERTICAL);col.setPadding(dp(24),dp(28),dp(24),dp(28));col.setBackgroundColor(Color.rgb(8,8,8));scroll.addView(col);setContentView(scroll);
  col.addView(text("SAKO / RENDERER",14));col.addView(text("Production engine",32));col.addView(text("Private Android connection · 0.1.0",14));status=text("Not started",20);col.addView(status);
  detail=text("This companion connects the existing Termux video engine to the cloud. It does not generate video independently yet.",14);detail.setTextColor(Color.LTGRAY);col.addView(detail);
  col.addView(text("Pair once using the local renderer key",15));key=new EditText(this);key.setSingleLine(true);key.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);key.setHint("Renderer key (not owner access code)");key.setHintTextColor(Color.GRAY);key.setTextColor(Color.WHITE);col.addView(key);
  col.addView(button("Save pairing",()->{try{SecretStore.save(this,key.getText().toString().trim());key.setText("");detail.setText("Pairing saved securely. Start the connection.");}catch(Exception e){detail.setText("Could not save key. Use the existing renderer key.");}}));
  col.addView(button("Start connection",()->{try{if(SecretStore.read(this).isEmpty()){detail.setText("Save pairing first.");return;}if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},10);return;}startForegroundService(new Intent(this,RendererService.class));}catch(Exception e){detail.setText("Unable to start service. Check pairing and permissions.");}}));
  col.addView(button("Stop connection",()->stopService(new Intent(this,RendererService.class))));
  col.addView(button("Forget pairing",()->new AlertDialog.Builder(this).setTitle("Forget renderer key?").setMessage("Stop the service and remove the encrypted pairing from this phone. Existing render records are preserved.").setNegativeButton("Cancel",null).setPositiveButton("Forget",(d,w)->{stopService(new Intent(this,RendererService.class));SecretStore.clear(this);key.setText("");detail.setText("Pairing removed.");}).show()));
  col.addView(text("Keep Termux's local renderer running. Stop the old Python cloud agent before starting this app. Android may limit background service time; reopen to reconnect.",13));
 }
 @Override protected void onResume(){super.onResume();ui.removeCallbacks(refresh);ui.post(refresh);}
 @Override protected void onPause(){ui.removeCallbacks(refresh);super.onPause();}
}
