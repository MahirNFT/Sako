import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,verify} from 'node:crypto';
import {appJWT,allowedRequest,validateMission,baselinePlan,configured,planMission} from '../src/core.mjs';
test('signed JWT has bounded expiry and correct signature',()=>{
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});const jwt=appJWT('42',privateKey,1000);
 const [h,p,s]=jwt.split('.');assert.equal(JSON.parse(Buffer.from(p,'base64url')).exp,1540);
 assert.equal(verify('RSA-SHA256',Buffer.from(h+'.'+p),publicKey,Buffer.from(s,'base64url')),true);
});
test('local requests require trusted host and API header',()=>{
 const req={url:'/api/repos',headers:{host:'127.0.0.1:4317','x-sako-client':'workspace'}};
 assert.equal(allowedRequest(req,4317),true);
 assert.equal(allowedRequest({...req,headers:{...req.headers,origin:'https://evil.example'}},4317),false);
 assert.equal(allowedRequest({...req,headers:{host:'127.0.0.1:4317'}},4317),false);
 assert.equal(allowedRequest({...req,headers:{...req.headers,host:'evil.example'}},4317),false);
});
test('validates mission input',()=>{assert.throws(()=>validateMission({goal:'',repo:'x/y'}));assert.throws(()=>validateMission({goal:'x',repo:'../../x'}));assert.deepEqual(validateMission({goal:' test ',repo:'x/y'}),{goal:'test',repo:'x/y'});});
test('baseline is explicitly non-AI and not executed',()=>{const plan=baselinePlan({goal:'test',repo:'x/y'});assert.match(plan.source,/not AI/);assert.equal(plan.execution,'not started');});
test('configuration is fail closed',()=>assert.equal(configured({GITHUB_APP_ID:'1'}),false));
test('no model means no inference call',async()=>{const plan=await planMission({goal:'test',repo:'x/y'},'',()=>{throw Error('unexpected request');});assert.equal(plan.execution,'not started');});
test('local model output is proposed analysis only',async()=>{const plan=await planMission({goal:'test',repo:'x/y'},'local',async(url)=>{assert.equal(url,'http://127.0.0.1:11434/api/chat');return {ok:true,json:async()=>({message:{content:'Proposed work'}})};});assert.equal(plan.analysis,'Proposed work');assert.equal(plan.execution,'not started');});
