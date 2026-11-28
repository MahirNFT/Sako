// Bounded private evaluation: one attempt per unverified mode. No retries or paid fallback.
const owner=process.env.SAKO_ACCESS_KEY,token=process.env.CLOUDFLARE_API_TOKEN;
if(!owner||!token)throw Error('Missing deployment credentials');
const origin='https://sako.eddieaman475.workers.dev';
async function request(body,timeout=15000){const r=await fetch(origin+'/api/sako/generate',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+owner,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(timeout)});return {status:r.status,data:await r.json().catch(()=>({}))};}
const models={signature:'@cf/black-forest-labs/flux-2-klein-9b',ultra:'@cf/black-forest-labs/flux-2-dev'};
const caps=await request({action:'capabilities'});
if(caps.status!==200||!Array.isArray(caps.data.modes))throw Error('Cannot verify mode availability');
const passed=['signature','ultra'].filter(m=>caps.data.modes.includes(m));let changed=false;
for(const mode of ['signature','ultra']){
 if(passed.includes(mode)){console.log(mode+': previously verified');continue;}
 try{
  const r=await request({mode,evaluate:true,prompt:'A single blue ceramic cup on a white table, precise studio photography',ratio:'1:1',confirmFreePlan:true,confirmAdvanced:true},180000);
  console.log(mode+' inference HTTP '+r.status);
  if(r.status===200&&r.data.mode===mode&&r.data.model===models[mode]&&typeof r.data.image==='string'&&/^data:image\/(jpeg|png|webp);base64,/.test(r.data.image)&&r.data.image.length>1000){passed.push(mode);changed=true;console.log('PASS: '+mode+' actual image output');}
  else{console.log('Mode remains disabled.');if(r.status===429)break;}
 }catch{console.log(mode+': evaluation failed or timed out; remains disabled');}
}
if(changed){
 const r=await fetch('https://api.cloudflare.com/client/v4/accounts/8cd3c74c816b359895b11913b51da3e4/workers/scripts/sako/secrets',{method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({name:'SAKO_IMAGE_VERIFIED_V1',text:passed.join(','),type:'secret_text'}),redirect:'error',signal:AbortSignal.timeout(30000)});
 if(!r.ok||!(await r.json()).success)throw Error('Verified quality activation failed');
}
for(let i=0;i<5;i++){const c=await request({action:'capabilities'});if(c.status===200&&passed.every(m=>c.data.modes?.includes(m))){console.log('Verified enabled modes: '+c.data.modes.join(', '));break;}if(i===4)throw Error('Mode activation not confirmed');await new Promise(r=>setTimeout(r,3000));}
if(passed.length!==2)throw Error('One or more advanced modes remain unverified; Instant is unchanged.');
