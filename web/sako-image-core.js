export const STYLES=Object.freeze({original:'',cinematic:'Cinematic composition, natural film lighting, carefully framed, subtle film texture.',portrait:'Editorial portrait photography, natural skin texture, balanced light, shallow depth of field.',product:'Professional product photography, precise composition, controlled studio lighting.',illustration:'Expressive illustration, intentional linework, cohesive visual composition.',documentary:'Documentary photography, authentic details, natural light and candid composition.'});
export const RATIOS=Object.freeze({'1:1':'512 × 512','9:16':'512 × 896','16:9':'896 × 512'});
export const QUALITY=Object.freeze({instant:'Instant',signature:'Signature',ultra:'Ultra'});
export const resolution=(mode,ratio)=>mode==='signature'?({'1:1':'1024 × 1024','9:16':'768 × 1344','16:9':'1344 × 768'})[ratio]:RATIOS[ratio];
export function composePrompt(prompt,style='original'){
 if(typeof prompt!=='string'||!Object.hasOwn(STYLES,style))throw Error('Choose a valid prompt and style.');
 const text=[prompt.trim(),STYLES[style]].filter(Boolean).join('\n\n');
 if(!prompt.trim()||text.length>2048)throw Error('Keep the prompt and style together within 2048 characters.');
 return text;
}
export function validImage(s){return typeof s==='string'&&s.length<=10000030&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(s);}
export function extension(s){return s.startsWith('data:image/png;')?'png':s.startsWith('data:image/webp;')?'webp':'jpg';}
export function cleanGallery(rows,max=8,limit=24000000){
 if(!Array.isArray(rows))return [];
 const out=[];let bytes=0;
 for(const r of rows){if(!r||typeof r.id!=='string'||!/^[a-f0-9-]{36}$/i.test(r.id)||!validImage(r.image)||typeof r.prompt!=='string'||r.prompt.length>2048||!Object.hasOwn(RATIOS,r.ratio)||!Object.hasOwn(STYLES,r.style)||!Number.isFinite(r.created)||r.created<0)continue;
  if(out.some(x=>x.id===r.id)||out.length>=max||bytes+r.image.length>limit)continue;
  out.push({id:r.id,image:r.image,prompt:r.prompt,ratio:r.ratio,style:r.style,created:r.created,referenceUsed:r.referenceUsed===true,...(Object.hasOwn(QUALITY,r.mode)?{mode:r.mode}:{})});bytes+=r.image.length;
 }return out;
}
