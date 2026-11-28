const base='https://api.cloudflare.com/client/v4/accounts/8cd3c74c816b359895b11913b51da3e4/workers/scripts/sako/secrets';
const headers={Authorization:'Bearer '+process.env.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'};
if(!process.env.GEMINI_API_KEY||!process.env.SAKO_ACCESS_KEY||process.env.SAKO_ACCESS_KEY.length<24)throw Error('Missing private credentials');
// Access code first: never expose a shared provider key through an unauthenticated route.
for(const name of ['SAKO_ACCESS_KEY','GEMINI_API_KEY']){
 const res=await fetch(base,{method:'PUT',headers,body:JSON.stringify({name,text:process.env[name],type:'secret_text'}),redirect:'error'});
 const data=await res.json();if(!res.ok||!data.success)throw Error('Cloudflare secret installation failed for '+name+' (HTTP '+res.status+')');
 console.log('Installed '+name+' as encrypted Worker secret.');
}
// Metadata is not evidence of generation. The separate live smoke check verifies output.
let available=0;
for(const model of ['gemini-3.5-flash-lite','gemini-3.1-flash-lite']){
 const res=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model,{headers:{'x-goog-api-key':process.env.GEMINI_API_KEY},redirect:'error',signal:AbortSignal.timeout(15000)});
 console.log('Model metadata',model,'HTTP',res.status);if(res.ok)available++;await res.body?.cancel();
}
if(!available)throw Error('Neither configured Gemini model is accessible.');
