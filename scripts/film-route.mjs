import {equal,SESSION_AGE,COOKIE,cookie,createSession,validSession} from './owner-session.mjs';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const voices=['en-US-JennyNeural','en-US-GuyNeural','am-ET-MekdesNeural','am-ET-AmehaNeural'];
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const choose=(x,allowed,fallback)=>allowed.includes(x)?x:fallback;
const bounded=(x,min,max,fallback)=>typeof x==='number'&&Number.isFinite(x)?Math.max(min,Math.min(max,x)):fallback;
function sessionReply(data,value,age){const response=json(data);response.headers.set('Set-Cookie',cookie(value,age));return response;}
async function read(request){const reader=request.body.getReader();const decoder=new TextDecoder();let raw='',size=0;try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>20000){await reader.cancel();throw Error('Request too large');}raw+=decoder.decode(value,{stream:true});}return JSON.parse(raw+decoder.decode());}finally{reader.releaseLock();}}
export function buildJob(input){
 if(!['audio','subtitle','videos'].includes(input.mode))throw Error('Unsupported production mode.');
 if(typeof input.script!=='string'||!input.script.trim()||input.script.length>3000)throw Error('Enter a script up to 3000 characters.');
 const voice=choose(input.voice,voices,null);if(!voice)throw Error('Choose a supported voice.');
 const body={video_script:input.script.trim(),voice_name:voice,voice_rate:bounded(input.speed,.8,1.3,1),voice_volume:bounded(input.volume,0,1,1),bgm_type:'none',video_source:'local'};
 if(input.mode!=='audio'){Object.assign(body,{subtitle_position:choose(input.captionPosition,['bottom','center','top'],'bottom'),subtitle_display_mode:choose(input.captionMode,['sentence','word_by_word'],'sentence'),subtitle_animation:choose(input.captionAnimation,['none','pop_spring'],'none'),font_size:Math.round(bounded(input.fontSize,24,90,60)),text_fore_color:'#FFFFFF',stroke_color:'#000000'});}
 if(input.mode==='videos'){
 if(typeof input.subject!=='string'||!input.subject.trim()||input.subject.length>300)throw Error('Enter a video topic.');
 const source=choose(input.source,['local','pexels','pixabay'],'pexels');
 if(source!=='local'&&(typeof input.terms!=='string'||input.terms.length>500))throw Error('Enter stock footage search terms.');
 const terms=source==='local'?[]:input.terms.split(',').map(x=>x.trim()).filter(Boolean).slice(0,8);if(source!=='local'&&(!terms.length||terms.some(x=>x.length>80)))throw Error('Enter 1–8 short search terms separated by commas.');
 Object.assign(body,{video_subject:input.subject.trim(),video_terms:terms,video_source:source,video_aspect:choose(input.aspect,['9:16','16:9','1:1'],'9:16'),video_fit_mode:choose(input.fit,['cover','contain'],'cover'),image_motion:choose(input.motion,['static','zoom'],'zoom'),video_transition_mode:choose(input.transition,[null,'FadeIn','FadeOut','SlideIn','SlideOut','ZoomIn','ZoomOut'],null),video_clip_duration:Math.round(bounded(input.clipDuration,2,10,5)),video_clip_speed:bounded(input.clipSpeed,.5,2,1),video_count:1,n_threads:2,subtitle_enabled:input.captions!==false,confirm_aigei_charge:false});
 }
 return {path:input.mode,body};
}
function artifacts(d,base){
 const items=[...(Array.isArray(d.videos)?d.videos:[]),d.audio_file,d.subtitle_path];const result=[];
 for(const item of items){if(typeof item!=='string')continue;let url;try{url=new URL(item,base);}catch{continue;}if(url.origin!==base.origin||url.search||url.hash)continue;
 const prefix='/tasks/'+d.task_id+'/';if(!url.pathname.startsWith(prefix))continue;
 let name;try{name=decodeURIComponent(url.pathname.slice(prefix.length));}catch{continue;}
 if(!/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,100}\.(mp4|mp3|wav|srt|vtt)$/i.test(name))continue;
 if(!result.includes(name))result.push(name);
 }return result.slice(0,8);
}
export async function handleFilm(request,env,fetchImpl=fetch){
 if(request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Open the Film Studio directly.'},403);
 const auth=request.headers.get('authorization')||'';
 const hasBearer=auth.startsWith('Bearer ')&&auth.length<=263;
 // Anonymous calls retain the existing 401 contract.
 if(!hasBearer&&!(request.headers.get('cookie')||'').includes(COOKIE+'='))return json({error:'Sign in to Film Studio first.'},401);
 if(!env.SAKO_ACCESS_KEY||env.SAKO_ACCESS_KEY.length<24)return json({error:'Owner access is not configured.'},503);
 const bearerOK=hasBearer&&await equal(auth.slice(7),env.SAKO_ACCESS_KEY);
 const sessionOK=await validSession(request,env.SAKO_ACCESS_KEY);
 if(!bearerOK&&!sessionOK)return json({error:'Owner session expired or access code invalid. Sign in again.'},401);
 if(!(request.headers.get('content-type')||'').startsWith('application/json'))return json({error:'JSON required.'},415);
 let input;try{input=await read(request);if(!input||typeof input!=='object')throw Error();}catch{return json({error:'Invalid or oversized request.'},400);}
 if(input.action==='login'){if(!bearerOK)return json({error:'Owner access code required for sign-in.'},401);return sessionReply({signedIn:true},await createSession(env.SAKO_ACCESS_KEY),SESSION_AGE);}
 if(input.action==='session')return json({signedIn:true});
 if(input.action==='logout')return sessionReply({signedIn:false},'',0);
 // Private owner-only device provisioning. Never return the renderer secret in plaintext.
 if(input.action==='provision-renderer'){
  if(!sessionOK)return json({error:'Sign in to SAKO on this device first.'},401);
  if(request.headers.get('x-sako-provision')!=='android-v1')return json({error:'Invalid provisioning request.'},400);
  const key=env.MPT_RENDERER_KEY?.trim(),url=env.MPT_RENDERER_URL?.trim();
  if(!key||! /^[A-Za-z0-9_-]{32,128}$/.test(key)||!['https://sako-render-agent.eddieaman475.workers.dev','https://sako-render-agent.eddieaman475.workers.dev/'].includes(url))return json({error:'Private renderer pairing is not configured.'},503);
  const jwk=input.publicKey;
  if(!jwk||jwk.kty!=='RSA'||jwk.e!=='AQAB'||typeof jwk.n!=='string'||! /^[A-Za-z0-9_-]{342}$/.test(jwk.n))return json({error:'Invalid device public key.'},400);
  try{
   const publicKey=await crypto.subtle.importKey('jwk',{kty:'RSA',n:jwk.n,e:'AQAB',ext:true},{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
   if(publicKey.algorithm.modulusLength!==2048)return json({error:'Invalid device key length.'},400);
   const encrypted=await crypto.subtle.encrypt({name:'RSA-OAEP'},publicKey,new TextEncoder().encode(key));
   return json({version:1,algorithm:'RSA-OAEP-256',envelope:btoa(String.fromCharCode(...new Uint8Array(encrypted)))});
  }catch{return json({error:'Device provisioning failed.'},400);}
 }

 const rendererURL=env.MPT_RENDERER_URL?.trim(),rendererKey=env.MPT_RENDERER_KEY?.trim();
 if(!rendererURL||!rendererKey)return json({error:'Renderer not connected. Start the private MoneyPrinterTurbo runtime first.'},503);
 let base;try{base=new URL(rendererURL);if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash||base.pathname!=='/'||rendererKey.length<24)throw Error();}catch{return json({error:'Renderer configuration invalid.'},503);}
 const relayOrigin='https://sako-render-agent.eddieaman475.workers.dev';
 const privateRelay=base.origin===relayOrigin;
 const bound=privateRelay&&typeof env.RENDER_RELAY?.fetch==='function';
 if(privateRelay&&!bound)return json({error:'Private renderer service binding is missing. Deployment needs verification.',code:'RELAY_BINDING_MISSING'},503);
 const transport=bound?'service-binding':'https';
 const call=async(path,body)=>{
  const target=new URL('/api/v1/'+path,base);
  const opts={method:body?'POST':'GET',headers:{'x-api-key':rendererKey,'User-Agent':'SAKO-Film-Gateway/1.0',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'manual',signal:AbortSignal.timeout(25000)};
  const response=await (bound?env.RENDER_RELAY.fetch(new Request(target,opts)):fetchImpl(target,opts));
  if(response.status>=300&&response.status<400){await response.body?.cancel();throw Error('Renderer redirect blocked');}
  return response;
 };
 const get=async(path,body)=>{const r=await call(path,body);if(!r.ok){const status=r.status;await r.body?.cancel();throw Error('Renderer HTTP '+status);}const d=await r.json();if(d.status!==200||!d.data)throw Error('Invalid renderer response');return d.data;};
 try{
 if(input.action==='check'){const d=await get('tasks');const c=d.capabilities;return json({connected:d.online!==false,queueAvailable:d.queueAvailable===true,transport,lastSeen:Number.isFinite(d.lastSeen)?d.lastSeen:null,...(c?.native===true?{capabilities:{native:true,local:c.local===true,pexels:c.pexels===true,pixabay:false,quality:'720p'}}:{})});}
 if(input.action==='start'){
 if(input.confirm!==true)return json({error:'Confirm the renderer uses free or local services.'},400);
 let job;try{job=buildJob(input);}catch(e){return json({error:e.message},400);}
 const response=await call(job.path,job.body);if([400,429,503].includes(response.status)){let message='Renderer rejected the job.';try{const e=await response.json();if(typeof e?.data?.error==='string')message=e.data.error.slice(0,200);}catch{}return json({error:message},response.status);}if(!response.ok)throw Error('Renderer HTTP '+response.status);const envelope=await response.json();const d=envelope.data;if(envelope.status!==200||!d||!uuid.test(d.task_id))throw Error('Invalid renderer task ID');return json({taskId:d.task_id});
 }
 if(!uuid.test(input.taskId||''))return json({error:'Invalid task ID.'},400);
 if(!['status','download'].includes(input.action))return json({error:'Unsupported action.'},400);
 const d=await get('tasks/'+input.taskId);if(d.task_id!==input.taskId||![-1,1,4].includes(d.state))throw Error('Invalid task response');
 const files=d.state===1?artifacts(d,base):[];
 if(input.action==='status')return json({taskId:d.task_id,state:({'-1':'failed','1':'completed','4':'processing'})[d.state],progress:bounded(d.progress,0,100,0),waiting:d.waiting===true,files});
 if(!files.includes(input.file))return json({error:'Requested artifact is unavailable.'},404);
 const r=await call('download/'+input.taskId+'/'+encodeURIComponent(input.file));if(!r.ok||!r.body)throw Error('Artifact unavailable');
 const ext=input.file.split('.').pop().toLowerCase();const mime=({mp4:'video/mp4',mp3:'audio/mpeg',wav:'audio/wav',srt:'application/x-subrip',vtt:'text/vtt'})[ext];
 const bytes=Number(r.headers.get('content-length'));if(!Number.isFinite(bytes)||bytes<=0||bytes>100*1024*1024){await r.body.cancel();return json({error:'Artifact exceeds browser download limit.'},413);}
 return new Response(r.body,{headers:{'Content-Type':mime,'Content-Disposition':'attachment; filename="'+input.file+'"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }catch(e){if(bound){const upstream=/^Renderer HTTP (\d{3})$/.exec(String(e?.message||''));return json({error:upstream?'Private renderer returned HTTP '+upstream[1]+'.':'Private renderer connection failed. Please refresh shortly.',code:upstream?'RELAY_HTTP':e.message==='Renderer redirect blocked'?'RELAY_REDIRECT':'RELAY_TRANSPORT',...(upstream?{upstreamStatus:Number(upstream[1])}:{}),transport},502);}return json({error:/^Renderer HTTP \d+$/.test(e.message)?e.message:'Renderer unavailable or invalid response. Check the private service.'},502);}
}
