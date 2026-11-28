const {MPT_RENDERER_URL:url,MPT_RENDERER_KEY:key,SAKO_ACCESS_KEY:owner}=process.env;
if(!url&&!key){console.log('Renderer not configured.');process.exit(0);}
if(!url||!key||!owner)throw Error('Missing renderer or owner configuration.');
const base=new URL(url.trim());
if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash||base.pathname!=='/')throw Error('Invalid renderer URL.');
const path=new URL('/api/v1/tasks',base);
const transient=new Set([408,429,502,503,504,530]);
async function probe(label,target,opts,expected){
 for(let attempt=1;attempt<=3;attempt++){
  let r;try{r=await fetch(target,{...opts,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});}
  catch(e){console.log(label+' attempt '+attempt+': network or timeout error ('+(e.name==='TimeoutError'?'timeout':'connection')+').');if(attempt===3)throw Error(label+' unreachable');await new Promise(r=>setTimeout(r,3000));continue;}
  console.log(label+' attempt '+attempt+': HTTP '+r.status);
  if(r.status===expected)return r;
  if(label==='SAKO gateway check'){
   // Log only a predefined, credential-free diagnostic, never arbitrary response content.
   try{const d=await r.json();const msg=d?.error;const m=typeof msg==='string'&&msg.match(/^Renderer HTTP (\d{3})$/);if(m)console.log('Gateway upstream HTTP '+m[1]);else if(msg==='Renderer unavailable or invalid response. Check the private service.')console.log('Gateway could not complete upstream fetch or decode its response.');else console.log('Gateway returned a different error response.');}catch{console.log('Gateway response was not JSON.');}
  }else await r.body?.cancel();
  if(!transient.has(r.status)||attempt===3)throw Error(label+' returned HTTP '+r.status+', expected '+expected);
  await new Promise(r=>setTimeout(r,3000));
 }
}
try{
 const denied=await probe('Anonymous relay check',path,{},401);await denied.body?.cancel();
 console.log('PASS: remote renderer rejects anonymous requests.');
 const allowed=await probe('Authenticated relay check',path,{headers:{'x-api-key':key.trim()}},200);
 if((await allowed.json()).status!==200)throw Error('Renderer response invalid.');
 console.log('PASS: remote renderer accepts private key.');
 const origin='https://sako.eddieaman475.workers.dev';
 const r=await probe('SAKO gateway check',origin+'/api/sako/film',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer '+owner},body:JSON.stringify({action:'check'})},200);
 if((await r.json()).connected!==true)throw Error('SAKO gateway did not confirm connection.');
 console.log('PASS: SAKO Cloudflare gateway connected to private renderer.');
}catch(e){console.error('Renderer verification failed. See the stage and HTTP status above.');process.exitCode=1;}
