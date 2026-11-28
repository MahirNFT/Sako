const {MPT_RENDERER_URL:url,MPT_RENDERER_KEY:key,SAKO_ACCESS_KEY:owner}=process.env;
if(!url||!key||!owner)throw Error('Missing renderer or owner configuration.');
const base=new URL(url.trim());if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash||base.pathname!=='/')throw Error('Invalid renderer URL.');
const origin='https://sako.eddieaman475.workers.dev',headers={'x-api-key':key.trim()};
async function probe(target,opts={}){const r=await fetch(target,{...opts,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});const d=await r.json().catch(()=>null);return {status:r.status,data:d};}
const health=new URL('/api/v1/health',base);
const denied=await probe(health);if(denied.status!==401)throw Error('Anonymous relay access must be denied.');
const auth=await probe(health,{headers});if(auth.status!==200||auth.data?.data?.ready!==true)throw Error('Relay credential or health check failed.');
console.log('PASS: relay authentication and service health.');
const direct=await probe(new URL('/api/v1/tasks',base),{headers});
if(direct.status!==200||direct.data?.status!==200||direct.data?.data?.queueAvailable!==true)throw Error('Persistent queue not verified (HTTP '+direct.status+').');
const gateway=await probe(origin+'/api/sako/film',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer '+owner},body:JSON.stringify({action:'check'})});
if(gateway.status!==200||gateway.data?.queueAvailable!==true||typeof gateway.data?.connected!=='boolean'||gateway.data?.transport!=='service-binding'){const code=typeof gateway.data?.code==='string'&&/^[A-Z_]{1,40}$/.test(gateway.data.code)?gateway.data.code:'UNVERIFIED';throw Error('SAKO private gateway/queue check failed (HTTP '+gateway.status+', '+code+').');}
console.log('PASS: website gateway reaches persistent render queue via private service binding.');
const online=direct.data.data.online===true&&gateway.data.connected===true;
console.log(online?'PASS: recent Android heartbeat verified.':'Renderer offline: queued jobs will wait for the phone. Video rendering not verified.');
if(process.argv.includes('--readiness')&&!online)process.exitCode=1;
