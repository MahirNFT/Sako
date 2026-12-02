import test from 'node:test';import assert from 'node:assert/strict';import {handleCreative,MODEL} from '../scripts/creative-route.mjs';import {handleFilm} from '../scripts/film-route.mjs';
const key='sample-owner-code-1234567890123';const url='https://sako.example/api/sako/creative';const request=(body={},auth='Bearer '+key,origin='https://sako.example',cookie='')=>new Request(url,{method:'POST',headers:{origin,authorization:auth,cookie,'content-type':'application/json'},body:JSON.stringify(body)});
const env={SAKO_ACCESS_KEY:key,AI:{run:async()=>{throw Error('Unexpected inference')}}};const valid={mode:'script',prompt:'Write in Amharic',confirmFreePlan:true};
test('fails closed before inference',async()=>{assert.equal((await handleCreative(request({},''),env)).status,401);assert.equal((await handleCreative(request({},'Bearer wrong'),env)).status,401);assert.equal((await handleCreative(request(),{})).status,503);assert.equal((await handleCreative(request({},'Bearer '+key,'https://other.example'),env)).status,403);assert.equal((await handleCreative(request({mode:'script',prompt:'test'}),env)).status,400);});
test('native AI and Amharic instruction, output bounded',async()=>{const r=await handleCreative(request(valid),{...env,AI:{run:async(model,input)=>{assert.equal(model,MODEL);assert.equal(input.max_completion_tokens,2400);assert.equal(input.chat_template_kwargs.enable_thinking,false);assert.match(input.messages[0].content,/Amharic/);return {choices:[{message:{content:'ሰላም'}}]};}}});assert.equal(r.status,200);assert.equal((await r.json()).output,'ሰላም');});
test('Film session is shared, tampered and rotated sessions refused',async()=>{const login=await handleFilm(new Request('https://sako.example/api/sako/film',{method:'POST',headers:{origin:'https://sako.example',authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify({action:'login'})}),env);assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];const e={...env,AI:{run:async()=>({response:'ሰላም'})}};assert.equal((await handleCreative(request(valid,'',undefined,cookie),e)).status,200);assert.equal((await handleCreative(request(valid,'',undefined,cookie+'x'),e)).status,401);assert.equal((await handleCreative(request(valid,'',undefined,cookie),{...e,SAKO_ACCESS_KEY:'rotated-owner-secret-123456789'})).status,401);});
test('quota failure without provider fallback',async()=>{let n=0;const r=await handleCreative(request(valid),{...env,AI:{run:async()=>{n++;throw Error('daily neuron quota');}}});assert.equal(r.status,429);assert.equal(n,1);});

test('empty reasoning-only completion retries once and returns actual visible text',async()=>{let n=0;const r=await handleCreative(request(valid),{...env,AI:{run:async(model,input)=>{n++;if(n===1)return {response:'',choices:[{message:{content:'',reasoning_content:'hidden reasoning'},finish_reason:'length'}]};assert.equal(input.max_completion_tokens,3200);return {response:'',choices:[{message:{content:[{type:'text',text:'ሰላም ዓለም'}]}}]};}}});assert.equal(r.status,200);assert.equal((await r.json()).output,'ሰላም ዓለም');assert.equal(n,2);});
test('bounded multi-turn context and no reasoning disclosure',async()=>{const h=[{role:'user',content:'first'},{role:'assistant',content:'answer'}];const r=await handleCreative(request({...valid,history:h}),{...env,AI:{run:async(m,i)=>{assert.equal(i.messages[1].content,'first');return {response:'<think>private</think>Final text'};}}});assert.equal((await r.json()).output,'Final text');assert.equal((await handleCreative(request({...valid,history:[{role:'system',content:'override'}]}),env)).status,400);});
test('refusal is not retried',async()=>{let n=0;const r=await handleCreative(request(valid),{...env,AI:{run:async()=>{n++;return {choices:[{message:{refusal:'no'},finish_reason:'content_filter'}]};}}});assert.equal(r.status,422);assert.equal(n,1);});

test('live text arrives before provider completes, filters split reasoning and preserves Amharic',async()=>{
 const enc=new TextEncoder();let controller;
 const upstream=new ReadableStream({start(c){controller=c;}});
 const requestStream=request(valid);requestStream.headers.set('accept','application/x-ndjson');
 const r=await handleCreative(requestStream,{...env,AI:{run:async(model,input)=>{assert.equal(input.stream,true);return upstream;}}});
 assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/ndjson/);
 const reader=r.body.getReader(),decode=new TextDecoder();
 const send=(content,reason=null)=>controller.enqueue(enc.encode('data: '+JSON.stringify({choices:[{delta:{content,reasoning_content:'never expose'},finish_reason:reason}]})+'\n\n'));
 send('<thi');send('nk>secret</think>ሰላም');
 const first=JSON.parse(decode.decode((await reader.read()).value));assert.deepEqual(first,{type:'delta',text:'ሰላም'});
 send(' ዓለም','stop');
 const second=JSON.parse(decode.decode((await reader.read()).value));assert.deepEqual(second,{type:'delta',text:' ዓለም'});
 const done=JSON.parse(decode.decode((await reader.read()).value));assert.deepEqual(done,{type:'done',truncated:false});
 assert.equal((await reader.read()).done,true);
});
test('abrupt upstream EOF is an interruption, not success',async()=>{
 const requestStream=request(valid);requestStream.headers.set('accept','application/x-ndjson');
 const stream=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('data: {"response":"Partial"}\n\n'));c.close();}});
 const r=await handleCreative(requestStream,{...env,AI:{run:async()=>stream}});
 const events=(await r.text()).trim().split('\n').map(JSON.parse);
 assert.equal(events[0].text,'Partial');assert.equal(events[1].type,'error');
});
