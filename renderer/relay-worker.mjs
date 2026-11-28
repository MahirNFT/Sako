import { DurableObject } from 'cloudflare:workers';
const CHUNK=128*1024, LIMIT=12*1024*1024, KEEP=3;
const names={'video.mp4':'video/mp4','narration.mp3':'audio/mpeg','captions.srt':'application/x-subrip'};
const out=(data,status=200)=>Response.json({status,data},{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(msg,status=400)=>out({error:msg},status);
const idok=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
async function digest(s){return new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));}
async function same(a,b){if(!a||!b||a.length>256||b.length>256)return false;const x=await digest(a),y=await digest(b);let v=0;for(let i=0;i<32;i++)v|=x[i]^y[i];return v===0;}
async function agentKey(key){return Array.from(await digest('sako-agent-v1:'+key),x=>x.toString(16).padStart(2,'0')).join('');}
async function bounded(req,max){const reader=req.body?.getReader();if(!reader)throw Error('body required');let size=0,parts=[];try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw Error('too large');}parts.push(value);}const buf=new Uint8Array(size);let offset=0;for(const p of parts){buf.set(p,offset);offset+=p.length;}return buf;}finally{reader.releaseLock();}}
async function parse(req){return JSON.parse(new TextDecoder().decode(await bounded(req,20000)));}
function validate(mode,b){if(!b||typeof b.video_script!=='string'||!b.video_script.trim()||b.video_script.length>1200||!['en-US-JennyNeural','en-US-GuyNeural','am-ET-MekdesNeural','am-ET-AmehaNeural'].includes(b.voice_name))return false;if(mode==='videos'&&(b.video_source!=='local'||!['9:16','16:9','1:1'].includes(b.video_aspect)))return false;return true;}
export default {async fetch(req,env){const p=new URL(req.url).pathname;if(!env.RENDER_KEY||env.RENDER_KEY.length<24)return fail('Not configured',503);const agent=p.startsWith('/agent/');const expected=agent?await agentKey(env.RENDER_KEY):env.RENDER_KEY;if(!await same(req.headers.get('x-api-key'),expected))return fail('Unauthorized',401);if(p==='/api/v1/health'||p==='/agent/health')return out({ready:true});if(!agent&&!p.startsWith('/api/v1/'))return fail('Not found',404);return env.QUEUE.get(env.QUEUE.idFromName('private-owner')).fetch(req);}};
export class RenderQueue extends DurableObject{
 constructor(ctx,env){super(ctx,env);this.s=ctx.storage;this.ctx=ctx;}
 async fetch(req){const p=new URL(req.url).pathname,m=req.method;try{
  // Serialize bounded operations so a claim, file update or new job cannot interleave.
  return await this.ctx.blockConcurrencyWhile(async()=>this.handle(req,p,m));
 }catch{return fail('Queue request failed',500);}}
 async handle(req,p,m){
  const s=this.s, meta=await s.get('meta')||{jobs:[],heartbeat:0,local:false};
  const save=()=>s.put('meta',meta);const now=Date.now(),online=now-meta.heartbeat<90000;
  for(const j of meta.jobs){if(j.state===4&&!j.claimed&&j.created&&now-j.created>86400000){j.state=-1;j.error='Waiting job expired after 24 hours';delete j.body;await save();}}
  const current=()=>meta.jobs.find(j=>j.state===4);
  const publicJob=j=>({task_id:j.id,state:j.state,progress:j.progress,waiting:j.state===4&&!j.claimed,...(j.state===1?Object.fromEntries(Object.keys(j.files).map(n=>[n==='video.mp4'?'videos':n==='narration.mp3'?'audio_file':'subtitle_path',n==='video.mp4'?['/tasks/'+j.id+'/'+n]:'/tasks/'+j.id+'/'+n])):{})});
  if(p==='/api/v1/tasks'&&m==='GET'){return out({tasks:meta.jobs.map(publicJob),online,queueAvailable:true,lastSeen:meta.heartbeat||null,capabilities:{native:true,local:meta.local,pexels:false,pixabay:false,quality:'720p'}});}
  const mode=p.match(/^\/api\/v1\/(audio|subtitle|videos)$/)?.[1];
  if(mode&&m==='POST'){
   if(current())return fail('One job at a time',429);
   let b;try{b=await parse(req);}catch{return fail('Invalid body');}if(!validate(mode,b)||mode==='videos'&&!meta.local)return fail('Use a local clip and a script of up to 1200 characters.');
   while(meta.jobs.length>=KEEP){const j=meta.jobs.shift();for(const [name,f] of Object.entries(j.files||{}))for(let i=0;i<f.count;i++)await s.delete('f:'+j.id+':'+name+':'+i);}
   const id=crypto.randomUUID();meta.jobs.push({id,mode,body:b,state:4,progress:0,files:{},claimed:false,created:now});await save();return out({task_id:id});
  }
  if(p==='/agent/claim'&&m==='POST'){
   let b;try{b=await parse(req);}catch{return fail('Invalid heartbeat');}
   meta.heartbeat=now;meta.local=b?.local===true;const j=current();
   if(j&&!j.claimed){j.claimed=true;j.progress=5;}await save();
   return out({job:j?{id:j.id,mode:j.mode,body:j.body}:null});
  }
  const match=p.match(/^\/agent\/jobs\/([a-f0-9-]{36})\/(progress|finish|fail)$/);
  if(match&&m==='POST'){
   const j=current();if(!j||j.id!==match[1]||!j.claimed)return fail('No active job',409);
   let b;try{b=await parse(req);}catch{return fail('Invalid body');}
   if(match[2]==='progress'){j.progress=Math.max(j.progress,Math.min(95,Math.max(5,Number(b.progress)||5)));}
   if(match[2]==='fail'){j.state=-1;j.error='Agent reported a rendering failure';delete j.body;}
   if(match[2]==='finish'){
    const required=j.mode==='videos'?['video.mp4','narration.mp3','captions.srt']:j.mode==='audio'?['narration.mp3']:['captions.srt'];
    if(required.some(n=>!j.files[n]?.complete))return fail('Missing output files',409);
    j.state=1;j.progress=100;delete j.body;
   }
   meta.heartbeat=now;await save();return out({ok:true});
  }
  const upload=p.match(/^\/agent\/jobs\/([a-f0-9-]{36})\/files\/([a-z.0-9]+)\/(\d+)$/);
  if(upload&&m==='PUT'){
   const [,id,name,n]=upload,j=current(),i=Number(n);
   if(!j||j.id!==id||!j.claimed||!Object.hasOwn(names,name)||!Number.isSafeInteger(i)||i<0||i>=LIMIT/CHUNK)return fail('Invalid upload',409);
   const allowed=j.mode==='videos'?Object.keys(names):j.mode==='audio'?['narration.mp3']:['captions.srt'];
   if(!allowed.includes(name))return fail('Unexpected file');
   const total=Number(req.headers.get('x-file-size'));if(!Number.isSafeInteger(total)||total<1||total>LIMIT)return fail('File exceeds 12 MiB',413);
   const count=Math.ceil(total/CHUNK);if(i>=count)return fail('Invalid chunk');
   const existing=j.files[name];if(existing&&existing.total!==total)return fail('File size changed',409);
   if(Object.entries(j.files).filter(([k])=>k!==name).reduce((a,[,f])=>a+f.total,0)+total>LIMIT)return fail('Job output exceeds 12 MiB',413);
   let buf;try{buf=await bounded(req,CHUNK);}catch{return fail('Chunk too large',413);}
   if(buf.byteLength!==Math.min(CHUNK,total-i*CHUNK))return fail('Invalid chunk length');
   const f=existing||{total,count,next:0,complete:false};if(i>f.next)return fail('Upload out of order',409);
   if(i===f.next){await s.put('f:'+id+':'+name+':'+i,buf.buffer);f.next++;f.complete=f.next===count;}
   j.files[name]=f;meta.heartbeat=now;await save();return out({ok:true,next:f.next});
  }
  const task=p.match(/^\/api\/v1\/tasks\/([a-f0-9-]{36})$/);
  if(task&&m==='GET'){const j=meta.jobs.find(j=>j.id===task[1]);return j?out(publicJob(j)):fail('Not found',404);}
  const dl=p.match(/^\/api\/v1\/download\/([a-f0-9-]{36})\/([a-z.0-9]+)$/);
  if(dl&&m==='GET'){const [,id,name]=dl,j=meta.jobs.find(j=>j.id===id),f=j?.files[name];if(j?.state!==1||!f?.complete||!Object.hasOwn(names,name))return fail('Not found',404);
   // Fixed maximum of 12 MiB across a job; stream each bounded chunk.
   let i=0;const stream=new ReadableStream({async pull(c){try{if(i===f.count){c.close();return;}const v=await s.get('f:'+id+':'+name+':'+i++);if(!v)throw Error('missing chunk');c.enqueue(new Uint8Array(v));}catch(e){c.error(e);}}});
   return new Response(stream,{headers:{'Content-Type':names[name],'Content-Length':String(f.total),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }
  return fail('Not found',404);
 }
}
