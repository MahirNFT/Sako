const key=process.env.SAKO_ACCESS_KEY;
if(!key||key.length<24)throw Error('Missing owner access secret');
const res=await fetch('https://api.cloudflare.com/client/v4/accounts/8cd3c74c816b359895b11913b51da3e4/workers/scripts/sako/secrets',{method:'PUT',headers:{Authorization:'Bearer '+process.env.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({name:'SAKO_ACCESS_KEY',text:key,type:'secret_text'}),redirect:'error'});
if(!res.ok||!(await res.json()).success)throw Error('Owner secret installation failed');
console.log('Owner secret installed securely; Gemini is not used.');
