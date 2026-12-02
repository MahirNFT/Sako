import {runAI,BusyError,creativeStream} from './runtime.mjs';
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
 let input;try{const reader=request.body.getReader();let size=0,raw='';const decoder=new TextDecoder();try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>42000){await reader.cancel();return reply({error:'Brief too large.'},413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();input=JSON.parse(raw);}finally{reader.releaseLock();}}catch{return reply({error:'Invalid request.'},400);}
 if(!input||!Object.hasOwn(instructions,input.mode)||typeof input.prompt!=='string'||!input.prompt.trim()||input.prompt.length>3000||input.confirmFreePlan!==true)return reply({error:'Choose a task, enter a brief of up to 3000 characters and confirm free-plan use.'},400);
 const context=input.history??[];
 if(!Array.isArray(context)||context.length>4||context.length%2||context.some((m,i)=>!m||m.role!==(i%2?'assistant':'user')||typeof m.content!=='string'||!m.content.trim()||m.content.length>3500)||context.reduce((n,m)=>n+m.content.length,0)>6500)return reply({error:'Conversation context is too large. Start a new chat.',code:'CONTEXT_LIMIT'},400);
 const messages=[{role:'system',content:instructions[input.mode]+' Respond in the language requested by the user, including natural Amharic when requested. Write the actual requested creative work immediately, without analysis or reasoning. Keep the response complete and concise. Use readable headings, paragraphs and dialogue.'},...context.map(m=>({role:m.role,content:m.content})),{role:'user',content:input.prompt.trim()}];
 try{
  if(request.headers.get('accept')==='application/x-ndjson'){
   const source=await runAI(env,MODEL,{messages,max_completion_tokens:input.mode==='enhance'?900:2400,chat_template_kwargs:{enable_thinking:false},temperature:0.7,stream:true});
   return new Response(creativeStream(source),{headers:{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store, no-transform','X-Content-Type-Options':'nosniff'}});
  }
  for(let attempt=0;attempt<2;attempt++){
   const data=await runAI(env,MODEL,{messages,max_completion_tokens:input.mode==='enhance'?(attempt?1200:900):(attempt?3200:2400),chat_template_kwargs:{enable_thinking:false},temperature:attempt?0.4:0.7,stream:false});
   const output=extractCreativeText(data);
   if(output)return reply({output:output.slice(0,12000),model:MODEL,truncated:data?.choices?.[0]?.finish_reason==='length'||output.length>12000});
   // Retry only a completed, empty non-refusal response. Never retry transport, quota or refusal failures.
   const reason=data?.choices?.[0]?.finish_reason;
   if(reason==='content_filter'||data?.choices?.[0]?.message?.refusal)return reply({error:'The AI could not fulfill this request. Revise your brief.',code:'REFUSED'},422);
  }
  return reply({error:'The AI completed without returning a script. Your brief is preserved; try again or start a new conversation.',code:'EMPTY_OUTPUT'},502);
 }catch(e){
  if(e instanceof BusyError)return reply({error:'AI engine busy. Try again shortly.',code:'BUSY'},429);
  const quota=/quota|neuron|rate.limit|daily.limit|1031|429/i.test(String(e?.message||''));
  return reply({error:quota?'Daily AI quota or capacity reached. Try again later; no paid fallback was attempted.':'SAKO AI could not complete the request. Your brief is preserved.',code:quota?'QUOTA':'AI_INFERENCE'},quota?429:502);
 }
}
export function extractCreativeText(data){
 const text=v=>typeof v==='string'?v:Array.isArray(v)?v.filter(p=>p&&['text','output_text'].includes(p.type)&&typeof p.text==='string').map(p=>p.text).join(''):'';
 const candidates=[data?.choices?.[0]?.message?.content,data?.response,data?.result?.response,data?.result?.choices?.[0]?.message?.content];
 for(const candidate of candidates){const output=text(candidate).replace(/<think>[\s\S]*?<\/think>/gi,'').replace(/<think>[\s\S]*$/gi,'').trim();if(output)return output;}
 return '';
}
