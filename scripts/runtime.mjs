// Isolate-local protection; not an account-wide quota or distributed semaphore.
let active=0;
const MAX_ACTIVE=2;
export class BusyError extends Error {constructor(){super('Inference capacity busy');this.name='BusyError';}}
export async function runAI(env,model,input){
 if(active>=MAX_ACTIVE)throw new BusyError();
 active++;
 const start=performance.now();let released=false;
 const release=outcome=>{if(released)return;released=true;active--;console.log(JSON.stringify({event:'sako.inference',model,outcome,ms:Math.round(performance.now()-start)}));};
 try{
  const result=await env.AI.run(model,input);
  if(input.stream&&typeof result?.getReader==='function'){
   const reader=result.getReader();
   return new ReadableStream({
    async pull(controller){try{const {done,value}=await reader.read();if(done){release('ok');controller.close();}else controller.enqueue(value);}catch(e){release('error');controller.error(e);}},
    async cancel(reason){try{await reader.cancel(reason);}finally{release('cancelled');}}
   },{highWaterMark:0});
  }
  release('ok');return result;
 }catch(e){release('error');throw e;}
}
// Keep the streaming slot occupied until EOF or cancellation. Only visible text deltas leave the server.
export function creativeStream(source){
 if(typeof source?.getReader!=='function')throw Error('Provider did not return a stream');
 const reader=source.getReader(),decoder=new TextDecoder(),encoder=new TextEncoder();
 let buffer='',held='',hidden=false,output='',finished=false,truncated=false,closed=false;
 const line=event=>encoder.encode(JSON.stringify(event)+'\n');
 const filter=(chunk,flush=false)=>{
  held+=chunk;let visible='';
  while(held){
   const tag=hidden?'</think>':'<think>',lower=held.toLowerCase(),index=lower.indexOf(tag);
   if(index>=0){if(!hidden)visible+=held.slice(0,index);held=held.slice(index+tag.length);hidden=!hidden;continue;}
   let keep=0;
   for(let i=1;i<tag.length&&i<=held.length;i++)if(lower.endsWith(tag.slice(0,i)))keep=i;
   if(!hidden)visible+=held.slice(0,held.length-keep);
   held=held.slice(held.length-keep);
   if(flush)held='';
   break;
  }
  return visible;
 };
 const stop=async()=>{if(closed)return;closed=true;try{await reader.cancel();}catch{}};
 return new ReadableStream({
  async pull(controller){
   const emit=chunk=>{const text=filter(chunk).slice(0,12000-output.length);if(text){output+=text;controller.enqueue(line({type:'delta',text}));}if(output.length>=12000){truncated=true;finished=true;}return !!text;};
   try{
    while(!finished){
     const idx=buffer.indexOf('\n');
     if(idx<0){const {done,value}=await reader.read();if(done)throw Error('Unexpected stream end');buffer+=decoder.decode(value,{stream:true});if(buffer.length>262144)throw Error('Oversized stream frame');continue;}
     const row=buffer.slice(0,idx).trim();buffer=buffer.slice(idx+1);
     if(!row.startsWith('data:'))continue;
     const raw=row.slice(5).trim();
     if(raw==='[DONE]'){finished=true;break;}
     if(!raw)continue;
     const data=JSON.parse(raw),choice=data.choices?.[0],delta=choice?.delta;
     if(data.error||choice?.finish_reason==='content_filter'||delta?.refusal)throw Error('Provider rejected response');
     const part=typeof delta?.content==='string'?delta.content:typeof data.response==='string'?data.response:'';
     const emitted=part&&emit(part);
     if(choice?.finish_reason==='length')truncated=true;
     if(choice?.finish_reason==='stop'||choice?.finish_reason==='length'||data.done===true)finished=true;
     if(emitted&&!finished)return;
    }
    const tail=filter('',true);if(tail&&output.length<12000){const text=tail.slice(0,12000-output.length);output+=text;controller.enqueue(line({type:'delta',text}));}
    if(!output.trim())throw Error('Empty output');
    controller.enqueue(line({type:'done',truncated}));controller.close();await stop();
   }catch{controller.enqueue(line({type:'error',error:'Response interrupted. Retry when ready.'}));controller.close();await stop();}
  },
  async cancel(){await stop();}
 },{highWaterMark:0});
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
