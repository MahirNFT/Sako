const MODEL='@cf/black-forest-labs/flux-2-klein-4b';
const ACCOUNT='8cd3c74c816b359895b11913b51da3e4';
const LIMIT=300000;
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function POST(request){
  const origin=request.headers.get('origin');
  if(!origin||origin!==new URL(request.url).origin)return reply({error:'Open the SAKO image lab directly.'},403);
  const auth=request.headers.get('authorization')||'';
  if(!/^Bearer [A-Za-z0-9_-]{20,200}$/.test(auth))return reply({error:'A dedicated Workers AI token is required.'},401);
  if(!(request.headers.get('content-type')||'').startsWith('application/json'))return reply({error:'JSON required.'},415);
  const declared=Number(request.headers.get('content-length')||0);
  if(declared>LIMIT)return reply({error:'Reference image too large.'},413);
  let input;
  try{
    const reader=request.body.getReader();let total=0;const decoder=new TextDecoder();let raw='';
    try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>LIMIT){await reader.cancel();return reply({error:'Reference image too large.'},413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();input=JSON.parse(raw);}finally{reader.releaseLock();}
  }catch{return reply({error:'Invalid request.'},400);}
  if(!input||input.confirmFreePlan!==true||typeof input.prompt!=='string'||!input.prompt.trim()||input.prompt.length>2048)return reply({error:'Enter a prompt (1–2048 characters) and confirm the free plan.'},400);
  const sizes={'1:1':[512,512],'9:16':[512,896],'16:9':[896,512]};
  if(!Object.hasOwn(sizes,input.ratio))return reply({error:'Unsupported aspect ratio.'},400);
  const form=new FormData();form.set('prompt',input.prompt.trim());form.set('width',String(sizes[input.ratio][0]));form.set('height',String(sizes[input.ratio][1]));
  if(input.image){
    if(typeof input.image!=='string'||input.image.length>250000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(input.image))return reply({error:'Reference must be a compressed JPEG.'},400);
    let bytes;try{bytes=Uint8Array.from(atob(input.image.split(',')[1]),x=>x.charCodeAt(0));}catch{return reply({error:'Invalid reference image.'},400);}
    if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255)return reply({error:'Invalid JPEG.'},400);
    form.set('input_image_0',new Blob([bytes],{type:'image/jpeg'}),'reference.jpg');
  }
  try{
    const upstream=await fetch('https://api.cloudflare.com/client/v4/accounts/'+ACCOUNT+'/ai/run/'+MODEL,{method:'POST',headers:{Authorization:auth},body:form,redirect:'error',signal:AbortSignal.timeout(90000)});
    if(!upstream.ok)return reply({error:upstream.status===401||upstream.status===403?'Cloudflare rejected the AI token or model access.':upstream.status===429?'AI quota or rate limit reached.':'Cloudflare generation failed. Try again later.',providerStatus:upstream.status},upstream.status===429?429:upstream.status===401||upstream.status===403?403:502);
    const result=await upstream.json();const image=result?.result?.image||result?.image;
    if(typeof image!=='string'||!image||image.length>10000000||! /^[A-Za-z0-9+/]+={0,2}$/.test(image))return reply({error:'Provider returned no valid image.'},502);
    let prefix;try{prefix=atob(image.slice(0,16));}catch{return reply({error:'Invalid generated image.'},502);}
    const mime=prefix.startsWith('\xFF\xD8\xFF')?'image/jpeg':prefix.startsWith('\x89PNG\r\n\x1a\n')?'image/png':prefix.startsWith('RIFF')&&prefix.slice(8,12)==='WEBP'?'image/webp':null;
    if(!mime)return reply({error:'Unsupported generated image format.'},502);
    return reply({image:'data:'+mime+';base64,'+image,model:MODEL});
  }catch{return reply({error:'Generation request timed out or failed.'},502);}
}
