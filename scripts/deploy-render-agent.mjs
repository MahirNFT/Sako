import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const token=process.env.CLOUDFLARE_API_TOKEN,key=process.env.MPT_RENDERER_KEY?.trim();
if(!token||!key||key.length<24)throw Error('Missing deployment or renderer secret');
const base='https://api.cloudflare.com/client/v4/accounts/8cd3c74c816b359895b11913b51da3e4/workers/scripts/sako-render-agent';
const headers={Authorization:'Bearer '+token};
const existing=await fetch(base+'/settings',{headers,redirect:'error'});
if(existing.status!==404&&!existing.ok)throw Error('Worker settings HTTP '+existing.status);
let fresh=existing.status===404;
if(!fresh){const data=await existing.json();if(!data.result?.bindings?.some(b=>b.name==='QUEUE'&&b.class_name==='RenderQueue'))throw Error('Refusing to replace an unrelated Worker');}
const meta={main_module:'worker.mjs',compatibility_date:'2026-11-01',bindings:[{type:'durable_object_namespace',name:'QUEUE',class_name:'RenderQueue'},{type:'secret_text',name:'RENDER_KEY',text:key}],...(fresh?{migrations:{new_tag:'v1',new_sqlite_classes:['RenderQueue']}}:{})};
const form=new FormData();form.set('metadata',new Blob([JSON.stringify(meta)],{type:'application/json'}));form.set('worker.mjs',new Blob([await readFile('renderer/relay-worker.mjs')],{type:'application/javascript+module'}),'worker.mjs');
const r=await fetch(base,{method:'PUT',headers,body:form,redirect:'error'});
if(!r.ok){const d=await r.json().catch(()=>({}));console.error('Upload HTTP',r.status,'Cloudflare error codes:',d.errors?.map(e=>e.code));throw Error('Relay deploy failed');}
const sub=await fetch(base+'/subdomain',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({enabled:true,previews_enabled:false}),redirect:'error'});if(!sub.ok)throw Error('Enable relay subdomain HTTP '+sub.status);
const origin='https://sako-render-agent.eddieaman475.workers.dev';
const agent=createHash('sha256').update('sako-agent-v1:'+key,'utf8').digest('hex');
async function probe(path,credential,expected){
 const r=await fetch(origin+path,{headers:credential?{'x-api-key':credential,'User-Agent':'SAKO-Render-Agent/1.0'}:{},signal:AbortSignal.timeout(10000),redirect:'error'});
 if(r.status!==expected)return false;
 if(expected===200)return (await r.json()).data?.ready===true;
 await r.body?.cancel();return true;
}
for(let i=0;i<5;i++){
 try{
  const checks=[await probe('/api/v1/health',null,401),await probe('/api/v1/health',key,200),await probe('/agent/health',agent,200),await probe('/agent/health',key,401),await probe('/api/v1/health',agent,401)];
  if(checks.every(Boolean)){console.log('PASS: anonymous access denied, renderer and derived agent credentials accepted only on their respective routes. No phone heartbeat tested.');process.exit(0);}
  console.log('Relay credential checks:',checks.map(v=>v?'pass':'fail').join(', '));
 }catch{console.log('Relay health check temporarily unavailable.');}
 await new Promise(r=>setTimeout(r,5000));
}
throw Error('Relay smoke check failed');
