// Isolate-local protection; not an account-wide quota or distributed semaphore.
let active=0;
const MAX_ACTIVE=2;
export class BusyError extends Error {constructor(){super('Inference capacity busy');this.name='BusyError';}}
export async function runAI(env,model,input){
 if(active>=MAX_ACTIVE)throw new BusyError();
 active++;
 const start=performance.now();let outcome='ok';
 try{return await env.AI.run(model,input);}
 catch(e){outcome='error';throw e;}
 finally{active--;console.log(JSON.stringify({event:'sako.inference',model,outcome,ms:Math.round(performance.now()-start)}));}
}
export async function observe(kind,handler,request,env){
 const start=performance.now(),id=crypto.randomUUID();let status=500;
 try{const response=await handler(request,env);status=response.status;response.headers.set('X-Request-ID',id);response.headers.set('Server-Timing','sako;dur='+Math.round(performance.now()-start));return response;}
 finally{console.log(JSON.stringify({event:'sako.request',kind,id,status,ms:Math.round(performance.now()-start)}));}
}
const ascii=(b,i,n)=>String.fromCharCode(...b.subarray(i,i+n));
const maxPixels=40000000;
const dimensionsOK=(w,h)=>w>0&&h>0&&w*h<=maxPixels;
export function validateImage(encoded){
 if(typeof encoded!=='string'||encoded.length<16||encoded.length>10000000||encoded.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw Error('Invalid image encoding');
 const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),v=new DataView(bytes.buffer),n=bytes.length;
 let mime;
 if(n>=45&&ascii(bytes,0,8)==='\x89PNG\r\n\x1a\n'){
  if(v.getUint32(8)!==13||ascii(bytes,12,4)!=='IHDR'||!dimensionsOK(v.getUint32(16),v.getUint32(20)))throw Error('Invalid PNG header');
  let pos=8,idat=false,end=false;
  while(pos+12<=n){const len=v.getUint32(pos),type=ascii(bytes,pos+4,4);if(len>n-pos-12)throw Error('Truncated PNG');if(type==='IDAT'&&len>0)idat=true;pos+=len+12;if(type==='IEND'){end=len===0&&pos===n;break;}}
  if(!idat||!end)throw Error('Incomplete PNG');mime='image/png';
 }else if(n>=20&&bytes[0]===255&&bytes[1]===216&&bytes[n-2]===255&&bytes[n-1]===217){
  let pos=2,sof=false,scan=false;
  while(pos+3<n){if(bytes[pos++]!==255)break;while(bytes[pos]===255)pos++;const marker=bytes[pos++];if(marker===218){scan=sof;break;}if(marker===216||marker===217||pos+2>n)break;const len=v.getUint16(pos);if(len<2||pos+len>n)break;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)){if(len<8||!dimensionsOK(v.getUint16(pos+5),v.getUint16(pos+3)))throw Error('Invalid JPEG dimensions');sof=true;}pos+=len;}
  if(!sof||!scan)throw Error('Incomplete JPEG');mime='image/jpeg';
 }else if(n>=30&&ascii(bytes,0,4)==='RIFF'&&ascii(bytes,8,4)==='WEBP'){
  if(v.getUint32(4,true)+8!==n)throw Error('Truncated WebP');let pos=12,found=false;
  while(pos+8<=n){const type=ascii(bytes,pos,4),len=v.getUint32(pos+4,true),start=pos+8;if(len>n-start)throw Error('Invalid WebP chunk');if(type==='VP8 '&&len>=10&&bytes[start+3]===157&&bytes[start+4]===1&&bytes[start+5]===42)found=dimensionsOK(v.getUint16(start+6,true)&16383,v.getUint16(start+8,true)&16383);if(type==='VP8L'&&len>=5&&bytes[start]===47){const packed=v.getUint32(start+1,true);found=dimensionsOK((packed&16383)+1,((packed>>>14)&16383)+1);}pos=start+len+(len%2);}
  if(!found||pos!==n)throw Error('Incomplete WebP');mime='image/webp';
 }else throw Error('Unsupported image');
 return {bytes,mime};
}
