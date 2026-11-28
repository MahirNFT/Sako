const owner=process.env.SAKO_ACCESS_KEY;
if(!owner||!process.env.GEMINI_API_KEY)throw Error('Missing creative credentials');
const origin='https://sako.eddieaman475.workers.dev';
const res=await fetch(origin+'/api/sako/creative',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+owner,'Content-Type':'application/json'},body:JSON.stringify({mode:'script',prompt:'Write a very short two-line fictional scene in Amharic, with one line of dialogue.',confirmFreePlan:true}),redirect:'error',signal:AbortSignal.timeout(135000)});
const d=await res.json().catch(()=>({}));console.log('Creative gateway HTTP',res.status);
if(!res.ok||typeof d.output!=='string'||!d.output.trim()||!/[\u1200-\u137f]/u.test(d.output)){console.log('Creative diagnostic',typeof d.code==='string'&&/^[A-Z_]{1,40}$/.test(d.code)?d.code:'INVALID_OUTPUT','provider HTTP',Number.isInteger(d.providerStatus)?d.providerStatus:'n/a');throw Error('Live Amharic generation did not pass');}
console.log('PASS: actual Amharic AI text generated through deployed SAKO gateway; model:',d.model);
