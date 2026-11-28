import test from 'node:test';import assert from 'node:assert/strict';import {buildJob,handleFilm} from '../scripts/film-route.mjs';
const id='00000000-0000-4000-8000-000000000001',env={SAKO_ACCESS_KEY:'private-access-123456789012345',MPT_RENDERER_URL:'https://renderer.example',MPT_RENDERER_KEY:'renderer-key-1234567890123456'};
const req=(body,auth='Bearer '+env.SAKO_ACCESS_KEY)=>new Request('https://sako.example/api/sako/film',{method:'POST',headers:{origin:'https://sako.example',authorization:auth,'content-type':'application/json'},body:JSON.stringify(body)});
test('manual script and terms bypass LLM and block paid footage',()=>{const j=buildJob({mode:'videos',script:'Hello',subject:'Nature',terms:'forest, river',voice:'am-ET-MekdesNeural',source:'aigei',aspect:'9:16'});assert.deepEqual(j.body.video_terms,['forest','river']);assert.equal(j.body.video_source,'pexels');assert.equal(j.body.confirm_aigei_charge,false);assert.equal(j.body.video_count,1);assert.throws(()=>buildJob({mode:'videos',script:'Hello',subject:'Nature',voice:'en-US-JennyNeural',terms:','}));});
test('fails closed without owner or renderer',async()=>{const never=()=>{throw Error('unexpected fetch')};assert.equal((await handleFilm(req({},''),env,never)).status,401);assert.equal((await handleFilm(req({action:'check'}),{SAKO_ACCESS_KEY:env.SAKO_ACCESS_KEY},never)).status,503);});
test('only approved same-origin task artifacts returned',async()=>{const fake=async(url,opts)=>{assert.equal(url.pathname,'/api/v1/tasks/'+id);assert.equal(opts.headers['x-api-key'],env.MPT_RENDERER_KEY);assert.equal(opts.redirect,'error');return Response.json({status:200,data:{task_id:id,state:1,progress:100,videos:['/tasks/'+id+'/final-1.mp4','https://evil.example/tasks/'+id+'/bad.mp4','/tasks/'+id+'/bad.html']}});};const r=await handleFilm(req({action:'status',taskId:id}),env,fake);assert.equal(r.status,200);assert.deepEqual((await r.json()).files,['final-1.mp4']);assert.equal((await handleFilm(req({action:'download',taskId:id,file:'bad.html'}),env,fake)).status,404);});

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
