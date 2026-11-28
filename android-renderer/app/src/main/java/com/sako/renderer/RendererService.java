package com.sako.renderer;
import android.app.*;
import android.content.*;
import android.os.*;
import org.json.JSONObject;
import java.io.*;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicBoolean;
public final class RendererService extends Service {
 public static final String CHANNEL="sako-renderer",STOP="com.sako.renderer.STOP";
 private final AtomicBoolean running=new AtomicBoolean(false);
 private Thread worker;
 private volatile String status="Stopped";
 private android.content.SharedPreferences journal;
 @Override public void onCreate(){super.onCreate();journal=getSharedPreferences("render-journal",0);getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CHANNEL,"Renderer connection",NotificationManager.IMPORTANCE_LOW));}
 @Override public IBinder onBind(Intent i){return null;}
 private Notification notification(){Intent open=new Intent(this,MainActivity.class);PendingIntent p=PendingIntent.getActivity(this,0,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,RendererService.class).setAction(STOP),PendingIntent.FLAG_IMMUTABLE);return new Notification.Builder(this,CHANNEL).setSmallIcon(com.sako.renderer.R.drawable.ic_sako).setContentTitle("SAKO · Production engine").setContentText(status).setContentIntent(p).setOngoing(true).addAction(new Notification.Action.Builder(null,"Stop",stop).build()).build();}
 private void report(String s){status=s;getSharedPreferences("runtime",0).edit().putString("status",s).putLong("updated",System.currentTimeMillis()).apply();if(running.get())getSystemService(NotificationManager.class).notify(7,notification());}
 @Override public int onStartCommand(Intent i,int flags,int startId){if(i!=null&&STOP.equals(i.getAction())){stopSelf();return START_NOT_STICKY;}if(running.compareAndSet(false,true)){status="Checking local engine";startForeground(7,notification());worker=new Thread(this::loop,"sako-render");worker.start();}return START_NOT_STICKY;}
 @Override public void onTimeout(int startId,int fgsType){report("Android service time limit reached. Reopen to reconnect.");stopSelf();}
 @Override public void onDestroy(){running.set(false);if(worker!=null)worker.interrupt();report("Stopped");stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}
 private void pause(long ms)throws InterruptedException{Thread.sleep(ms);if(!running.get())throw new InterruptedException();}
 private JSONObject empty(){return new JSONObject();}
 private void loop(){try{String key=SecretStore.read(this);if(key.isEmpty()){report("Pair with your renderer first");return;}RelayClient c=new RelayClient(key);long delay=5000;while(running.get()){try{
   JSONObject caps=c.local("tasks",null).getJSONObject("capabilities");
   if(!caps.optBoolean("durableJobs")){report("Update Termux renderer first");pause(15000);continue;}
   JSONObject result=c.cloud("claim",new JSONObject().put("local",caps.optBoolean("local")));
   report("Connected · authenticated renderer heartbeat");delay=5000;
   JSONObject job=result.optJSONObject("job");
   if(job!=null)runJob(c,job);else reconcile(c);
   pause(15000);
  }catch(InterruptedException e){break;}catch(RelayClient.HttpError e){report(e.status==401?"Authentication failed · check renderer key":"Connection retry · HTTP "+e.status);pause(delay);delay=Math.min(30000,delay*2);}catch(Exception e){report("Engine or network unavailable · retrying");pause(delay);delay=Math.min(30000,delay*2);}}
 }catch(InterruptedException ignored){}catch(Exception e){report("Renderer pairing unavailable");}finally{stopSelf();}}
 private void save(String id,String lid)throws IOException{if(!journal.edit().putString("id",id).putString("local",lid).commit())throw new IOException("Journal write failed");}
 private void clear()throws IOException{if(!journal.edit().clear().commit())throw new IOException("Journal clear failed");}
 private void reconcile(RelayClient c)throws Exception{String id=journal.getString("id","");if(id.isEmpty())return;if(!Protocol.validId(id))throw new IOException("Invalid journal");JSONObject d;try{d=c.task(id);}catch(RelayClient.HttpError e){if(e.status==404){clear();return;}throw e;}if(d.optInt("state")==1){String lid=journal.getString("local","");if(Protocol.validId(lid))c.local("tasks/"+lid+"/delivered",empty());clear();}else if(d.optInt("state")==-1)clear();else throw new IOException("Pending previous job");}
 private void fail(RelayClient c,String path)throws Exception{c.cloud(path+"fail",empty());clear();report("Render failed · review the production brief");}
 private void runJob(RelayClient c,JSONObject job)throws Exception{
  String id=job.getString("id"),mode=job.getString("mode");if(!Protocol.validId(id))throw new IOException("Invalid job");String[] names=Protocol.files(mode);String path="jobs/"+id+"/";String previous=journal.getString("id","");
  if(!previous.isEmpty()&&!previous.equals(id))reconcile(c);
  if(journal.getString("id","").isEmpty())save(id,"");
  String lid=journal.getString("local","");
  if(lid.isEmpty()){JSONObject b=job.getJSONObject("body");b.put("request_id",id);try{lid=c.local(mode,b).getString("task_id");}catch(RelayClient.HttpError e){if(e.status==400||e.status==409){fail(c,path);return;}throw e;}if(!id.equals(lid))throw new IOException("Stable ID mismatch");save(id,lid);}
  while(running.get()){JSONObject d=c.local("tasks/"+lid,null);int progress=d.optInt("progress"),state=d.getInt("state");c.cloud(path+"progress",new JSONObject().put("progress",progress));report("Rendering · "+progress+"%");if(state==-1){fail(c,path);return;}if(state==1)break;pause(4000);}
  if(!running.get())throw new InterruptedException();
  File[] outputs=new File[names.length];long[] lengths=new long[names.length];long left=Protocol.LIMIT;
  try{for(int i=0;i<names.length;i++){outputs[i]=File.createTempFile("sako-output-",".tmp",getCacheDir());lengths[i]=c.download(lid,names[i],outputs[i],left);left-=lengths[i];}
   report("Uploading completed production");for(int i=0;i<names.length;i++){try(InputStream in=new FileInputStream(outputs[i])){byte[] buffer=new byte[Protocol.CHUNK];long remain=lengths[i];int index=0;while(remain>0){if(!running.get())throw new InterruptedException();int want=(int)Math.min(remain,buffer.length),off=0;while(off<want){int got=in.read(buffer,off,want-off);if(got<0)throw new EOFException();off+=got;}c.chunk(id,names[i],index++,Arrays.copyOf(buffer,want),lengths[i]);remain-=want;}}}
   c.cloud(path+"finish",empty());c.local("tasks/"+lid+"/delivered",empty());clear();report("Connected · production delivered");
  }finally{for(File f:outputs)if(f!=null)f.delete();}
 }
}
