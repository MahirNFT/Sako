// Owner-only production acceptance. Never print the session, plaintext key or encrypted envelope.
import {webcrypto} from 'node:crypto';
const origin='https://sako.eddieaman475.workers.dev',owner=process.env.SAKO_ACCESS_KEY,expected=process.env.MPT_RENDERER_KEY?.trim();
if(!owner||!expected)throw Error('Missing private acceptance credentials');
const call=(body,headers={})=>fetch(origin+'/api/sako/film',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','x-sako-provision':'android-v1',...headers},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
const pair=await webcrypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['encrypt','decrypt']);
const body={action:'provision-renderer',publicKey:await webcrypto.subtle.exportKey('jwk',pair.publicKey)};
if((await call(body)).status!==401)throw Error('Anonymous provisioning not denied');
if((await call(body,{Authorization:'Bearer '+owner})).status!==401)throw Error('Bearer-only provisioning not denied');
const login=await call({action:'login'},{Authorization:'Bearer '+owner});
const cookie=login.headers.get('set-cookie')?.split(';')[0];if(!login.ok||!cookie)throw Error('Owner session unavailable');
const result=await call(body,{Cookie:cookie});if(!result.ok)throw Error('Device provisioning HTTP '+result.status);
const raw=await result.text();if(raw.includes(expected)||result.headers.get('cache-control')!=='no-store')throw Error('Unsafe provisioning response');
const data=JSON.parse(raw);if(data.algorithm!=='RSA-OAEP-256')throw Error('Unexpected provisioning protocol');
const plain=await webcrypto.subtle.decrypt({name:'RSA-OAEP'},pair.privateKey,Buffer.from(data.envelope,'base64'));
if(new TextDecoder().decode(plain)!==expected)throw Error('Provisioned key did not match configured renderer');
console.log('PASS: authenticated encrypted device provisioning; anonymous and bearer-only requests denied.');
