import {equal,COOKIE,validSession} from './owner-session.mjs';
export const MODEL='gemini-3.5-flash-lite';
export const FALLBACK='gemini-3.1-flash-lite';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const instructions={
 enhance:'Rewrite the supplied creative brief as one vivid production-ready image prompt. Preserve requested subjects, identity, culture and composition. Describe lighting, lens, framing and style. Return only the prompt, at most 1800 characters.',
 storyboard:'Create a concise cinematic storyboard from the supplied brief, with numbered shots, camera angle, action, lighting, duration and continuity. Return plain text.',
 script:'Write a concise original short-film script from the supplied brief, including scene headings, action, dialogue in the requested language, and a strong ending. Return plain text.'
};
export async function handleCreative(request,env,fetchImpl=fetch){
 if(request.headers.get('origin')!==new URL(request.url).origin)return reply({error:'Open the SAKO creative assistant directly.'},403);
 const auth=request.headers.get('authorization')||'';
 const bearer=auth.startsWith('Bearer ')&&auth.length<=263;
 if(!bearer&&!(request.headers.get('cookie')||'').includes(COOKIE+'='))return reply({error:'Sign in to SAKO first.'},401);
 if(!env.SAKO_ACCESS_KEY||env.SAKO_ACCESS_KEY.length<24||!env.GEMINI_API_KEY)return reply({error:'Owner credentials are not configured.'},503);
 if(!(bearer&&await equal(auth.slice(7),env.SAKO_ACCESS_KEY))&&!await validSession(request,env.SAKO_ACCESS_KEY))return reply({error:'Owner session expired or invalid.'},401);
 if(!(request.headers.get('content-type')||'').startsWith('application/json'))return reply({error:'JSON required.'},415);
 let input;try{const reader=request.body.getReader();let size=0,raw='';const decoder=new TextDecoder();try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>16000){await reader.cancel();return reply({error:'Brief too large.'},413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();input=JSON.parse(raw);}finally{reader.releaseLock();}}catch{return reply({error:'Invalid request.'},400);}
 if(!input||!Object.hasOwn(instructions,input.mode)||typeof input.prompt!=='string'||!input.prompt.trim()||input.prompt.length>3000||input.confirmFreePlan!==true)return reply({error:'Choose a task, enter a brief of up to 3000 characters and confirm free-plan use.'},400);
 const payload=JSON.stringify({systemInstruction:{parts:[{text:instructions[input.mode]+' Respond in the language requested by the user, including Amharic when requested. Keep the result concise and complete.'}]},contents:[{role:'user',parts:[{text:input.prompt.trim()}]}],generationConfig:{maxOutputTokens:1200,temperature:0.8,thinkingConfig:{thinkingLevel:'MINIMAL'}}});
 for(const model of [MODEL,FALLBACK]){
  let response;
  try{
   // Explicit deadline covers both headers and reading the response. Never retry an ambiguous timeout.
   const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),55000);
   try{
    response=await fetchImpl('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{method:'POST',redirect:'error',signal:controller.signal,headers:{'Content-Type':'application/json','x-goog-api-key':env.GEMINI_API_KEY},body:payload});
    if(response.ok){
     const data=await response.json();
     const output=data?.candidates?.[0]?.content?.parts?.filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join('\n').trim();
     if(!output)return reply({error:'AI returned no usable text. Try a shorter brief.',code:'EMPTY_OUTPUT'},502);
     return reply({output:output.slice(0,12000),model});
    }
    const status=response.status;await response.body?.cancel();
    if(model===MODEL&&[404,503].includes(status))continue;
    if(status===429)return reply({error:'Gemini free-tier quota exhausted. Try later; no paid fallback was attempted.',code:'QUOTA',providerStatus:status},429);
    if([401,403].includes(status))return reply({error:'Gemini refused the configured credential or project access.',code:'PROVIDER_AUTH',providerStatus:status},502);
    if([408,504].includes(status))return reply({error:'Gemini exceeded its response deadline. Try a shorter brief.',code:'PROVIDER_TIMEOUT',providerStatus:status},504);
    return reply({error:'Gemini could not complete the request (HTTP '+status+').',code:'PROVIDER_HTTP',providerStatus:status},502);
   }finally{clearTimeout(timer);}
  }catch(e){
   const timeout=e?.name==='AbortError'||e?.name==='TimeoutError';
   return reply({error:timeout?'AI response exceeded 55 seconds. No duplicate request was sent. Try again.':'Could not connect to the AI provider. Please retry.',code:timeout?'PROVIDER_TIMEOUT':'PROVIDER_NETWORK'},timeout?504:502);
  }
 }
 return reply({error:'Both configured AI models are temporarily unavailable.',code:'PROVIDER_UNAVAILABLE'},503);
}
