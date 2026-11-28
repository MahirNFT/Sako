const origin='https://sako.eddieaman475.workers.dev',owner=process.env.SAKO_ACCESS_KEY;
if(!owner)throw Error('Missing owner credential');
const res=await fetch(origin+'/api/sako/generate',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+owner,'Content-Type':'application/json'},body:JSON.stringify({prompt:'A single blue ceramic cup on a white table, simple studio photograph',ratio:'1:1',confirmFreePlan:true}),redirect:'error',signal:AbortSignal.timeout(120000)});
const d=await res.json().catch(()=>({}));console.log('Image gateway HTTP',res.status);
if(!res.ok||typeof d.image!=='string'||!/^data:image\/(jpeg|png|webp);base64,/.test(d.image)||d.image.length<1000){console.log('Image diagnostic',typeof d.code==='string'&&/^[A-Z_]{1,40}$/.test(d.code)?d.code:'INVALID_OUTPUT');throw Error('Live image inference did not pass');}console.log('PASS: actual image generated through SAKO owner gateway.');
