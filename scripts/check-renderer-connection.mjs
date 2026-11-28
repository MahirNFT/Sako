const {MPT_RENDERER_URL:url,MPT_RENDERER_KEY:key,SAKO_ACCESS_KEY:owner}=process.env;
if(!url&&!key){console.log('Renderer not configured.');process.exit(0);}
if(!url||!key||!owner)throw Error('Missing renderer or owner configuration.');
const base=new URL(url);
if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash||base.pathname!=='/')throw Error('Invalid renderer URL.');
const path=new URL('/api/v1/tasks',base);
const options={redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)};
try{
 const denied=await fetch(path,options);
 if(denied.status!==401)throw Error('Unexpected anonymous status: '+denied.status);
 console.log('PASS: remote renderer rejects anonymous requests.');
 const allowed=await fetch(path,{...options,signal:AbortSignal.timeout(20000),headers:{'x-api-key':key}});
 if(!allowed.ok||(await allowed.json()).status!==200)throw Error('Renderer authentication failed.');
 console.log('PASS: remote renderer accepts private key.');
 const origin='https://sako.eddieaman475.workers.dev';
 const r=await fetch(origin+'/api/sako/film',{method:'POST',redirect:'error',signal:AbortSignal.timeout(35000),headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer '+owner},body:JSON.stringify({action:'check'})});
 if(!r.ok||(await r.json()).connected!==true)throw Error('SAKO gateway connection check failed, HTTP '+r.status);
 console.log('PASS: SAKO Cloudflare gateway connected to private renderer.');
}catch(e){console.error('Renderer verification failed. Confirm the phone and tunnel are running.');process.exitCode=1;}
