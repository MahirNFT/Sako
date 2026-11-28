import {runAI,BusyError,validateImage} from './runtime.mjs';
import {equal,COOKIE,validSession} from './owner-session.mjs';
const MODELS=Object.freeze({instant:'@cf/black-forest-labs/flux-2-klein-4b',signature:'@cf/black-forest-labs/flux-2-klein-9b',ultra:'@cf/black-forest-labs/flux-2-dev'});
const available=env=>['instant',...['signature','ultra'].filter(m=>(env.SAKO_IMAGE_VERIFIED_V1||'').split(',').includes(m))];
const sizesFor=mode=>mode==='signature'?{'1:1':[1024,1024],'9:16':[768,1344],'16:9':[1344,768]}:{'1:1':[512,512],'9:16':[512,896],'16:9':[896,512]};
const LIMIT=300000;
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function handleImage(request,env){
  const origin=request.headers.get('origin');
  if(!origin||origin!==new URL(request.url).origin)return reply({error:'Open the SAKO image lab directly.'},403);
  const auth=request.headers.get('authorization')||'';
  const bearer=auth.startsWith('Bearer ')&&auth.length<=263;
  if(!bearer&&!(request.headers.get('cookie')||'').includes(COOKIE+'='))return reply({error:'Sign in to SAKO first.'},401);
  if(!env.SAKO_ACCESS_KEY||env.SAKO_ACCESS_KEY.length<24)return reply({error:'Owner access is not configured.'},503);
  const bearerOK=bearer&&await equal(auth.slice(7),env.SAKO_ACCESS_KEY);
  if(!bearerOK&&!await validSession(request,env.SAKO_ACCESS_KEY))return reply({error:'Owner session expired or invalid.'},401);
  if(!env.AI)return reply({error:'SAKO AI engine is not configured.'},503);
  if(!(request.headers.get('content-type')||'').startsWith('application/json'))return reply({error:'JSON required.'},415);
  const declared=Number(request.headers.get('content-length')||0);
  if(declared>LIMIT)return reply({error:'Reference image too large.'},413);
  let input;
  try{
    const reader=request.body.getReader();let total=0;const decoder=new TextDecoder();let raw='';
    try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>LIMIT){await reader.cancel();return reply({error:'Reference image too large.'},413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();input=JSON.parse(raw);}finally{reader.releaseLock();}
  }catch{return reply({error:'Invalid request.'},400);}
  if(input?.action==='capabilities')return reply({modes:available(env)});
  if(!input||input.confirmFreePlan!==true||typeof input.prompt!=='string'||!input.prompt.trim()||input.prompt.length>2048)return reply({error:'Enter a prompt (1–2048 characters) and confirm the free plan.'},400);
  const mode=input.mode??'instant';
  if(typeof mode!=='string'||!Object.hasOwn(MODELS,mode))return reply({error:'Unknown image quality mode.'},400);
  // Only the authenticated owner bearer can run an explicit one-off evaluation before activation.
  const evaluation=bearerOK&&input.evaluate===true&&input.ratio==='1:1'&&!input.image;
  if(!available(env).includes(mode)&&!evaluation)return reply({error:'This quality mode is awaiting live verification. Instant remains available.',code:'MODE_UNVERIFIED'},503);
  if(mode!=='instant'&&input.confirmAdvanced!==true)return reply({error:'Confirm the higher quota usage for this quality mode.'},400);
  const sizes=sizesFor(mode);
  if(!Object.hasOwn(sizes,input.ratio))return reply({error:'Unsupported aspect ratio.'},400);
  const form=new FormData();form.set('prompt',input.prompt.trim());form.set('width',String(sizes[input.ratio][0]));form.set('height',String(sizes[input.ratio][1]));if(mode==='ultra')form.set('steps','25');
  if(input.image){
    if(typeof input.image!=='string'||input.image.length>250000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(input.image))return reply({error:'Reference must be a compressed JPEG.'},400);
    let bytes;try{bytes=Uint8Array.from(atob(input.image.split(',')[1]),x=>x.charCodeAt(0));}catch{return reply({error:'Invalid reference image.'},400);}
    if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255)return reply({error:'Invalid JPEG.'},400);
    form.set('input_image_0',new Blob([bytes],{type:'image/jpeg'}),'reference.jpg');
  }
  try{
    const encoded=new Response(form);
    const result=await runAI(env,MODELS[mode],{multipart:{body:encoded.body,contentType:encoded.headers.get('content-type')}});
    const image=result?.image||result?.result?.image;
    let checked;try{checked=validateImage(image);}catch{return reply({error:'Provider returned an invalid or incomplete image.',code:'INVALID_ARTIFACT'},502);}
    const {mime,bytes}=checked;
    if(request.headers.get('accept')==='application/octet-stream')return new Response(bytes,{headers:{'Content-Type':mime,'Content-Length':String(bytes.byteLength),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-SAKO-Mode':mode}});
    return reply({image:'data:'+mime+';base64,'+image,model:MODELS[mode],mode,width:sizes[input.ratio][0],height:sizes[input.ratio][1]});
  }catch(e){if(e instanceof BusyError)return reply({error:'AI engine busy. Try again shortly.',code:'BUSY'},429);const quota=/quota|neuron|rate.limit|daily.limit|1031|429/i.test(String(e?.message||''));return reply({error:quota?'Cloudflare AI quota reached. No paid fallback was attempted.':'Cloudflare image inference failed. Try a smaller reference or retry later.',code:quota?'QUOTA':'AI_INFERENCE'},quota?429:502);}
}
