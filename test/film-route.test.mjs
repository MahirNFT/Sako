import test from 'node:test';import assert from 'node:assert/strict';import {buildJob,handleFilm} from '../scripts/film-route.mjs';
const id='00000000-0000-4000-8000-000000000001',env={SAKO_ACCESS_KEY:'private-access-123456789012345',MPT_RENDERER_URL:'https://renderer.example',MPT_RENDERER_KEY:'renderer-key-1234567890123456'};
const req=(body,auth='Bearer '+env.SAKO_ACCESS_KEY)=>new Request('https://sako.example/api/sako/film',{method:'POST',headers:{origin:'https://sako.example',authorization:auth,'content-type':'application/json'},body:JSON.stringify(body)});
test('manual script and terms bypass LLM and block paid footage',()=>{const j=buildJob({mode:'videos',script:'Hello',subject:'Nature',terms:'forest, river',voice:'am-ET-MekdesNeural',source:'aigei',aspect:'9:16'});assert.deepEqual(j.body.video_terms,['forest','river']);assert.equal(j.body.video_source,'pexels');assert.equal(j.body.confirm_aigei_charge,false);assert.equal(j.body.video_count,1);assert.throws(()=>buildJob({mode:'videos',script:'Hello',subject:'Nature',voice:'en-US-JennyNeural',terms:','}));});
test('fails closed without owner or renderer',async()=>{const never=()=>{throw Error('unexpected fetch')};assert.equal((await handleFilm(req({},''),env,never)).status,401);assert.equal((await handleFilm(req({action:'check'}),{SAKO_ACCESS_KEY:env.SAKO_ACCESS_KEY},never)).status,503);});
test('only approved same-origin task artifacts returned',async()=>{const fake=async(url,opts)=>{assert.equal(url.pathname,'/api/v1/tasks/'+id);assert.equal(opts.headers['x-api-key'],env.MPT_RENDERER_KEY);assert.equal(opts.redirect,'manual');return Response.json({status:200,data:{task_id:id,state:1,progress:100,videos:['/tasks/'+id+'/final-1.mp4','https://evil.example/tasks/'+id+'/bad.mp4','/tasks/'+id+'/bad.html']}});};const r=await handleFilm(req({action:'status',taskId:id}),env,fake);assert.equal(r.status,200);assert.deepEqual((await r.json()).files,['final-1.mp4']);assert.equal((await handleFilm(req({action:'download',taskId:id,file:'bad.html'}),env,fake)).status,404);});

test('remembered device uses signed HttpOnly cookie without renderer or raw owner code',async()=>{
 const minimal={SAKO_ACCESS_KEY:env.SAKO_ACCESS_KEY};
 const never=()=>{throw Error('no renderer calls expected')};
 const r=await handleFilm(req({action:'login'}),minimal,never);
 assert.equal(r.status,200);
 const cookie=r.headers.get('set-cookie');
 assert.match(cookie,/HttpOnly; Secure; SameSite=Strict/);assert.match(cookie,/Max-Age=2592000/);assert.ok(!cookie.includes(minimal.SAKO_ACCESS_KEY));
 const token=cookie.split(';')[0];
 const sessionReq=(action,c=token,origin='https://sako.example')=>new Request('https://sako.example/api/sako/film',{method:'POST',headers:{origin,cookie:c,'content-type':'application/json'},body:JSON.stringify({action})});
 assert.equal((await handleFilm(sessionReq('session'),minimal,never)).status,200);
 const tampered=token.slice(0,-1)+(token.endsWith('a')?'b':'a');
 assert.equal((await handleFilm(sessionReq('session',tampered),minimal,never)).status,401);
 assert.equal((await handleFilm(sessionReq('session',token,'https://other.example'),minimal,never)).status,403);
 assert.equal((await handleFilm(sessionReq('session'),{SAKO_ACCESS_KEY:'rotated-owner-key-123456789012'},never)).status,401);
 const logout=await handleFilm(sessionReq('logout'),minimal,never);assert.match(logout.headers.get('set-cookie'),/Max-Age=0/);
 assert.equal((await handleFilm(sessionReq('check'),minimal,never)).status,503);
});

test('local footage requires no stock keywords or API',()=>{const j=buildJob({mode:'videos',script:'Hello',subject:'My clip',voice:'en-US-GuyNeural',source:'local'});assert.equal(j.body.video_source,'local');assert.deepEqual(j.body.video_terms,[]);});

test('gateway normalizes renderer credentials and reports upstream status without leaking secrets',async()=>{const e={...env,MPT_RENDERER_URL:'  '+env.MPT_RENDERER_URL+'\n',MPT_RENDERER_KEY:env.MPT_RENDERER_KEY+'\n'};const f=async(url,opts)=>{assert.equal(url.href,'https://renderer.example/api/v1/tasks');assert.equal(opts.headers['x-api-key'],env.MPT_RENDERER_KEY);return Response.json({status:503,data:{error:'offline'}},{status:503});};const res=await handleFilm(req({action:'check'}),e,f);assert.equal(res.status,502);assert.deepEqual(await res.json(),{error:'Renderer HTTP 503'});});

test('offline relay remains available for durable queue without claiming online',async()=>{const res=await handleFilm(req({action:'check'}),env,async()=>Response.json({status:200,data:{online:false,queueAvailable:true,lastSeen:123,capabilities:{native:true,local:true}}}));assert.equal(res.status,200);const d=await res.json();assert.equal(d.connected,false);assert.equal(d.queueAvailable,true);assert.equal(d.lastSeen,123);});

test('production relay uses private binding for every operation and never falls back to public fetch',async()=>{const e={...env,MPT_RENDERER_URL:'https://sako-render-agent.eddieaman475.workers.dev'};const never=()=>{throw Error('public fetch forbidden');};let calls=[];e.RENDER_RELAY={fetch:async(request)=>{assert.equal(request.headers.get('x-api-key'),env.MPT_RENDERER_KEY);const p=new URL(request.url).pathname;calls.push(p);if(p==='/api/v1/tasks')return Response.json({status:200,data:{online:false,queueAvailable:true,capabilities:{native:true,local:true}}});if(p==='/api/v1/audio'){assert.equal(request.method,'POST');assert.equal((await request.json()).video_script,'Hello');return Response.json({status:200,data:{task_id:id}});}if(p==='/api/v1/tasks/'+id)return Response.json({status:200,data:{task_id:id,state:1,progress:100,audio_file:'/tasks/'+id+'/narration.mp3'}});if(p==='/api/v1/download/'+id+'/narration.mp3')return new Response(new Uint8Array([1,2,3]),{headers:{'content-length':'3'}});throw Error('Unexpected endpoint');}};const check=await handleFilm(req({action:'check'}),e,never);assert.equal(check.status,200);const d=await check.json();assert.equal(d.transport,'service-binding');assert.equal(d.connected,false);assert.equal(d.queueAvailable,true);assert.equal((await handleFilm(req({action:'start',confirm:true,mode:'audio',script:'Hello',voice:'en-US-GuyNeural'}),e,never)).status,200);const download=await handleFilm(req({action:'download',taskId:id,file:'narration.mp3'}),e,never);assert.equal(download.status,200);assert.deepEqual([...new Uint8Array(await download.arrayBuffer())],[1,2,3]);assert.equal(calls.length,4);const missing=await handleFilm(req({action:'check'}),{...e,RENDER_RELAY:undefined},never);assert.equal(missing.status,503);assert.equal((await missing.json()).code,'RELAY_BINDING_MISSING');const failed=await handleFilm(req({action:'check'}),{...e,RENDER_RELAY:{fetch:async()=>{throw Error('private detail');}}},never);assert.equal(failed.status,502);assert.equal((await failed.json()).code,'RELAY_TRANSPORT');});

test('Workers-compatible manual redirect policy blocks credential forwarding for binding and HTTPS',async()=>{let calls=0;const redirect=()=>{calls++;return new Response(null,{status:302,headers:{location:'https://untrusted.example'}});};const e={...env,MPT_RENDERER_URL:'https://sako-render-agent.eddieaman475.workers.dev',RENDER_RELAY:{fetch:async req=>{assert.equal(req.redirect,'manual');return redirect();}}};const r=await handleFilm(req({action:'check'}),e,()=>{throw Error('Public fallback forbidden')});assert.equal(r.status,502);assert.equal((await r.json()).code,'RELAY_REDIRECT');assert.equal(calls,1);const p=await handleFilm(req({action:'check'}),env,async(url,opts)=>{assert.equal(opts.redirect,'manual');return redirect();});assert.equal(p.status,502);assert.equal(calls,2);});

test('device provisioning requires signed owner session and returns only encrypted renderer credential',async()=>{
 const {createSession,COOKIE}=await import('../scripts/owner-session.mjs');
 const {webcrypto}=await import('node:crypto');
 const kp=await webcrypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['encrypt','decrypt']);
 const publicKey=await webcrypto.subtle.exportKey('jwk',kp.publicKey);
 const e={...env,MPT_RENDERER_URL:'https://sako-render-agent.eddieaman475.workers.dev',MPT_RENDERER_KEY:'test-renderer-key-12345678901234567890'};
 const body={action:'provision-renderer',publicKey};
 const session=COOKIE+'='+await createSession(e.SAKO_ACCESS_KEY);
 const request=(auth,cookie,origin='https://sako.example',payload=body,version='android-v1')=>new Request('https://sako.example/api/sako/film',{method:'POST',headers:{origin,authorization:auth,cookie,'content-type':'application/json','x-sako-provision':version},body:JSON.stringify(payload)});
 const never=()=>{throw Error('No relay request expected')};
 assert.equal((await handleFilm(request('',''),e,never)).status,401);
 assert.equal((await handleFilm(request('Bearer '+e.SAKO_ACCESS_KEY,''),e,never)).status,401);
 assert.equal((await handleFilm(request('',session,'https://elsewhere.example'),e,never)).status,403);
 assert.equal((await handleFilm(request('',session,undefined,{...body,publicKey:{kty:'RSA',e:'AQAB',n:'bad'}}),e,never)).status,400);
 assert.equal((await handleFilm(request('',session,undefined,body,'invalid'),e,never)).status,400);
 const response=await handleFilm(request('',session),e,never);assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
 const raw=await response.text();assert.ok(!raw.includes(e.MPT_RENDERER_KEY));const d=JSON.parse(raw);assert.equal(d.algorithm,'RSA-OAEP-256');
 const plain=await webcrypto.subtle.decrypt({name:'RSA-OAEP'},kp.privateKey,Buffer.from(d.envelope,'base64'));assert.equal(new TextDecoder().decode(plain),e.MPT_RENDERER_KEY);
});
