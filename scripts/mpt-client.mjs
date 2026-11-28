// Server-side only. MoneyPrinterTurbo contract pinned in docs.
const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function createRenderer({baseUrl,apiKey,fetchImpl=fetch}={}){
 const base=new URL(baseUrl);
 if(base.username||base.password||base.search||base.hash||base.pathname!=='/'||!(base.protocol==='https:'||(base.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(base.hostname))))throw Error('Use an HTTPS renderer or local loopback.');
 if(typeof apiKey!=='string'||apiKey.length<24||/[\r\n]/.test(apiKey))throw Error('Dedicated renderer key required.');
 async function call(path,body){
  const r=await fetchImpl(new URL('/api/v1/'+path,base),{method:body?'POST':'GET',headers:{'x-api-key':apiKey,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('Renderer HTTP '+r.status);
  const data=await r.json();if(data.status!==200||!data.data)throw Error('Invalid renderer response');return data.data;
 }
 const text=(s,max)=>{if(typeof s!=='string'||!s.trim()||s.length>max)throw Error('Invalid creative brief');return s.trim();};
 const voice=v=>{if(typeof v!=='string'||! /^[a-z]{2,3}-[A-Z]{2}-[A-Za-z]+Neural(?:-Female|-Male)?$/.test(v))throw Error('Choose a supported Edge TTS voice');return v;};
 async function start(path,body){const d=await call(path,body);if(!ID.test(d.task_id))throw Error('Invalid renderer task ID');return {taskId:d.task_id};}
 return {
  audio:({script,voiceName})=>start('audio',{video_script:text(script,3000),voice_name:voice(voiceName),voice_rate:1,voice_volume:1,bgm_type:'none'}),
  subtitles:({script,voiceName})=>start('subtitle',{video_script:text(script,3000),voice_name:voice(voiceName),voice_rate:1,voice_volume:1,bgm_type:'none'}),
  video:({subject,script,voiceName,aspect='9:16',source='pexels'})=>{
   if(!['9:16','16:9','1:1'].includes(aspect)||!['pexels','pixabay'].includes(source))throw Error('Unsupported aspect or stock provider');
   return start('videos',{video_subject:text(subject,300),video_script:text(script,3000),voice_name:voice(voiceName),video_aspect:aspect,video_source:source,video_count:1,video_clip_duration:5,n_threads:2,confirm_aigei_charge:false,bgm_type:'none',subtitle_enabled:true});
  },
  status:async taskId=>{if(!ID.test(taskId))throw Error('Invalid task ID');const d=await call('tasks/'+taskId);if(d.task_id!==taskId||![-1,1,4].includes(d.state))throw Error('Invalid task status');return {taskId,state:({[-1]:'failed',1:'completed',4:'processing'})[d.state],progress:Math.min(100,Math.max(0,Number(d.progress)||0))};}
 };
}
