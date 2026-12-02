import test from 'node:test';
import assert from 'node:assert/strict';
import {runAI,BusyError,observe,validateImage} from '../scripts/runtime.mjs';
test('inference concurrency is bounded and slots release after failure',async()=>{
 let release;const pending=new Promise(r=>{release=r;});const env={AI:{run:()=>pending}};
 const a=runAI(env,'image',{}),b=runAI(env,'text',{});
 await assert.rejects(runAI(env,'image',{}),BusyError);
 release('done');await Promise.all([a,b]);
 await assert.rejects(runAI({AI:{run:async()=>{throw Error('provider');}}},'image',{}));
 assert.equal(await runAI({AI:{run:async()=>42}},'text',{}),42);
});
test('request timing and opaque ID exposed without body mutation',async()=>{
 const r=await observe('film',async()=>Response.json({ok:true}),new Request('https://sako.example'),{});
 assert.match(r.headers.get('server-timing'),/^sako;dur=\d+$/);assert.match(r.headers.get('x-request-id'),/^[a-f0-9-]{36}$/);assert.deepEqual(await r.json(),{ok:true});
});
test('reject missing, truncated or disguised image payloads',()=>{
 for(const payload of ['',null,'/9j/AA==','aGVsbG8gd29ybGQ=','iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB'])assert.throws(()=>validateImage(payload));
});

test('streaming inference retains its slot until cancellation',async()=>{
 const env={AI:{run:async()=>new ReadableStream({})}};
 const a=await runAI(env,'text',{stream:true}),b=await runAI(env,'text',{stream:true});
 await assert.rejects(runAI(env,'text',{stream:true}),BusyError);
 await a.cancel();await b.cancel();
 assert.equal(await runAI({AI:{run:async()=>42}},'text',{}),42);
});
