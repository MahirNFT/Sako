import {equal,COOKIE,validSession} from './owner-session.mjs';
export const MODEL='@cf/google/gemma-4-26b-a4b-it';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const instructions={
 enhance:'Rewrite the supplied creative brief as one vivid production-ready image prompt. Preserve requested subjects, identity, culture and composition. Describe lighting, lens, framing and style. Return only the prompt, at most 1800 characters.',
 storyboard:'Create a concise cinematic storyboard from the supplied brief, with numbered shots, camera angle, action, lighting, duration and continuity. Return plain text.',
 script:'Write a concise original short-film script from the supplied brief, including scene headings, action, dialogue in the requested language, and a strong ending. Return plain text.'
};
export async function handleCreative(request,env){
 if(request.headers.get('origin')!==new URL(request.url).origin)return reply({error:'Open the SAKO creative assistant directly.'},403);
 const auth=request.headers.get('authorization')||'';
 const bearer=auth.startsWith('Bearer ')&&auth.length<=263;
 if(!bearer&&!(request.headers.get('cookie')||'').includes(COOKIE+'='))return reply({error:'Sign in to SAKO first.'},401);
 if(!env.SAKO_ACCESS_KEY||env.SAKO_ACCESS_KEY.length<24)return reply({error:'Owner credentials are not configured.'},503);
 if(!(bearer&&await equal(auth.slice(7),env.SAKO_ACCESS_KEY))&&!await validSession(request,env.SAKO_ACCESS_KEY))return reply({error:'Owner session expired or invalid.'},401);
 if(!env.AI)return reply({error:'SAKO AI engine is not configured.'},503);
 if(!(request.headers.get('content-type')||'').startsWith('application/json'))return reply({error:'JSON required.'},415);
 let input;try{const reader=request.body.getReader();let size=0,raw='';const decoder=new TextDecoder();try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>16000){await reader.cancel();return reply({error:'Brief too large.'},413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();input=JSON.parse(raw);}finally{reader.releaseLock();}}catch{return reply({error:'Invalid request.'},400);}
 if(!input||!Object.hasOwn(instructions,input.mode)||typeof input.prompt!=='string'||!input.prompt.trim()||input.prompt.length>3000||input.confirmFreePlan!==true)return reply({error:'Choose a task, enter a brief of up to 3000 characters and confirm free-plan use.'},400);
 try{
  const data=await env.AI.run(MODEL,{messages:[{role:'system',content:instructions[input.mode]+' Respond in the requested language, including Amharic. Return only the requested creative text, not reasoning.'},{role:'user',content:input.prompt.trim()}],max_completion_tokens:1200,temperature:0.7,stream:false});
  const output=typeof data?.response==='string'?data.response:data?.choices?.[0]?.message?.content;
  if(typeof output!=='string'||!output.trim())return reply({error:'AI returned no usable text. Try a shorter brief.',code:'EMPTY_OUTPUT'},502);
  return reply({output:output.trim().slice(0,12000),model:MODEL});
 }catch(e){
  const quota=/quota|neuron|rate.limit|daily.limit|1031|429/i.test(String(e?.message||''));
  return reply({error:quota?'Cloudflare AI daily quota reached. No paid fallback attempted.':'Cloudflare creative inference failed. Try again later.',code:quota?'QUOTA':'AI_INFERENCE'},quota?429:502);
 }
}
